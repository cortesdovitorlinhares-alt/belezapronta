// GET /api/admin/pedidos/BP-XXXXXXXX/previa — a mesma prévia que a cliente vê.

import { json, erro } from "../../../../_lib/http.js";
import { exigirAdmin } from "../../../../_lib/admin.js";
import { pedidoPorId } from "../../../../_lib/pedidos.js";
import { montarPrevia } from "../../../../_lib/previa.js";

export async function onRequestGet({ request, env, params }) {
  const bloqueio = exigirAdmin(request, env);
  if (bloqueio) return bloqueio;
  const pedido = await pedidoPorId(env.DB, String(params.id || ""));
  if (!pedido) return erro("Pedido não encontrado.", 404);
  const previa = await montarPrevia(env, pedido, new URL(request.url).origin);
  return json(previa || { semMaterial: true });
}
