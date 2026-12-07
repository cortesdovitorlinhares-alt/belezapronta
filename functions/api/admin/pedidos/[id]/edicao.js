// POST /api/admin/pedidos/BP-XXXXXXXX/edicao { dias } — libera a edição do
// site publicado (manutenção mensal paga). Soma os dias a partir de hoje ou do
// fim da liberação atual, o que for mais tarde. { dias: 0 } encerra.

import { json, erro, lerJson } from "../../../../_lib/http.js";
import { exigirAdmin } from "../../../../_lib/admin.js";
import { pedidoPorId, visaoPublica, agoraIso } from "../../../../_lib/pedidos.js";

export async function onRequestPost({ request, env, params }) {
  const bloqueio = exigirAdmin(request, env);
  if (bloqueio) return bloqueio;
  const pedido = await pedidoPorId(env.DB, String(params.id || ""));
  if (!pedido) return erro("Pedido não encontrado.", 404);
  const corpo = (await lerJson(request)) || {};
  const dias = Number(corpo.dias);
  if (!Number.isInteger(dias) || dias < 0 || dias > 400) return erro("Informe os dias (0 a 400).");
  const agora = Date.now();
  let ate = null;
  if (dias > 0) {
    const base = Math.max(agora, pedido.edicao_ate ? Date.parse(pedido.edicao_ate) || 0 : 0);
    ate = new Date(base + dias * 864e5).toISOString();
  }
  await env.DB.prepare("UPDATE pedidos SET edicao_ate = ?, atualizado_em = ? WHERE id = ?").bind(ate, agoraIso(), pedido.id).run();
  return json({ pedido: visaoPublica(await pedidoPorId(env.DB, pedido.id)) });
}
