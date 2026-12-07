// Números aleatórios, comparação em tempo constante e links assinados.

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O, 1/I

/** Protocolo legível, ex.: BP-7KQ2M9XA (8 caracteres, ~40 bits). */
export function protocolo(prefixo = "BP") {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let saida = "";
  for (const b of bytes) saida += ALFABETO[b % ALFABETO.length];
  return prefixo + "-" + saida;
}

/** Token secreto para acompanhar o pedido (vai só no link da cliente). */
export function tokenSecreto() {
  return hex(crypto.getRandomValues(new Uint8Array(24)));
}

export function hex(bytes) {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256(textoOuBytes) {
  const dados = typeof textoOuBytes === "string" ? new TextEncoder().encode(textoOuBytes) : textoOuBytes;
  return hex(await crypto.subtle.digest("SHA-256", dados));
}

/** Compara dois textos sem vazar, pelo tempo, onde eles diferem. */
export function iguaisTempoConstante(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

async function chaveHmac(segredo) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

export async function assinar(segredo, mensagem) {
  const chave = await chaveHmac(segredo);
  return hex(await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(mensagem)));
}

/** Link assinado com validade (ex.: foto enviada pela cliente). */
export async function linkAssinado(origem, caminho, chaveArquivo, segredo, validadeMs) {
  const exp = Date.now() + validadeMs;
  const sig = await assinar(segredo, chaveArquivo + "|" + exp);
  const url = new URL(caminho, origem);
  url.searchParams.set("k", chaveArquivo);
  url.searchParams.set("exp", String(exp));
  url.searchParams.set("sig", sig);
  return url.toString();
}

export async function conferirAssinatura(segredo, chaveArquivo, exp, sig) {
  if (!segredo || !chaveArquivo || !/^\d{10,16}$/.test(exp || "") || !/^[a-f0-9]{64}$/.test(sig || "")) return false;
  if (Number(exp) < Date.now()) return false;
  return iguaisTempoConstante(await assinar(segredo, chaveArquivo + "|" + exp), sig);
}
