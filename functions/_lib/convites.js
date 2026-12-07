// Convites de cortesia: código só no link; no banco, o SHA-256 dele.

import { sha256, hex } from "./seguranca.js";

export const CODIGO = /^[a-f0-9]{32}$/;

export function novoCodigo() {
  return hex(crypto.getRandomValues(new Uint8Array(16)));
}

export async function conviteDoCodigo(db, codigo) {
  if (!CODIGO.test(codigo || "")) return null;
  return db.prepare("SELECT * FROM convites WHERE codigo_hash = ?").bind(await sha256(codigo)).first();
}

export function expirado(convite) {
  return Boolean(convite && convite.expira_em && convite.expira_em < new Date().toISOString());
}
