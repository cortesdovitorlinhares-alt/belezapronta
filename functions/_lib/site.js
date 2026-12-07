// Site publicado: pedido pelo slug + material que está no ar.

import { ETAPA } from "./pedidos.js";

export const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;

export async function siteDoSlug(db, slug) {
  if (!SLUG.test(slug)) return null;
  const pedido = await db.prepare("SELECT * FROM pedidos WHERE slug = ? AND etapa = ?").bind(slug, ETAPA.PUBLICADO).first();
  if (!pedido || !pedido.material_publicado) return null;
  if (["cancelado", "reembolsado"].includes(pedido.status)) return null;
  const m = await db.prepare("SELECT protocolo, fotos, dados FROM materiais WHERE protocolo = ? AND pedido_id = ?")
    .bind(pedido.material_publicado, pedido.id).first();
  if (!m) return null;
  let dados = {}, fotos = [];
  try { dados = JSON.parse(m.dados || "{}") || {}; } catch { dados = {}; }
  try { fotos = JSON.parse(m.fotos || "[]") || []; } catch { fotos = []; }
  return { pedido, material: { protocolo: m.protocolo, dados, fotos } };
}
