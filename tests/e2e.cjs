// Testes de navegador (Playwright + axe-core), sem serviços externos.
// Sobe servidores locais que aplicam os cabeçalhos do arquivo _headers
// (inclusive a CSP) e executam as funções de /functions, simulando o
// Cloudflare Pages:
//   - "simples": funções sem configuração (como a produção antes do D1)
//   - "completo": D1, Asaas, Resend e RDAP simulados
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

let ROTEADOR = null;

function startServer(env) {
  const headers = globalHeaders();
  const server = http.createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.startsWith("/api/")) {
      try { if (await ROTEADOR.despachar(ROTEADOR.rotas, req, res, env)) return; }
      catch (e) { console.error(e); res.writeHead(500); res.end(String(e)); return; }
      res.writeHead(404); res.end(); return;
    }
    if (/^\/s\/[^/]+\/?$/.test(p)) p = "/site/"; // como o _redirects do Cloudflare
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

// Preenche a lista de serviços (Adicionar/Remover) do envio de material
async function preencherServicos(page, itens) {
  for (let i = 0; i < itens.length; i++) {
    if (i > 0) await page.locator("[data-servico-adicionar]").click();
    const linha = page.locator("[data-servicos-lista] li").nth(i);
    await linha.locator("[data-campo=nome]").fill(itens[i][0]);
    await linha.locator("[data-campo=preco]").fill(itens[i][1] || "");
    await linha.locator("[data-campo=duracao]").fill(itens[i][2] || "");
  }
}

