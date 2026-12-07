// Troca a versão (?v=...) de CSS, JS e do catálogo em TODAS as páginas e
// scripts, para obrigar os navegadores a baixar os arquivos novos.
// Uso: npm run versao            (usa a data de hoje + letra)
//      npm run versao -- 20261209a

import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const ignorar = new Set(["node_modules", ".git", "tests", "functions", "scripts", "docs", ".wrangler"]);

function arquivos(dir, out = []) {
  for (const nome of readdirSync(dir)) {
    if (ignorar.has(nome)) continue;
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) arquivos(p, out);
    else if (/\.(html|js)$/.test(nome)) out.push(p);
  }
  return out;
}

const hoje = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const atual = (readFileSync(join(raiz, "index.html"), "utf8").match(/\?v=(\w+)"/) || [])[1] || "";
function proxima(v) {
  // 20261208 → 20261208a → 20261208b ...
  const letra = v.slice(8);
  return v.slice(0, 8) + (letra ? String.fromCharCode(letra.charCodeAt(0) + 1) : "a");
}
let nova = process.argv[2];
if (!nova) {
  // Nunca volta atrás (o fuso horário pode dar uma data "menor"):
  // usa a data de hoje só se ela for maior que a versão atual.
  nova = hoje > atual.slice(0, 8) ? hoje : proxima(atual);
}
if (nova === atual) {
  console.error("A versão nova precisa ser diferente da atual (" + atual + ").");
  process.exit(1);
}
if (!/^\w{4,20}$/.test(nova)) {
  console.error("Versão inválida:", nova);
  process.exit(1);
}

const padrao = /((?:href|src)="\/assets\/(?:css|js)\/[^"?]+|import\("\/assets\/data\/[^"?]+)\?v=\w+/g;
let total = 0;
for (const f of arquivos(raiz)) {
  const antes = readFileSync(f, "utf8");
  const depois = antes.replace(padrao, (_, inicio) => { total++; return inicio + "?v=" + nova; });
  if (depois !== antes) writeFileSync(f, depois);
}
console.log(`Versão ${atual || "(nenhuma)"} → ${nova} em ${total} referências.`);
console.log("Rode `npm test` e confira a prévia antes de publicar.");
