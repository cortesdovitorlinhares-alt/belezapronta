// Simuladores do Cloudflare (D1, e R2 se precisar) e de serviços externos para os testes.
// D1 roda sobre o SQLite embutido do Node, com as migrações reais (migrations/).

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

// Aplica as migrações na ordem, como no painel do Cloudflare
const PASTA = fileURLToPath(new URL("../migrations/", import.meta.url));
const MIGRACOES = readdirSync(PASTA).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()
  .map((f) => readFileSync(PASTA + f, "utf8"));

class Stmt {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.db, this.sql, args.map((a) => (a === undefined ? null : a))); }
  run() {
    const r = this.db.prepare(this.sql).run(...this.args);
    return Promise.resolve({ success: true, meta: { changes: Number(r.changes) } });
  }
  first() {
    const r = this.db.prepare(this.sql).get(...this.args);
    return Promise.resolve(r ? { ...r } : null);
  }
  all() { return Promise.resolve({ results: this.db.prepare(this.sql).all(...this.args) }); }
}

export function criarD1() {
  const db = new DatabaseSync(":memory:");
  for (const sql of MIGRACOES) db.exec(sql);
  return {
    _sqlite: db,
    prepare(sql) { return new Stmt(db, sql); },
    async batch(stmts) {
      db.exec("BEGIN");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
  };
}

export function criarR2() {
  const objetos = new Map();
  return {
    objetos,
    async put(chave, corpo, opts = {}) {
      const bytes = corpo instanceof ReadableStream ? new Uint8Array(await new Response(corpo).arrayBuffer()) : corpo;
      objetos.set(chave, { bytes, httpMetadata: opts.httpMetadata || {}, uploaded: new Date() });
    },
    async get(chave) {
      const o = objetos.get(chave);
      if (!o) return null;
      return { body: new Blob([o.bytes]).stream(), httpMetadata: o.httpMetadata, uploaded: o.uploaded };
    },
    async delete(chaves) { for (const c of [].concat(chaves)) objetos.delete(c); }
  };
}

/**
 * Substitui o fetch global para Asaas, RDAP e Resend. Guarda as chamadas.
 * cenario: { rdap: { "nome.com.br": 404|200|500 }, asaasFalha: bool, resendFalha: bool }
 */
export function instalarFetchFalso(cenario = {}) {
  const original = globalThis.fetch;
  const chamadas = [];
  let checkouts = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input.url;
    const corpo = init.body ? String(init.body) : "";
    chamadas.push({ url, init, corpo });
    const u = new URL(url);
    if (u.hostname === "rdap.registro.br" || u.hostname === "rdap.verisign.com") {
      const dominio = decodeURIComponent(u.pathname.split("/").pop());
      const status = (cenario.rdap && cenario.rdap[dominio]) || 404;
      if (status === "erro") throw new TypeError("network");
      return new Response(status === 200 ? '{"objectClassName":"domain"}' : "{}", { status });
    }
    if (u.hostname.endsWith("asaas.com") && u.pathname.endsWith("/checkouts")) {
      if (cenario.asaasFalha) return new Response('{"errors":[{"description":"falha"}]}', { status: 400 });
      checkouts++;
      const id = "chk-" + checkouts;
      return Response.json({ id, link: "https://sandbox.asaas.com/checkoutSession/show/" + id, status: "ACTIVE" });
    }
    if (u.hostname === "api.resend.com") {
      return cenario.resendFalha ? new Response("{}", { status: 500 }) : Response.json({ id: "email-1" });
    }
    if (original) return original(input, init);
    throw new Error("fetch não simulado: " + url);
  };
  return {
    chamadas,
    emails: () => chamadas.filter((c) => c.url.startsWith("https://api.resend.com")).map((c) => JSON.parse(c.corpo)),
    checkouts: () => chamadas.filter((c) => c.url.includes("/checkouts")).map((c) => ({ ...c, json: JSON.parse(c.corpo) })),
    restaurar: () => { globalThis.fetch = original; }
  };
}

/** Ambiente completo, como ficará no Cloudflare depois de configurado. */
export function ambienteCompleto(extra = {}) {
  return {
    DB: criarD1(),
    RESEND_API_KEY: "re_teste",
    AVISO_EMAIL_DE: "BelezaPronta <onboarding@resend.dev>",
    AVISO_EMAIL_PARA: "dono@example.com",
    LINK_SECRET: "x".repeat(40),
    ADMIN_TOKEN: "admin-teste-" + "a".repeat(20),
    ASAAS_API_KEY: "chave-teste",
    ASAAS_AMBIENTE: "sandbox",
    ASAAS_WEBHOOK_TOKEN: "t".repeat(40),
    ...extra
  };
}

export const ORIGEM = "https://previa.belezapronta.pages.dev";

export function contexto(env, { url, method = "GET", body, headers = {}, params = {} }) {
  const espera = [];
  const request = new Request(ORIGEM + url, { method, body, headers });
  return {
    ctx: { request, env, params, waitUntil: (p) => espera.push(p) },
    terminar: () => Promise.all(espera)
  };
}
