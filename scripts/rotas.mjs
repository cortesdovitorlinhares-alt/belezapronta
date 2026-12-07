// Roteador que imita o Cloudflare Pages Functions: lê a pasta functions/api,
// entende [parametro] e index.js, e chama onRequestGet/Post/... com o
// contexto { request, env, params, waitUntil }. Usado pelo `npm run dev` e
// pelos testes no navegador.

import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

export function carregarRotas(raiz) {
  const base = join(raiz, "functions");
  const rotas = [];
  (function andar(dir) {
    for (const nome of readdirSync(dir)) {
      const p = join(dir, nome);
      if (statSync(p).isDirectory()) { if (!nome.startsWith("_")) andar(p); continue; }
      if (!nome.endsWith(".js")) continue;
      const partes = relative(base, p).split(sep);
      partes[partes.length - 1] = partes.at(-1).replace(/\.js$/, "");
      if (partes.at(-1) === "index") partes.pop();
      const params = [];
      const re = partes.map((s) => {
        const m = /^\[(\w+)\]$/.exec(s);
        if (m) { params.push(m[1]); return "([^/]+)"; }
        return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }).join("/");
      rotas.push({ re: new RegExp("^/" + re + "/?$"), arquivo: p, params, dinamica: params.length });
    }
  })(base);
  // Rotas fixas antes das dinâmicas (como o Cloudflare)
  return rotas.sort((a, b) => a.dinamica - b.dinamica);
}

/** Atende a requisição Node com a função certa. Devolve false se não houver rota. */
export async function despachar(rotas, req, res, env) {
  const caminho = new URL(req.url, "http://x").pathname;
  for (const rota of rotas) {
    const m = caminho.match(rota.re);
    if (!m) continue;
    const mod = await import(pathToFileURL(rota.arquivo).href);
    const handler = mod["onRequest" + req.method[0] + req.method.slice(1).toLowerCase()] || mod.onRequest;
    if (!handler) { res.writeHead(405); res.end(); return true; }
    const partes = [];
    for await (const c of req) partes.push(c);
    const request = new Request(`http://${req.headers.host}${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(partes)
    });
    const params = Object.fromEntries(rota.params.map((nome, i) => [nome, decodeURIComponent(m[i + 1])]));
    const espera = [];
    const resposta = await handler({ request, env, params, waitUntil: (p) => espera.push(p) });
    await Promise.all(espera);
    res.writeHead(resposta.status, Object.fromEntries(resposta.headers));
    res.end(Buffer.from(await resposta.arrayBuffer()));
    return true;
  }
  return false;
}
