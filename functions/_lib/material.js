/*
 * Material da cliente (dados organizados + fotos) guardado no D1.
 * As fotos chegam já reduzidas pelo navegador (até 1600 px). O D1 aceita
 * até ~2 MB por linha, então o limite aqui é 1,8 MB por foto.
 */

export const LIMITE_FOTO = 1_800_000;
export const MAX_FOTOS = 12;
export const CHAVE_FOTO = /^(BM-[A-Z0-9]{8})\/([1-9]\d?)$/;

/** Confere o formato pelos primeiros bytes (não confia na extensão). */
export function formatoDaFoto(bytes) {
  const b = bytes.subarray(0, 12);
  const t = String.fromCharCode(...b);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && t.slice(1, 8) === "PNG\r\n\x1a\n") return "image/png";
  if (t.startsWith("RIFF") && t.slice(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** "110" / "110,00" / "R$ 130.00" → "R$ 110,00"; outro texto fica como está. */
export function formatarPreco(parte) {
  const m = /^(?:R\$\s*)?(\d{1,5})(?:[.,](\d{1,2}))?$/i.exec(String(parte || "").trim());
  if (!m) return String(parte || "").trim();
  return `R$ ${m[1]},${(m[2] || "00").padEnd(2, "0")}`;
}

/** "Unha em gel | R$ 70 | 1h" (ou "Clássico / 110,00") → { nome, detalhe }. Uma linha por serviço. */
export function lerServicos(texto) {
  return String(texto || "").split(/\r?\n/)
    .map((l) => l.replace(/^[\s•\-–*]+/, "").trim())
    .filter(Boolean)
    .slice(0, 30)
    .map((linha) => {
      // Com "|" (lista do site), só o "|" separa: o nome pode ter traço ("Cílios - Clássico")
      const sep = linha.includes("|") ? /\s*\|\s*/ : /\s*;\s*|\s+[-–—]\s+(?=(?:R\$\s*)?\d)|\s*\/\s*(?=(?:R\$\s*)?\d)/;
      const partes = linha.split(sep).map((p) => p.trim()).filter(Boolean);
      const resto = partes.slice(1).map(formatarPreco);
      return { nome: (partes[0] || "").slice(0, 80), detalhe: resto.join(" · ").slice(0, 80) };
    })
    .filter((s) => s.nome);
}

/** Último material enviado para um pedido (ou null). */
export async function ultimoMaterial(db, pedidoId) {
  const m = await db.prepare(
    "SELECT protocolo, criado_em, negocio, email, detalhes, fotos, dados FROM materiais WHERE pedido_id = ? ORDER BY criado_em DESC, rowid DESC LIMIT 1"
  ).bind(pedidoId).first();
  if (!m) return null;
  let dados = {};
  try { dados = JSON.parse(m.dados || "{}") || {}; } catch { dados = {}; }
  let fotos = [];
  try { fotos = JSON.parse(m.fotos || "[]") || []; } catch { fotos = []; }
  return { ...m, dados, fotos };
}

export async function contarMateriais(db, pedidoId) {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM materiais WHERE pedido_id = ?").bind(pedidoId).first();
  return r ? Number(r.n) : 0;
}

/** Lê uma foto do D1. chave = "BM-XXXXXXXX/1". */
export async function lerFoto(db, chave) {
  const m = CHAVE_FOTO.exec(chave || "");
  if (!m) return null;
  const f = await db.prepare("SELECT tipo, bytes FROM material_fotos WHERE protocolo = ? AND n = ?").bind(m[1], Number(m[2])).first();
  if (!f) return null;
  return { tipo: f.tipo, bytes: new Uint8Array(f.bytes) };
}
