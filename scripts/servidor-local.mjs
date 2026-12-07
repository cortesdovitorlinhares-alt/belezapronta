// Servidor local com o backend SIMULADO (D1, R2, Asaas, Resend e RDAP falsos).
// Serve para ver o fluxo completo no computador sem configurar nada.
// Nenhuma cobrança ou e-mail real acontece.
//
// Uso: npm run dev                → http://localhost:8788 (fluxo completo)
//      npm run dev -- --simples   → sem banco (como a produção antes do D1)
// Simular pagamento: npm run dev e, depois de criar um pedido, abra
//      http://localhost:8788/_simular/pagar?id=BP-XXXXXXXX

import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ambienteCompleto, instalarFetchFalso } from "../tests/simuladores.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const simples = process.argv.includes("--simples");
const porta = Number(process.env.PORT || 8788);
const env = simples ? {} : ambienteCompleto();
const fake = instalarFetchFalso({ rdap: { "ocupado.com.br": 200, "ocupado.com": 200, "duvida.com.br": "erro" } });

const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".xml": "application/xml", ".txt": "text/plain" };
const ROTAS = [
  [/^\/api\/status$/, "api/status.js"],
  [/^\/api\/dominio$/, "api/dominio.js"],
  [/^\/api\/pedidos$/, "api/pedidos/index.js"],
  [/^\/api\/pedidos\/([^/]+)$/, "api/pedidos/[id].js", "id"],
  [/^\/api\/asaas\/webhook$/, "api/asaas/webhook.js"],
  [/^\/api\/material$/, "api/material.js"],
  [/^\/api\/material\/foto$/, "api/material/foto.js"]
];

async function api(req, res, caminho) {
  for (const [re, arquivo, param] of ROTAS) {
    const m = caminho.match(re);
    if (!m) continue;
    const mod = await import(pathToFileURL(join(raiz, "functions", arquivo)).href);
    const handler = mod["onRequest" + req.method[0] + req.method.slice(1).toLowerCase()];
    if (!handler) { res.writeHead(405); return res.end(); }
    const partes = [];
    for await (const c of req) partes.push(c);
    const request = new Request(`http://${req.headers.host}${req.url}`, {
      method: req.method, headers: req.headers,
      body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(partes)
    });
    const espera = [];
    const r = await handler({ request, env, params: param ? { [param]: decodeURIComponent(m[1]) } : {}, waitUntil: (p) => espera.push(p) });
    await Promise.all(espera);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  res.writeHead(404); res.end();
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/_simular/pagar" && !simples) {
      const id = url.searchParams.get("id");
      const p = await env.DB.prepare("SELECT asaas_checkout_id FROM pedidos WHERE id = ?").bind(id).first();
      const { onRequestPost } = await import(pathToFileURL(join(raiz, "functions/api/asaas/webhook.js")).href);
      const evento = { id: "evt_local_" + Date.now(), event: "CHECKOUT_PAID", checkout: { id: p && p.asaas_checkout_id, externalReference: id } };
      const r = await onRequestPost({ request: new Request("http://local/api/asaas/webhook", { method: "POST", body: JSON.stringify(evento), headers: { "asaas-access-token": env.ASAAS_WEBHOOK_TOKEN } }), env });
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end(`Webhook simulado: ${JSON.stringify(await r.json())}`);
    }
    if (url.pathname.startsWith("/api/")) return await api(req, res, url.pathname);
    let caminho = decodeURIComponent(url.pathname);
    if (caminho.endsWith("/")) caminho += "index.html";
    const arquivo = join(raiz, normalize(caminho));
    const ok = arquivo.startsWith(raiz) && existsSync(arquivo) && statSync(arquivo).isFile();
    const alvo = ok ? arquivo : join(raiz, "404.html");
    res.writeHead(ok ? 200 : 404, { "Content-Type": TIPOS[extname(alvo)] || "application/octet-stream" });
    res.end(readFileSync(alvo));
  } catch (e) {
    console.error(e);
    res.writeHead(500); res.end(String(e));
  }
}).listen(porta, () => {
  console.log(`BelezaPronta local (${simples ? "sem banco" : "backend simulado"}): http://localhost:${porta}`);
  if (!simples) console.log("Simular pagamento confirmado: /_simular/pagar?id=BP-XXXXXXXX");
  console.log("E-mails simulados aparecem abaixo.");
  const enviados = fake.chamadas;
  setInterval(() => {
    while (enviados.length) {
      const c = enviados.shift();
      if (c.url.startsWith("https://api.resend.com")) {
        const e = JSON.parse(c.corpo);
        console.log(`\n✉️  ${e.subject}\n${e.text}\n`);
      }
    }
  }, 500).unref();
});
