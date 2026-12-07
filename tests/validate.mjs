// Validação estática (sem dependências): estrutura HTML, SEO, acessibilidade
// básica, links internos e regras de segurança compatíveis com a CSP.
// Uso: node tests/validate.mjs
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import catalogo, { totalDoPedido, chaveDoPedido } from "../assets/data/catalogo.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const skip = new Set(["node_modules", ".git", "tests", "test-results", ".wrangler", "docs", "scripts"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(root);
const assetVersions = new Set();
const htmlFiles = files.filter((f) => f.endsWith(".html"));
const errors = [];
let checks = 0;

function check(cond, file, msg) {
  checks++;
  if (!cond) errors.push(`${relative(root, file)}: ${msg}`);
}

for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  const is404 = file.endsWith("404.html");

  check(/^<!DOCTYPE html>/i.test(html), file, "falta <!DOCTYPE html>");
  check(/<html lang="pt-BR"/.test(html), file, 'falta lang="pt-BR"');
  check(/<meta charset="utf-8">/i.test(html), file, "falta meta charset");
  check(/<meta name="viewport" content="width=device-width, initial-scale=1">/.test(html), file, "falta meta viewport");
  check(!/user-scalable=no|maximum-scale=1/.test(html), file, "zoom bloqueado (ruim para acessibilidade)");

  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
  check(title.length >= 10 && title.length <= 90, file, `título ausente ou com tamanho inadequado (${title.length})`);
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
  check(desc.length >= 50 && desc.length <= 170, file, `meta description ausente ou com tamanho inadequado (${desc.length})`);

  check((html.match(/<h1[\s>]/g) || []).length === 1, file, "deve haver exatamente um <h1>");
  check(/<main[\s>]/.test(html), file, "falta <main>");
  if (!is404) check(/class="skip-link" href="#conteudo"/.test(html) && /id="conteudo"/.test(html), file, "falta link 'pular para o conteúdo'");

  // Imagens com alt e dimensões
  for (const img of html.match(/<img\b[^>]*>/g) || []) {
    check(/\balt="/.test(img), file, `imagem sem alt: ${img}`);
    check(/\bwidth="\d+"/.test(img) && /\bheight="\d+"/.test(img), file, `imagem sem width/height (CLS): ${img}`);
  }

  // Segurança: nada inline que a CSP bloquearia
  const scripts = html.match(/<script\b[^>]*>/g) || [];
  for (const s of scripts) {
    const isData = /type="application\/ld\+json"/.test(s);
    check(isData || /\bsrc="/.test(s), file, `script inline não permitido pela CSP: ${s}`);
  }
  check(!/\son[a-z]+="/i.test(html), file, "atributo de evento inline (onclick=...) não permitido pela CSP");
  check(!/\sstyle="/i.test(html), file, "atributo style inline não permitido pela CSP");
  check(!/<link[^>]+rel="(?:stylesheet|preload|modulepreload)"[^>]+href="https?:\/\//.test(html) && !/<script[^>]+src="https?:\/\//.test(html), file, "recurso externo (CDN) encontrado");

  // Links externos com target=_blank precisam de rel=noopener
  for (const a of html.match(/<a\b[^>]*target="_blank"[^>]*>/g) || []) {
    check(/rel="[^"]*noopener/.test(a), file, `target=_blank sem rel=noopener: ${a}`);
  }

  // Sem links reais de WhatsApp ou números de telefone reais no MVP
  check(!/wa\.me\/\d|api\.whatsapp\.com/.test(html), file, "link real de WhatsApp encontrado (MVP deve ser demonstrativo)");

  // Formulários: todo campo precisa de label
  for (const m of html.matchAll(/<(input|select|textarea)\b[^>]*\bid="([^"]+)"/g)) {
    check(html.includes(`for="${m[2]}"`), file, `campo #${m[2]} sem <label for>`);
  }

  // IDs únicos
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  check(dup.length === 0, file, `IDs duplicados: ${[...new Set(dup)].join(", ")}`);

  // Âncoras internas (#id) existem na página
  for (const m of html.matchAll(/href="#([^"]+)"/g)) {
    check(ids.includes(m[1]), file, `âncora #${m[1]} não existe`);
  }
  // aria-controls / aria-labelledby / aria-describedby apontam para IDs existentes
  for (const m of html.matchAll(/aria-(?:controls|labelledby|describedby)="([^"]+)"/g)) {
    for (const ref of m[1].split(/\s+/)) check(ids.includes(ref), file, `referência ARIA para #${ref} inexistente`);
  }

  // CSS e JS com a mesma versão (?v=) em todas as páginas: obriga o navegador
  // a baixar os arquivos novos depois de uma atualização.
  for (const m of html.matchAll(/(?:href|src)="(\/assets\/(?:css|js)\/[^"]+)"/g)) {
    const v = (m[1].match(/\?v=(\w+)$/) || [])[1];
    check(Boolean(v), file, `arquivo sem ?v= (cache antigo): ${m[1]}`);
    if (v) assetVersions.add(v);
  }

  // Links e recursos internos absolutos ("/...") existem no projeto
  for (const m of html.matchAll(/(?:href|src)="(\/[^"#?]*)(?:[#?][^"]*)?"/g)) {
    // /s/<nome> é reescrito para /site/ pelo _redirects (sites publicados das clientes)
    let target = join(root, /^\/s\/[a-z0-9-]+\/?$/.test(m[1]) ? "/site/" : decodeURIComponent(m[1]));
    if (target.endsWith("/") || /^\/s\//.test(m[1]) || m[1].endsWith("/")) target = target.endsWith("index.html") ? target : join(target, "index.html");
    check(existsSync(target), file, `link interno quebrado: ${m[1]}`);
  }

  // Demonstrações: precisam deixar claro que os dados são fictícios e não ser indexadas
  if (file.includes(`${"demos"}`)) {
    check(/data-demo="true"/.test(html), file, 'demo sem data-demo="true" (WhatsApp precisa ficar em modo demonstração)');
    check(/class="demo-banner"/.test(html) && /fictícios/.test(html), file, "demo sem aviso de dados fictícios");
    check(/<meta name="robots" content="noindex/.test(html), file, "demo deveria ter noindex");
    check(/data-booking/.test(html), file, "demo sem formulário de agendamento");
  }

  // JSON-LD válido
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let ok = true;
    try { JSON.parse(m[1]); } catch { ok = false; }
    check(ok, file, "JSON-LD inválido");
  }
}

// Site comercial: preços exigidos
const home = readFileSync(join(root, "index.html"), "utf8");
check(/plan__value">197</.test(home), join(root, "index.html"), "preço do plano inicial (R$ 197) não encontrado");
check(/plan__value">39</.test(home), join(root, "index.html"), "preço da manutenção (R$ 39) não encontrado");
for (const demo of ["manicure", "lash-designer", "salao"]) {
  check(home.includes(`href="/demos/${demo}/"`), join(root, "index.html"), `link para a demo ${demo} ausente`);
}

// Catálogo único (assets/data/catalogo.js) x textos das páginas
const real = (v) => "R$ " + v;
const contratar = readFileSync(join(root, "contratar", "index.html"), "utf8");
const fContratar = join(root, "contratar", "index.html");
const fHome = join(root, "index.html");
check(home.includes(`plan__value">${catalogo.plano.preco}<`), fHome, "preço do plano diferente do catálogo");
check(home.includes(`plan__value">${catalogo.manutencao.preco}<`), fHome, "preço da manutenção diferente do catálogo");
check(home.includes(`+ ${real(catalogo.dominio[".com.br"].preco)} <small>`), fHome, "preço do domínio diferente do catálogo");
check(home.includes(`os dois por ${real(catalogo.dominio.ambos.preco)}`), fHome, "preço dos dois domínios diferente do catálogo");
check(contratar.includes(`data-preco="plano">${real(catalogo.plano.preco)}<`), fContratar, "preço do plano diferente do catálogo");
for (const [ext, item] of Object.entries(catalogo.dominio)) {
  check(contratar.includes(`data-preco="dominio:${ext}">${real(item.preco)} no 1º ano<`), fContratar, `preço do domínio ${ext} diferente do catálogo`);
}
for (const [chave, ext] of [["plano", null], [".com.br", ".com.br"], ["ambos", "ambos"]]) {
  check(contratar.includes(`data-preco="total:${chave}">${real(totalDoPedido(catalogo, ext))}<`), fContratar, `total ${chave} diferente do catálogo`);
}
for (const ext of [null, ".com.br", ".com", "ambos"]) {
  const link = catalogo.links[chaveDoPedido(ext)];
  check(link && /^https:\/\/www\.asaas\.com\/\w+\/c\/\w+$/.test(link.url), root, `link do Asaas ausente/inválido para ${ext}`);
  check(link && link.valor === totalDoPedido(catalogo, ext), root, `link de ${ext} cobra ${link && link.valor}, total é ${totalDoPedido(catalogo, ext)}`);
}
check(catalogo.links.manutencao.valor === catalogo.manutencao.preco, root, "link da manutenção com valor diferente");
// Só prometer Pix quando ele estiver ativo
if (!catalogo.formasPagamento.includes("PIX")) {
  for (const file of htmlFiles) {
    const visivel = readFileSync(file, "utf8").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
    check(!/\bPix\b/i.test(visivel), file, "a página promete Pix, mas o catálogo diz que o Pix não está ativo");
  }
}
// A versão do catálogo importado pelo JS acompanha a das páginas
for (const f of files.filter((f) => /assets\/js\/.+\.js$/.test(f))) {
  for (const m of readFileSync(f, "utf8").matchAll(/import\("\/assets\/data\/[^"?]+\?v=(\w+)"\)/g)) assetVersions.add(m[1]);
}

const og = (home.match(/property="og:image" content="https:\/\/[^/]+(\/[^"]+)"/) || [])[1];
check(og && existsSync(join(root, og)), join(root, "index.html"), "imagem og:image ausente");

check(assetVersions.size === 1, root, `versões diferentes de CSS/JS entre páginas: ${[...assetVersions].join(", ")}`);

// Arquivos de publicação do Cloudflare Pages
for (const f of ["_headers", "robots.txt", "sitemap.xml", "404.html"]) {
  check(existsSync(join(root, f)), join(root, f), "arquivo obrigatório ausente");
}
const headers = readFileSync(join(root, "_headers"), "utf8");
for (const h of ["Content-Security-Policy", "X-Content-Type-Options", "Referrer-Policy", "X-Frame-Options", "Strict-Transport-Security", "Permissions-Policy"]) {
  check(headers.includes(h), join(root, "_headers"), `cabeçalho ${h} ausente`);
}

// Nenhum segredo/credencial no repositório
for (const f of files.filter((f) => /\.(html|js|css|md|txt|xml|json|toml)$|_headers$/.test(f))) {
  const t = readFileSync(f, "utf8");
  check(!/(api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"']{8,}/i.test(t), f, "possível credencial no código");
}

// Peso total (desempenho em celular)
// (só o que vai para o navegador: functions/ roda no servidor)
const weight = files
  .filter((f) => /\.(html|css|js|svg)$/.test(f) && !f.includes(`${join(root, "functions")}`))
  .reduce((sum, f) => sum + statSync(f).size, 0);
// (limite subiu de 250 para 300 KB com os sites das clientes: agenda, edição e área de entrar)
check(weight < 300 * 1024, root, `peso total de HTML/CSS/JS/SVG acima de 300 KB (${Math.round(weight / 1024)} KB)`);

if (errors.length) {
  console.error(`✗ ${errors.length} problema(s) em ${checks} verificações:\n`);
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
console.log(`✓ ${checks} verificações estáticas OK em ${htmlFiles.length} páginas (HTML/CSS/JS/SVG: ${Math.round(weight / 1024)} KB)`);
