// GET /api/pedidos/BP-XXXXXXXX?t=<token> — situação do pedido para a cliente.
// "pago" só aparece depois da confirmação do Asaas pelo webhook.

import { json, erro } from "../../../_lib/http.js";
import { pedidoComToken, visaoPublica } from "../../../_lib/pedidos.js";
import { contarMateriais } from "../../../_lib/material.js";

export async function onRequestGet({ request, env, params }) {
  if (!env.DB) return json({ error: "Acompanhamento ainda não está ativo.", fallback: true }, 503);
  const token = new URL(request.url).searchParams.get("t");
  const pedido = await pedidoComToken(env.DB, String(params.id || ""), token);
  if (!pedido) return erro("Pedido não encontrado. Confira o link.", 404);
  return json({ pedido: { ...visaoPublica(pedido), materiais: await contarMateriais(env.DB, pedido.id) } });
}
