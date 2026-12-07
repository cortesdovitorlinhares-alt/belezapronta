// Testes de navegador (Playwright + axe-core), sem serviços externos.
// Sobe um servidor estático local que aplica os cabeçalhos do arquivo _headers
// (inclusive a CSP), simulando o Cloudflare Pages.
//
// Pré-requisitos: npm install  (axe-core)  e Playwright com Chromium disponível
//   (npm i -D playwright && npx playwright install chromium, se ainda não tiver).
// Uso: npm run test:e2e
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");

const ROOT = path.join(__dirname, "..");
const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".xml": "application/xml", ".txt": "text/plain" };

function globalHeaders() {
  const lines = fs.readFileSync(path.join(ROOT, "_headers"), "utf8").split("\n");
  const out = {};
  let inGlobal = false;
  for (const line of lines) {
    if (/^\S/.test(line)) inGlobal = line.trim() === "/*";
    else if (inGlobal && line.trim() && !line.trim().startsWith("#")) {
      const i = line.indexOf(":");
      out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  delete out["Strict-Transport-Security"]; // localhost é http
  out["Content-Security-Policy"] = out["Content-Security-Policy"].replace("; upgrade-insecure-requests", "");
  return out;
}

function startServer() {
  const headers = globalHeaders();
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(ROOT, path.normalize(p));
    const ok = file.startsWith(ROOT) && fs.existsSync(file) && fs.statSync(file).isFile();
    const target = ok ? file : path.join(ROOT, "404.html");
    res.writeHead(ok ? 200 : 404, { ...headers, "Content-Type": TYPES[path.extname(target)] || "application/octet-stream" });
    // Os testes rodam em modo demonstração (sem abrir o WhatsApp de verdade).
    // O modo real é testado à parte, com o arquivo original.
    if (p === "/assets/js/whatsapp.js") {
      res.end(fs.readFileSync(target, "utf8").replace(/var WHATSAPP_NUMBER = "\d*";/, 'var WHATSAPP_NUMBER = "";'));
      return;
    }
    fs.createReadStream(target).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const results = [];
async function test(name, fn) {
  try { await fn(); results.push([true, name]); console.log("  ✓ " + name); }
  catch (e) { results.push([false, name]); console.log("  ✗ " + name + "\n      " + String(e.message).split("\n").join("\n      ")); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

function localISO(d) { const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function nextWeekday(dow) { const d = new Date(); d.setDate(d.getDate() + 1); while (d.getDay() !== dow) d.setDate(d.getDate() + 1); return localISO(d); }

const PAGES = ["/", "/contratar/", "/demos/manicure/", "/demos/lash-designer/", "/demos/salao/", "/404.html"];
const DEMOS = [
  { url: "/demos/manicure/", closed: [0, 1], business: "Studio Ana Unhas" },
  { url: "/demos/lash-designer/", closed: [0], business: "Maria Lash Studio" },
  { url: "/demos/salao/", closed: [0, 1], business: "Salão Bela Essência", pro: true }
];

(async () => {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const mobile = await browser.newContext({ ...devices["iPhone 13"] });
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const small = await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });

  async function open(ctx, url) {
    const page = await ctx.newPage();
    const problems = [];
    page.on("console", (m) => { if (m.type() === "error") problems.push("console: " + m.text()); });
    page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
    const resp = await page.goto(base + url, { waitUntil: "load" });
    return { page, problems, status: resp.status() };
  }

  console.log("Páginas (celular 390px, celular 320px, desktop 1280px):");
  for (const [label, ctx] of [["390px", mobile], ["320px", small], ["1280px", desktop]]) {
    for (const url of PAGES) {
      await test(`${url} @${label}: carrega sem erros, sem rolagem horizontal`, async () => {
        const { page, problems, status } = await open(ctx, url);
        assert(status === 200, "status HTTP " + status);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert(overflow <= 0, `rolagem horizontal de ${overflow}px`);
        assert(problems.length === 0, problems.join("\n"));
        await page.close();
      });
    }
  }

  console.log("Acessibilidade (axe-core, WCAG 2.1 A/AA):");
  for (const [label, ctx] of [["celular", mobile], ["desktop", desktop]]) {
    for (const url of PAGES) {
      await test(`${url} @${label}: sem violações do axe`, async () => {
        const { page } = await open(ctx, url);
        // injeta via CDP para não esbarrar na CSP da página
        await page.evaluate(AXE).catch(async () => { await page.addScriptTag({ content: AXE }); });
        const violations = await page.evaluate(async () => {
          const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
          return r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
        });
        assert(violations.length === 0, violations.join("\n"));
        await page.close();
      });
    }
  }

  console.log("Site comercial:");
  await test("menu mobile abre e fecha (aria-expanded)", async () => {
    const { page } = await open(mobile, "/");
    const toggle = page.locator(".nav-toggle");
    assert(!(await page.locator("#site-nav").isVisible()), "menu deveria começar fechado");
    await toggle.click();
    assert((await toggle.getAttribute("aria-expanded")) === "true", "aria-expanded não mudou");
    assert(await page.locator("#site-nav").isVisible(), "menu não abriu");
    await page.keyboard.press("Escape");
    assert(!(await page.locator("#site-nav").isVisible()), "Esc não fechou o menu");
    await page.close();
  });
  await test("botão de WhatsApp abre modal demonstrativo (sem abrir link real)", async () => {
    const { page } = await open(mobile, "/");
    let popups = 0;
    page.on("popup", () => popups++);
    await page.locator(".hero__actions [data-whatsapp]").click();
    const dlg = page.locator("#wa-dialog");
    assert(await dlg.isVisible(), "modal não abriu");
    const text = await dlg.locator("[data-wa-preview]").textContent();
    assert(text.includes("BelezaPronta"), "mensagem inesperada: " + text);
    await dlg.getByRole("button", { name: "Fechar" }).click();
    assert(!(await dlg.isVisible()), "modal não fechou");
    assert(popups === 0, "abriu janela externa");
    await page.close();
  });
  await test("preços R$ 197 e R$ 39 visíveis", async () => {
    const { page } = await open(mobile, "/");
    const txt = await page.locator("#planos").innerText();
    assert(/R\$\s*197/.test(txt) && /R\$\s*39/.test(txt), "preços não encontrados");
    await page.close();
  });
  await test("links para as 3 demonstrações funcionam", async () => {
    const { page } = await open(desktop, "/");
    for (const name of ["manicure", "lash designer", "salão"]) {
      await page.getByRole("link", { name: new RegExp("Abrir demo de " + name, "i") }).click();
      await page.waitForLoadState("load");
      assert(await page.locator(".demo-banner").isVisible(), "aviso de demo não visível em " + page.url());
      await page.goBack();
    }
    await page.close();
  });
  await test("URL inexistente retorna 404 personalizado", async () => {
    const { page, status } = await open(mobile, "/nao-existe");
    assert(status === 404, "status " + status);
    assert((await page.locator("h1").textContent()).includes("não encontrada"), "página 404 incorreta");
    await page.close();
  });


  console.log("Contratação e Pix:");
  await test("Pix: código igual ao exemplo oficial do Banco Central (CRC)", async () => {
    const { page } = await open(mobile, "/contratar/");
    const code = await page.evaluate(() => window.BelezaPix.payload({ key: "123e4567-e12b-12d1-a456-426655440000", name: "Fulano de Tal", city: "BRASILIA" }));
    assert(code === "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D", "código diferente: " + code);
    await page.close();
  });
  await test("contratar: total muda com o domínio e a terminação", async () => {
    const { page } = await open(mobile, "/contratar/");
    assert((await page.locator("[data-total]").textContent()) === "R$ 197,00", "total inicial errado");
    assert(await page.locator("[data-domain-fields]").isHidden(), "campos de domínio deveriam começar escondidos");
    await page.locator("label[for=dominio]").click();
    assert((await page.locator("[data-total]").textContent()) === "R$ 347,00", "total com .com.br errado");
    await page.locator("label[for=ext-com]").click();
    assert((await page.locator("[data-total]").textContent()) === "R$ 347,00", "total com .com errado");
    assert((await page.locator("[data-ext-suffix]").textContent()) === ".com", "sufixo não mudou");
    await page.locator("label[for=ext-ambos]").click();
    assert((await page.locator("[data-total]").textContent()) === "R$ 447,00", "total com os dois domínios errado");
    assert((await page.locator("[data-domain-price]").textContent()) === "+ R$ 250", "preço do domínio não mudou");
    await page.locator("label[for=ext-com]").click();
    await page.locator("label[for=manutencao]").click();
    assert((await page.locator("[data-total]").textContent()) === "R$ 347,00", "manutenção não deve entrar no Pix");
    assert(await page.locator("[data-total-note]").isVisible(), "aviso da manutenção ausente");
    await page.locator("#nome").fill("Ana");
    await page.locator("#negocio").selectOption({ index: 1 });
    await page.locator("#nome-dominio").fill("anateste");
    await page.locator("form[data-checkout] [type=submit]").click();
    assert(await page.locator("[data-maint]").isVisible(), "botão de assinatura da manutenção ausente");
    assert((await page.locator("[data-maint] a").getAttribute("href")).includes("asaas.com"), "link da assinatura ausente");
    await page.locator("[data-edit-order]").click();
    await page.locator("label[for=manutencao]").click();
    await page.locator("form[data-checkout] [type=submit]").click();
    assert(await page.locator("[data-maint]").isHidden(), "assinatura não deveria aparecer sem a manutenção marcada");
    await page.close();
  });
  await test("contratar: envio vazio mostra erros e não gera Pix", async () => {
    const { page } = await open(mobile, "/contratar/");
    await page.locator("label[for=dominio]").click();
    await page.locator("form[data-checkout] [type=submit]").click();
    assert(await page.evaluate(() => document.activeElement.id === "nome-dominio"), "foco não foi para o domínio");
    assert((await page.locator("#nome-erro").textContent()).length > 0, "erro do nome ausente");
    assert(await page.locator("[data-pay]").isHidden(), "Pix não deveria aparecer");
    await page.close();
  });
  await test("contratar: sem chave Pix configurada, mostra aviso e envia pedido no WhatsApp", async () => {
    const { page, problems } = await open(mobile, "/contratar/");
    await page.locator("#nome").fill("Ana Teste <b>");
    await page.locator("#negocio").selectOption({ index: 1 });
    await page.locator("form[data-checkout] [type=submit]").click();
    assert(await page.locator("[data-pix-missing]").isVisible(), "aviso de Pix não configurado ausente");
    assert(await page.locator("[data-pix-ready]").isHidden(), "código Pix não deveria aparecer");
    await page.locator("[data-send-order]").click();
    const msg = await page.locator("#wa-dialog [data-wa-preview]").textContent();
    for (const part of ["Pedido: BP", "Plano Inicial", "R$ 197,00", "Ana Teste <b>", "comprovante"]) assert(msg.includes(part), `mensagem sem "${part}":\n${msg}`);
    assert((await page.locator("#wa-dialog [data-wa-preview] b").count()) === 0, "HTML do usuário foi interpretado (XSS)");
    assert(problems.length === 0, problems.join("\n"));
    await page.keyboard.press("Escape");
    assert(await page.locator("[data-card]").isVisible(), "opção de cartão deveria aparecer no Plano Inicial");
    assert(/^https:\/\/www\.asaas\.com\//.test(await page.locator("[data-card] a").getAttribute("href")), "link do Asaas ausente");
    await page.locator("[data-edit-order]").click();
    await page.locator("label[for=dominio]").click();
    await page.locator("#nome-dominio").fill("anateste");
    await page.locator("form[data-checkout] [type=submit]").click();
    assert(await page.locator("[data-card]").isVisible(), "plano + .com.br deveria mostrar o cartão");
    assert((await page.locator("[data-card] a").getAttribute("href")).includes("gg6ghuv79b0f6msp"), "link do .com.br errado");
    await page.locator("[data-edit-order]").click();
    await page.locator("label[for=ext-com]").click();
    await page.locator("form[data-checkout] [type=submit]").click();
    assert(await page.locator("[data-card]").isVisible(), "plano + .com deveria mostrar o cartão");
    await page.locator("[data-edit-order]").click();
    await page.locator("label[for=ext-ambos]").click();
    await page.locator("form[data-checkout] [type=submit]").click();
    assert((await page.locator("[data-card] a").getAttribute("href")).includes("dj1ea4dio1tui6qm"), "link dos dois domínios errado");
    await page.locator("[data-send-order]").click();
    const both = await page.locator("#wa-dialog [data-wa-preview]").textContent();
    assert(both.includes("anateste.com.br e anateste.com") && both.includes("R$ 447,00"), "pedido com os dois domínios errado:\n" + both);
    await page.close();
  });
  await test("contratar: com chave Pix, gera código com valor e pedido", async () => {
    const page = await mobile.newPage();
    await page.route(/\/assets\/js\/pix\.js/, async (route) => {
      const body = fs.readFileSync(path.join(ROOT, "assets/js/pix.js"), "utf8")
        .replace('var PIX_KEY = "";', 'var PIX_KEY = "+5585999999999";')
        .replace('var PIX_NAME = "";', 'var PIX_NAME = "Vitor Linhares";')
        .replace('var PIX_CITY = "";', 'var PIX_CITY = "Fortaleza";');
      await route.fulfill({ body, contentType: "text/javascript" });
    });
    await page.goto(base + "/contratar/");
    await page.locator("label[for=dominio]").click();
    await page.locator("#nome-dominio").fill("Studio Âna Unhas");
    await page.locator("#nome").fill("Ana");
    await page.locator("#negocio").selectOption({ index: 1 });
    await page.locator("form[data-checkout] [type=submit]").click();
    const code = await page.locator("#pix-code").inputValue();
    const order = await page.locator("[data-order-id]").textContent();
    assert(code.includes("br.gov.bcb.pix") && code.includes("+5585999999999"), "chave ausente no código");
    assert(code.includes("5406347.00"), "valor R$ 347,00 ausente no código: " + code);
    assert(code.includes(order), "número do pedido ausente no código");
    const crc = await page.evaluate((c) => window.BelezaPix.payload !== undefined && c.slice(-4), code);
    assert(/^[0-9A-F]{4}$/.test(crc), "CRC inválido");
    assert((await page.locator("[data-pix-name]").textContent()) === "Vitor Linhares", "nome do recebedor ausente");
    await page.locator("[data-send-order]").click();
    const msg = await page.locator("#wa-dialog [data-wa-preview]").textContent();
    assert(msg.includes("studioanaunhas.com.br"), "domínio normalizado ausente:\n" + msg);
    await page.close();
  });

  console.log("WhatsApp real:");
  await test("número oficial configurado: botões viram links wa.me e o pedido abre o WhatsApp", async () => {
    const real = fs.readFileSync(path.join(ROOT, "assets/js/whatsapp.js"), "utf8");
    const number = (real.match(/var WHATSAPP_NUMBER = "(\d+)";/) || [])[1];
    assert(number && /^55\d{10,11}$/.test(number), "número inválido no whatsapp.js: " + number);
    const ctx = await browser.newContext({ ...devices["iPhone 13"] });
    await ctx.route(/\/assets\/js\/whatsapp\.js/, (r) => r.fulfill({ body: real, contentType: "text/javascript" }));
    const opened = [];
    await ctx.route(/wa\.me/, (r) => { opened.push(r.request().url()); r.abort(); });
    const page = await ctx.newPage();
    await page.goto(base + "/");
    const href = await page.locator(".hero__actions [data-whatsapp]").getAttribute("href");
    assert(href.startsWith("https://wa.me/" + number + "?text="), "link do hero errado: " + href);
    // Demos continuam demonstrativas mesmo com o número configurado
    await page.goto(base + "/demos/manicure/");
    await page.locator("[data-whatsapp]").first().click();
    assert(await page.locator("#wa-dialog").isVisible(), "demo deveria continuar em modo demonstração");
    // Pedido na página de contratação vai para o WhatsApp oficial
    await page.goto(base + "/contratar/");
    await page.locator("#nome").fill("Ana");
    await page.locator("#negocio").selectOption({ index: 1 });
    await page.locator("form[data-checkout] [type=submit]").click();
    await page.locator("[data-send-order]").click();
    await page.waitForTimeout(500);
    assert(opened.some((u) => u.startsWith("https://wa.me/" + number) && decodeURIComponent(u).includes("Pedido: BP")), "pedido não abriu o WhatsApp: " + opened.join(", "));
    await ctx.close();
  });

  console.log("Demonstrações — agendamento:");
  for (const demo of DEMOS) {
    await test(`${demo.url}: aviso de dados fictícios visível`, async () => {
      const { page } = await open(mobile, demo.url);
      const banner = await page.locator(".demo-banner").innerText();
      assert(/fictícios/i.test(banner), "aviso ausente");
      await page.close();
    });
    await test(`${demo.url}: envio vazio mostra erros acessíveis`, async () => {
      const { page } = await open(mobile, demo.url);
      await page.locator("form[data-booking] [type=submit]").click();
      assert((await page.locator("#nome").getAttribute("aria-invalid")) === "true", "nome não marcado como inválido");
      assert((await page.locator("#nome-erro").textContent()).length > 0, "mensagem de erro ausente");
      assert(await page.evaluate(() => document.activeElement.id === "nome"), "foco não foi para o primeiro erro");
      assert(!(await page.locator("#wa-dialog").isVisible().catch(() => false)), "modal não deveria abrir");
      await page.close();
    });
    await test(`${demo.url}: dia fechado é recusado`, async () => {
      const { page } = await open(mobile, demo.url);
      await page.locator("#data").fill(nextWeekday(0));
      await page.locator("#data").dispatchEvent("change");
      assert(await page.locator("#horario").isDisabled(), "horário deveria ficar desabilitado no domingo");
      await page.locator("form[data-booking] [type=submit]").click();
      assert(/não atendemos/i.test(await page.locator("#data-erro").textContent()), "erro de dia fechado ausente");
      await page.close();
    });
    await test(`${demo.url}: hoje sem horários restantes mostra erro na data`, async () => {
      // Quarta-feira às 23h: todos os horários de hoje já passaram.
      const late = new Date(nextWeekday(3) + "T23:00:00");
      // Contexto próprio: o relógio falso vale para o contexto inteiro.
      const ctx = await browser.newContext({ ...devices["iPhone 13"] });
      const page = await ctx.newPage();
      await page.clock.setFixedTime(late);
      await page.goto(base + demo.url);
      await page.locator("#nome").fill("Cliente Teste");
      await page.locator("#servico").selectOption({ index: 1 });
      if (demo.pro) await page.locator("#profissional").selectOption("Sem preferência");
      await page.locator("#data").fill(nextWeekday(3));
      await page.locator("#data").dispatchEvent("change");
      assert(await page.locator("#horario").isDisabled(), "horário deveria ficar desabilitado");
      await page.locator("form[data-booking] [type=submit]").click();
      assert(/não há horários/i.test(await page.locator("#data-erro").textContent()), "erro de dia sem horários ausente");
      assert(await page.evaluate(() => document.activeElement.id === "data"), "foco não foi para a data");
      await ctx.close();
    });
    await test(`${demo.url}: fluxo completo monta mensagem de agendamento`, async () => {
      const { page } = await open(mobile, demo.url);
      let popups = 0;
      page.on("popup", () => popups++);
      const btn = page.locator("[data-book]").first();
      const service = await btn.getAttribute("data-book");
      await btn.click();
      assert((await page.locator("#servico").inputValue()) === service, "serviço não foi pré-selecionado");
      await page.locator("#nome").fill("Cliente Teste <b>");
      if (demo.pro) await page.locator("#profissional").selectOption("Sem preferência");
      await page.locator("#data").fill(nextWeekday(3)); // quarta-feira
      await page.locator("#data").dispatchEvent("change");
      const options = await page.locator("#horario option").count();
      assert(options > 1, "nenhum horário disponível");
      await page.locator("#horario").selectOption({ index: 1 });
      await page.locator("#observacao").fill("Teste automatizado");
      await page.locator("form[data-booking] [type=submit]").click();
      const dlg = page.locator("#wa-dialog");
      assert(await dlg.isVisible(), "modal não abriu");
      const msg = await dlg.locator("[data-wa-preview]").textContent();
      for (const part of [demo.business, service, "Cliente Teste <b>", "quarta-feira", "Teste automatizado"]) {
        assert(msg.includes(part), `mensagem sem "${part}":\n${msg}`);
      }
      assert((await dlg.locator("[data-wa-preview] b").count()) === 0, "HTML do usuário foi interpretado (risco de XSS)");
      assert(popups === 0, "abriu janela externa em modo demonstração");
      await page.keyboard.press("Escape");
      await page.close();
    });
  }

  await browser.close();
  server.close();
  const failed = results.filter((r) => !r[0]).length;
  console.log(`\n${results.length - failed}/${results.length} testes passaram.`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