const results = [];
async function test(name, fn) {
  try { await fn(); results.push([true, name]); console.log("  ✓ " + name); }
  catch (e) { results.push([false, name]); console.log("  ✗ " + name + "\n      " + String(e.message).split("\n").join("\n      ")); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

function localISO(d) { const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function nextWeekday(dow) { const d = new Date(); d.setDate(d.getDate() + 1); while (d.getDay() !== dow) d.setDate(d.getDate() + 1); return localISO(d); }

const PAGES = ["/", "/contratar/", "/pedido/", "/enviar-material/", "/convite/", "/previa/", "/entrar/", "/admin/", "/demos/manicure/", "/demos/lash-designer/", "/demos/salao/", "/404.html"];
const DEMOS = [
  { url: "/demos/manicure/", closed: [0, 1], business: "Studio Ana Unhas" },
  { url: "/demos/lash-designer/", closed: [0], business: "Maria Lash Studio" },
  { url: "/demos/salao/", closed: [0, 1], business: "Salão Bela Essência", pro: true }
];

(async () => {
  const sim = await import(path.join(ROOT, "tests", "simuladores.mjs"));
  const r = await import(path.join(ROOT, "scripts", "rotas.mjs"));
  ROTEADOR = { rotas: r.carregarRotas(ROOT), despachar: r.despachar };
  const fake = sim.instalarFetchFalso({ rdap: { "ocupado.com.br": 200, "ocupado.com": 200, "duvida.com.br": "erro" } });
  const envCompleto = sim.ambienteCompleto();
  const server = await startServer({});
  const serverC = await startServer(envCompleto);
  const base = `http://127.0.0.1:${server.address().port}`;
  const baseC = `http://127.0.0.1:${serverC.address().port}`;
  const browser = await chromium.launch();
  const mobile = await browser.newContext({ ...devices["iPhone 13"] });
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const small = await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });

  async function open(ctx, url, origem) {
    const page = await ctx.newPage();
    const problems = [];
    page.on("console", (m) => { if (m.type() === "error") problems.push("console: " + m.text()); });
    page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
    const resp = await page.goto((origem || base) + url, { waitUntil: "load" });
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
    await page.locator(".btn-outline-light[data-whatsapp]").click();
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


  console.log("Contratação — sem banco (como a produção hoje):");
  async function preencher(page, { dominio, ext, manutencao } = {}) {
    if (dominio) {
      await page.locator("label[for=dominio]").click();
      if (ext) await page.locator(`label[for=ext-${ext}]`).click();
      await page.locator("#nome-dominio").fill(dominio);
    }
    if (manutencao) await page.locator("label[for=manutencao]").click();
    await page.locator("#nome").fill("Ana Teste <b>");
    await page.locator("#whatsapp-cliente").fill("(85) 99999-1234");
    await page.locator("#email-cliente").fill("ana@example.com");
    await page.locator("#aceite").check();
  }
  async function abrirContratar(b) {
    const r = await open(mobile, "/contratar/".replace(/^/, ""), b);
    await r.page.waitForFunction(() => !document.querySelector("[data-submit]").disabled);
    return r;
  }
  await test("contratar: preços vêm do catálogo, total muda e nada promete Pix", async () => {
    const { page, problems } = await abrirContratar(base);
    assert((await page.locator("[data-total]").textContent()) === "R$ 197,00", "total inicial errado");
    await page.locator("label[for=dominio]").click();
    assert((await page.locator("[data-total]").textContent()) === "R$ 347,00", "total com .com.br errado");
    await page.locator("label[for=ext-ambos]").click();
    assert((await page.locator("[data-total]").textContent()) === "R$ 447,00", "total com os dois errado");
    assert((await page.locator("[data-domain-price]").textContent()) === "+ R$ 250", "preço do domínio não mudou");
    await page.locator("label[for=manutencao]").click();
    assert((await page.locator("[data-total]").textContent()) === "R$ 447,00", "manutenção não entra no total");
    assert(!/\bPix\b/.test(await page.locator("main").innerText()), "a página fala em Pix");
    assert((await page.locator("form[data-checkout]").getAttribute("data-modo")) === "simples", "modo deveria ser simples");
    assert(problems.length === 0, problems.join("\n"));
    await page.close();
  });
  await test("contratar: envio vazio mostra erros, foco no primeiro e não segue", async () => {
    const { page } = await abrirContratar(base);
    await page.locator("label[for=dominio]").click();
    await page.locator("[data-submit]").click();
    assert(await page.evaluate(() => document.activeElement.id === "nome-dominio"), "foco não foi para o domínio");
    for (const id of ["nome", "whatsapp-cliente", "email-cliente", "aceite"]) {
      assert((await page.locator(`#${id}-erro`).textContent()).length > 0, "erro ausente em " + id);
    }
    assert(await page.locator("[data-pay]").isHidden(), "não deveria ir para o pagamento");
    await page.close();
  });
  await test("contratar: consulta de domínio mostra livre / já tem dono", async () => {
    const { page } = await abrirContratar(base);
    await page.locator("label[for=dominio]").click();
    await page.locator("#nome-dominio").fill("Studio Âna");
    await page.locator("[data-check-domain]").click();
    await page.waitForFunction(() => /parece livre/.test(document.querySelector("[data-domain-status]").textContent));
    assert((await page.locator("#nome-dominio").inputValue()) === "studioana", "nome não normalizado");
    await page.locator("#nome-dominio").fill("ocupado");
    await page.locator("[data-check-domain]").click();
    await page.waitForFunction(() => /Já tem dono/.test(document.querySelector("[data-domain-status]").textContent));
    await page.close();
  });
  await test("contratar sem banco: só envia o pedido pelo WhatsApp", async () => {
    const { page, problems } = await abrirContratar(base);
    await preencher(page, { dominio: "anateste", manutencao: true });
    await page.locator("[data-submit]").click();
    await page.locator("[data-pay]").waitFor();
    const link = page.locator("[data-pay-link]");
    assert(await link.isHidden(), "link de pagamento genérico deveria ficar oculto");
    assert((await link.getAttribute("href")) === null, "checkout genérico não deve ficar disponível");
    assert(await page.locator("[data-maint]").isVisible(), "informação da manutenção ausente");
    assert(await page.locator("[data-track-link]").isHidden(), "sem banco não há página de acompanhamento");
    await page.locator("[data-whatsapp-order]").click();
    const msg = await page.locator("#wa-dialog [data-wa-preview]").textContent();
    for (const part of ["Pedido: BP-", "anateste.com.br", "R$ 347,00", "Ana Teste <b>", "manutenção"]) assert(msg.includes(part), `mensagem sem "${part}":\n${msg}`);
    assert((await page.locator("#wa-dialog [data-wa-preview] b").count()) === 0, "HTML interpretado (XSS)");
    assert(problems.length === 0, problems.join("\n"));
    await page.close();
  });

  console.log("Contratação — completa (D1 + Asaas + webhook simulados):");
  await test("contratar completo: pedido registrado antes; webhook confirma; retorno mostra confirmado", async () => {
    const { page, problems } = await abrirContratar(baseC);
    assert((await page.locator("form[data-checkout]").getAttribute("data-modo")) === "completo", "modo deveria ser completo");
    await preencher(page, { dominio: "anapiloto", ext: "com" });
    await page.locator("[data-submit]").click();
    await page.locator("[data-pay]").waitFor();
    const id = await page.locator("[data-order-id]").textContent();
    assert(/^BP-[A-Z0-9]{8}$/.test(id), "protocolo inválido: " + id);
    const pagar = await page.locator("[data-pay-link]").getAttribute("href");
    assert(/checkoutSession\/show\/chk-\d+$/.test(pagar), "deveria usar o checkout do Asaas: " + pagar);
    assert(!(await page.locator("[data-pay-link]").getAttribute("target")), "checkout ligado ao pedido abre na mesma aba");
    const acompanhar = await page.locator("[data-track-link]").getAttribute("href");
    assert(acompanhar.includes("/pedido/?id=" + id), "link de acompanhamento errado");
    const ultimo = fake.checkouts().at(-1).json;
    assert(ultimo.externalReference === id && ultimo.items.reduce((t, i) => t + i.value, 0) === 347, "checkout não ligado ao pedido/valor");

    // Retorno do Asaas ANTES da confirmação: não pode dizer "confirmado"
    await page.goto(acompanhar.replace(/^https?:\/\/[^/]+/, baseC) + "&retorno=sucesso");
    await page.waitForFunction(() => document.querySelector("[data-titulo]").textContent !== "Consultando o seu pedido…");
    assert((await page.locator("[data-titulo]").textContent()) === "Pedido registrado", "deveria estar aguardando");
    assert(/acabou de pagar/.test(await page.locator("[data-texto]").textContent()), "texto de espera ausente");
    assert(await page.locator("[data-pagar]").isHidden(), "não deve oferecer pagar de novo logo após o retorno");

    // Webhook do Asaas confirma (e um reenvio não muda nada)
    const evento = { id: "evt_e2e_1", event: "CHECKOUT_PAID", checkout: { id: pagar.split("/").pop(), status: "PAID", externalReference: id } };
    for (let i = 0; i < 2; i++) {
      const r = await fetch(baseC + "/api/asaas/webhook", { method: "POST", headers: { "asaas-access-token": envCompleto.ASAAS_WEBHOOK_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify(evento) });
      assert(r.status === 200, "webhook recusado");
    }
    await page.waitForFunction(() => document.querySelector("[data-titulo]").textContent === "Pagamento confirmado", null, { timeout: 15000 });
    assert(/\.com/.test(await page.locator("[data-dominio]").textContent()), "domínio ausente");
    const material = await page.locator("[data-material]").getAttribute("href");
    assert(material.includes("pedido=" + id) && /&t=[a-f0-9]{48}/.test(material), "link de material sem pedido/token");
    assert(problems.length === 0, problems.join("\n"));
    await page.close();
  });
  await test("contratar completo: domínio sem verificação fica para depois (total 197)", async () => {
    const { page } = await abrirContratar(baseC);
    await preencher(page, { dominio: "duvida" });
    await page.locator("[data-submit]").click();
    await page.locator("[data-pay]").waitFor();
    assert((await page.locator("[data-pay-total]").textContent()) === "R$ 197,00", "domínio não verificado não pode ser cobrado");
    assert(await page.locator("[data-domain-pending]").isVisible(), "aviso de verificação ausente");
    await page.close();
  });
  await test("contratar completo: domínio com dono bloqueia o pedido", async () => {
    const { page } = await abrirContratar(baseC);
    await preencher(page, { dominio: "ocupado" });
    await page.locator("[data-submit]").click();
    await page.waitForFunction(() => /Já tem dono/.test(document.querySelector("[data-domain-status]").textContent));
    assert(await page.locator("[data-pay]").isHidden(), "não pode seguir com domínio ocupado");
    await page.close();
  });
  await test("pedido: link inválido não mostra dados", async () => {
    const { page } = await open(mobile, "/pedido/?id=BP-AAAAAAAA&t=" + "0".repeat(48), baseC);
    await page.waitForFunction(() => document.querySelector("[data-titulo]").textContent === "Não encontramos o pedido");
    assert(await page.locator("[data-card]").isHidden(), "não deveria mostrar o cartão do pedido");
    await page.close();
  });

  console.log("Envio de material:");
  await test("material completo: ligado ao pedido, protocolo e aviso pelo WhatsApp", async () => {
    // cria um pedido pela API, como a página faz
    const token = "ab".repeat(24);
    const r = await fetch(baseC + "/api/pedidos", { method: "POST", headers: { Origin: baseC, "Content-Type": "application/json" },
      body: JSON.stringify({ token, nome: "Irmã Piloto", negocio: "Lash designer", whatsapp: "85988887777", aceite: true }) });
    const pedido = (await r.json()).pedido;
    const { page, problems } = await open(mobile, `/enviar-material/?pedido=${pedido.id}&t=${token}`, baseC);
    await page.locator("#material-form").waitFor();
    assert((await page.locator("[data-pedido-id]").textContent()) === pedido.id, "número do pedido ausente");
    await page.locator("#negocio").fill("Studio Piloto");
    await page.locator("#contato").fill("piloto@example.com");
    await preencherServicos(page, [["Alongamento", "120", "2h"]]);
    await page.locator("#fotos").setInputFiles({ name: "foto.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]) });
    await page.locator("#autorizacao").check();
    await page.locator("#material-form button[type=submit]").click();
    // Envio confirmado: vai direto para a prévia do pedido
    await page.waitForURL(new RegExp("/previa/\\?id=" + pedido.id));
    await page.locator("[data-pagina]").waitFor();
    assert((await envCompleto.DB.prepare("SELECT COUNT(*) AS n FROM material_fotos").first()).n >= 1, "foto não foi guardada");

    // Trocar fotos ou textos: volta com tudo preenchido, remove a foto e envia
    await page.locator("[data-trocar]").click();
    await page.locator("#material-form").waitFor();
    await page.waitForFunction(() => document.querySelector("#negocio").value === "Studio Piloto");
    assert((await page.locator("[data-servicos-lista] [data-campo=nome]").first().inputValue()) === "Alongamento", "serviços não vieram preenchidos");
    assert((await page.locator("[data-servicos-lista] [data-campo=preco]").first().inputValue()) === "120,00", "preço não veio preenchido");
    // Adicionar e remover serviço
    await page.locator("[data-servico-adicionar]").click();
    await page.locator("[data-servicos-lista] li").nth(1).locator("[data-campo=nome]").fill("Remoção");
    await page.locator("[data-servicos-lista] li").nth(1).locator("[data-campo=preco]").fill("30");
    await page.locator("[data-servicos-lista] li").nth(0).locator(".servico-linha__remover").click();
    assert((await page.locator("#servicos").inputValue()) === "Remoção | R$ 30", "lista de serviços não atualizou: " + await page.locator("#servicos").inputValue());
    assert((await page.locator("[data-fotos-atuais] li").count()) === 1, "foto anterior não apareceu");
    await page.locator("[data-fotos-atuais] button").click();
    assert(/Desfazer/.test(await page.locator("[data-fotos-atuais] button").textContent()), "botão não virou Desfazer");
    await page.locator("#apresentacao").fill("Agora sem a foto");
    await page.locator("#autorizacao").check();
    await page.locator("#material-form button[type=submit]").click();
    await page.waitForURL(/\/previa\//);
    await page.locator("[data-pagina]").waitFor();
    const ultimo = await envCompleto.DB.prepare("SELECT fotos, dados FROM materiais WHERE pedido_id = ? ORDER BY rowid DESC LIMIT 1").bind(pedido.id).first();
    assert(JSON.parse(ultimo.fotos).length === 0 && /Agora sem a foto/.test(ultimo.dados), "reenvio não aplicou as mudanças");
    assert(problems.length === 0, problems.join("\n"));
    await page.close();
  });
  await test("material sem configuração: mostra alternativa pelo WhatsApp", async () => {
    const { page, problems } = await open(mobile, "/enviar-material/", base);
    await page.waitForFunction(() => /ainda não está disponível/.test(document.querySelector("#material-status").textContent));
    assert(await page.locator("#material-form").isHidden(), "formulário não deveria aparecer");
    assert(await page.locator("[data-indisponivel]").isVisible(), "botão do WhatsApp ausente");
    assert(problems.length === 0, problems.join("\n"));
    await page.close();
  });


  console.log("Piloto — convite de cortesia (como no celular):");
  let FOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]);
  try {
    const sharp = require("sharp");
    FOTO = await sharp({ create: { width: 2400, height: 1600, channels: 3, background: { r: 200, g: 120, b: 150 } } }).jpeg().toBuffer();
  } catch (e) { /* sem sharp: usa um JPEG mínimo */ }
  async function criarConvite(rotulo) {
    const r = await fetch(baseC + "/api/admin/convites", { method: "POST",
      headers: { Authorization: "Bearer " + envCompleto.ADMIN_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ rotulo }) });
    return (await r.json()).link.replace(/^https?:\/\/[^/]+/, "");
  }
  await test("piloto: convite → modelo → dados → fotos → prévia → aprovar → aguardando publicação → publicado", async () => {
    const link = await criarConvite("Irmã — piloto");
    const ctx = await browser.newContext({ ...devices["iPhone 13"] });
    const problems = [];
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error") problems.push("console: " + m.text()); });
    page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
    const emailsAntes = fake.emails().length;

    // 1. abrir o convite e escolher o modelo
    await page.goto(baseC + link);
    await page.waitForFunction(() => document.querySelector("[data-titulo]").textContent === "Você ganhou uma página profissional");
    await page.locator("[data-enviar]").click();
    assert((await page.locator("#modelo-erro").textContent()).length > 0, "deveria pedir o modelo");
    await page.locator("label[for=modelo-lash]").click();
    await page.locator("#nome").fill("Maria Irmã");
    await page.locator("#negocio").fill("Maria Lash");
    await page.locator("#whatsapp").fill("(85) 98888-7777");
    await page.locator("[data-enviar]").click();

    // 2. material com fotos
    await page.waitForURL(/\/enviar-material\/\?pedido=BP-/);
    await page.locator("#material-form").waitFor();
    const id = new URL(page.url()).searchParams.get("pedido");
    assert((await page.locator("#negocio").inputValue()) === "Maria Lash", "nome do negócio não veio do pedido");
    await page.locator("#apresentacao").fill("Cílios naturais com hora marcada");
    await preencherServicos(page, [["Volume brasileiro", "150", "2h"], ["Manutenção", "90", "1h30"], ["Design de sobrancelha", "40"]]);
    await page.locator("#whatsapp_negocio").fill("85988887777");
    await page.locator("#horarios").fill("Terça a sábado, 9h às 18h");
    await page.locator("#instagram").fill("@marialash");
    await page.locator("#fotos").setInputFiles([
      { name: "a.jpg", mimeType: "image/jpeg", buffer: FOTO },
      { name: "b.jpg", mimeType: "image/jpeg", buffer: FOTO }
    ]);
    await page.waitForFunction(() => /pronta\(s\)/.test(document.querySelector("[data-fotos-info]").textContent));
    // Foto no cartão do 1º serviço
    await page.locator("[data-servicos-lista] li").first().locator("[data-campo=foto]").selectOption("nova:1");
    await page.locator("#autorizacao").check();
    await page.locator("#material-form button[type=submit]").click();
    await page.waitForURL(/\/previa\/\?id=/);
    const novos = fake.emails().slice(emailsAntes);
    assert(novos.some((e) => /Convite usado/.test(e.subject)), "aviso de convite usado não enviado");
    const aviso = novos.find((e) => /Material recebido BM-/.test(e.subject));
    assert(aviso && aviso.subject.includes(id) && /Volume brasileiro/.test(aviso.text), "e-mail do material sem protocolo/pedido/serviços");
    const tam = await envCompleto.DB.prepare("SELECT MAX(LENGTH(bytes)) AS t FROM material_fotos").first();
    if (FOTO.length > 20000) assert(tam.t < FOTO.length, `foto não foi reduzida no celular (${tam.t} ≥ ${FOTO.length})`);

    // 3. prévia com o modelo escolhido (o envio já abriu a prévia)
    await page.locator("[data-pagina]").waitFor();
    assert(await page.evaluate(() => document.body.classList.contains("demo--lash")), "modelo lash não aplicado");
    assert((await page.locator("[data-negocio]").textContent()) === "Maria Lash", "nome errado na prévia");
    assert((await page.locator(".d-service").count()) === 3, "serviços não apareceram");
    assert(/R\$ 150/.test(await page.locator(".d-service").first().textContent()), "preço não apareceu");
    await page.waitForFunction(() => { const i = document.querySelector(".d-service .d-service__foto"); return i && i.complete && i.naturalWidth > 0; });
    await page.waitForFunction(() => { const i = document.querySelector("[data-hero-img]"); return i.complete && i.naturalWidth > 100; });
    // Agendamento igual ao das demonstrações, com os serviços dela (na prévia não abre o WhatsApp)
    await page.locator("[data-agendar]").first().click();
    const agenda = page.locator("form[data-booking]");
    await agenda.waitFor();
    assert((await agenda.locator("[name=servico] option").count()) === 4, "serviços não entraram no agendamento");
    // "Agendar" no cartão do serviço já marca o serviço no formulário
    await page.locator(".d-service [data-book]").nth(1).click();
    const escolhido = await agenda.locator("#servico").inputValue();
    assert(escolhido && escolhido === await page.locator(".d-service [data-book]").nth(1).getAttribute("data-book"), "serviço não veio marcado: " + escolhido);
    await agenda.locator("#nome").fill("Cliente Teste");
    const diaAberto = await page.evaluate(() => {
      const fechados = (document.querySelector("form[data-booking]").getAttribute("data-closed") || "").split(",").filter(Boolean).map(Number);
      const d = new Date(); d.setDate(d.getDate() + 1);
      while (fechados.includes(d.getDay())) d.setDate(d.getDate() + 1);
      const p = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    });
    await agenda.locator("#data").fill(diaAberto);
    await agenda.locator("#data").dispatchEvent("change");
    await agenda.locator("#horario").selectOption({ index: 1 });
    await agenda.locator("button[type=submit]").click();
    assert(/Cliente Teste/.test(await page.locator("[data-agenda-aviso]").textContent()), "prévia da mensagem de agendamento ausente: " + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("form[data-booking] .d-error")].map((e) => e.textContent).concat([document.querySelector("#data").value, document.querySelector("#horario").value, document.querySelector("form[data-booking]").getAttribute("data-closed")]))));

    // 4. aprovar
    await page.locator("[data-aprovar]").click();
    await page.waitForFunction(() => /aguardando publicação/.test(document.querySelector("[data-barra-texto]").textContent));
    assert(fake.emails().some((e) => /Prévia aprovada/.test(e.subject) && e.subject.includes(id)), "aviso de aprovação não enviado");

    // 5. pedido mostra "Aguardando publicação"
    await page.locator("[data-pedido-link]").click();
    await page.waitForFunction(() => document.querySelector("[data-titulo]").textContent === "Aguardando publicação");
    assert(/Cortesia/.test(await page.locator("[data-badge]").textContent()), "deveria indicar cortesia");
    assert((await page.locator("[data-total]").textContent()).includes("R$ 0,00"), "cortesia deveria ser R$ 0");
    assert(await page.locator("[data-dominio-nota]").isVisible(), "nota sobre domínio depois da aprovação ausente");

    // 6. painel marca como publicado
    const adm = await ctx.newPage();
    await adm.goto(baseC + "/admin/");
    await adm.locator("#senha").fill("errada-errada-errada");
    await adm.locator("[data-login] button").click();
    await adm.waitForFunction(() => /incorreta/.test(document.querySelector("[data-login-erro]").textContent));
    await adm.locator("#senha").fill(envCompleto.ADMIN_TOKEN);
    await adm.locator("[data-login] button").click();
    await adm.locator("[data-painel]").waitFor();
    // Endereço vazio = automático /s/<nome-do-negócio>
    await adm.locator(`#url-${id} ~ button`).click();
    await adm.waitForFunction(() => /Publicada/.test(document.querySelector("[data-pedidos]").textContent));
    await page.reload();
    await page.waitForFunction(() => document.querySelector("[data-titulo]").textContent === "Sua página está no ar");
    const publicado = await page.locator("[data-publicada]").getAttribute("href");
    assert(publicado === baseC + "/s/maria-lash", "link publicado errado: " + publicado);
    assert(await page.locator("[data-material]").isHidden(), "sem manutenção, edição não deveria aparecer");

    // 6b. site público: mesmos dados, sem barra de prévia, WhatsApp de verdade
    const pub = await ctx.newPage();
    await pub.goto(publicado);
    await pub.locator("[data-pagina]").waitFor();
    assert((await pub.locator("[data-negocio]").textContent()) === "Maria Lash", "nome errado no site publicado");
    assert(await pub.evaluate(() => document.body.classList.contains("demo--lash")), "modelo errado no site publicado");
    assert((await pub.locator("[data-barra], .previa-banner").count()) === 0, "site publicado não deve ter barra de prévia");
    assert(await pub.locator("form[data-booking]").isVisible(), "formulário de agendamento ausente no site");
    assert((await pub.locator("[data-fab-whatsapp]").getAttribute("href")).startsWith("https://wa.me/5585988887777?text="), "botão flutuante do WhatsApp ausente");
    assert((await pub.locator("[data-falar-direto]").getAttribute("href")).startsWith("https://wa.me/5585988887777"), "link 'falar direto' ausente");
    assert(await pub.evaluate(() => document.querySelector("form[data-booking]").getAttribute("data-agenda-whatsapp")) === "85988887777", "WhatsApp do agendamento errado");
    await pub.waitForFunction(() => { const i = document.querySelector("[data-hero-img]"); return i.complete && i.naturalWidth > 100; });
    await pub.close();

    // 6c. mensalidade paga: painel libera a edição e o pedido mostra "Editar meu site"
    await adm.getByRole("button", { name: "Liberar edição por 30 dias" }).click();
    await adm.waitForFunction(() => /liberada até/.test(document.querySelector("[data-pedidos]").textContent));
    await page.reload();
    await page.waitForFunction(() => document.querySelector("[data-titulo]").textContent === "Sua página está no ar");
    assert((await page.locator("[data-material]").textContent()) === "Editar meu site", "botão de edição ausente");

    // 7. convite não pode ser usado de novo (outro aparelho)
    const outro = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();
    await outro.goto(baseC + link);
    await outro.waitForFunction(() => document.querySelector("[data-titulo]").textContent === "Este convite já foi usado");
    assert(await outro.locator("form[data-convite]").isHidden(), "formulário não deveria aparecer");
    // mesmo aparelho: volta ao pedido
    await page.goto(baseC + link);
    await page.waitForFunction(() => document.querySelector("[data-titulo]").textContent === "Este convite já foi usado");
    assert(await page.locator("[data-meu-pedido]").isVisible(), "deveria oferecer voltar ao pedido");
    assert(problems.length === 0, problems.join("\n"));
    await ctx.close();
  });
  await test("piloto: link de convite inválido não mostra formulário", async () => {
    const { page } = await open(mobile, "/convite/?c=" + "0".repeat(32), baseC);
    await page.waitForFunction(() => document.querySelector("[data-titulo]").textContent === "Convite não encontrado");
    assert(await page.locator("form[data-convite]").isHidden(), "formulário não deveria aparecer");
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
    const href = await page.locator(".btn-outline-light[data-whatsapp]").getAttribute("href");
    assert(href.startsWith("https://wa.me/" + number + "?text="), "link do WhatsApp errado: " + href);
    assert((await page.locator(".hero__actions a").first().getAttribute("href")) === "/contratar/", "primeiro botão deveria levar à contratação");
    await page.goto(base + "/demos/manicure/");
    await page.locator("[data-whatsapp]").first().click();
    assert(await page.locator("#wa-dialog").isVisible(), "demo deveria continuar em modo demonstração");
    await page.goto(base + "/contratar/");
    await page.waitForFunction(() => !document.querySelector("[data-submit]").disabled);
    await preencher(page);
    await page.locator("[data-submit]").click();
    await page.locator("[data-pay]").waitFor();
    await page.locator("[data-whatsapp-order]").click();
    await page.waitForTimeout(500);
    assert(opened.some((u) => u.startsWith("https://wa.me/" + number) && decodeURIComponent(u).includes("Pedido: BP-")), "pedido não abriu o WhatsApp: " + opened.join(", "));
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
  serverC.close();
  fake.restaurar();
  const failed = results.filter((r) => !r[0]).length;
  console.log(`\n${results.length - failed}/${results.length} testes passaram.`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
