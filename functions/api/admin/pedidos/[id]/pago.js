// POST /api/admin/pedidos/BP-XXXXXXXX/pago — confirmação MANUAL do pagamento,
// para quando o pagamento foi conferido no app do Asaas e o aviso automático
// (webhook) ainda não está ligado. Libera a aprovação da prévia pela cliente.

import { json, erro } from "../../../../_lib/http.js";
import { exigirAdmin } from "../../../../_lib/admin.js";
import { pedidoPorId, visaoPublica, agoraIso, STATUS } from "../../../../_lib/pedidos.js";

const PODE_CONFIRMAR = [STATUS.AGUARDANDO, STATUS.EXPIRADO].filter(Boolean);

export async function onRequestPost({ request, env, params }) {
  const bloqueio = exigirAdmin(request, env);
  if (bloqueio) return bloqueio;
  const pedido = await pedidoPorId(env.DB, String(params.id || ""));
  if (!pedido) return erro("Pedido não encontrado.", 404);
  if (pedido.tipo === "cortesia") return erro("Pedido de cortesia não tem pagamento.", 409);
  if (pedido.status === STATUS.PAGO) return json({ pedido: visaoPublica(pedido), jaPago: true });
  if (!PODE_CONFIRMAR.includes(pedido.status)) return erro(`Este pedido está "${pedido.status}" e não pode ser marcado como pago.`, 409);
  const agora = agoraIso();
  await env.DB.prepare("UPDATE pedidos SET status = ?, pago_em = COALESCE(pago_em, ?), atualizado_em = ? WHERE id = ? AND status = ?")
    .bind(STATUS.PAGO, agora, agora, pedido.id, pedido.status).run();
  return json({ pedido: visaoPublica(await pedidoPorId(env.DB, pedido.id)) });
}
