// GET /api/pedidos/BP-XXXXXXXX/previa?t=<token> — dados para a prévia
// automática (modelo escolhido + último material enviado). As fotos vêm como
// links assinados que valem 1 hora.

import { json, erro } from "../../../_lib/http.js";
import { pedidoComToken } from "../../../_lib/pedidos.js";
import { montarPrevia } from "../../../_lib/previa.js";
import { temSegredoLinks } from "../../../_lib/config.js";

export async function onRequestGet({ request, env, params }) {
  if (!env.DB || !temSegredoLinks(env)) return json({ error: "Prévia ainda não está ativa." }, 503);
  const url = new URL(request.url);
  const pedido = await pedidoComToken(env.DB, String(params.id || ""), url.searchParams.get("t"));
  if (!pedido) return erro("Pedido não encontrado. Confira o link.", 404);
  const previa = await montarPrevia(env, pedido, url.origin);
  if (!previa) return json({ semMaterial: true, error: "Ainda não recebemos o material deste pedido." });
  return json(previa);
}
