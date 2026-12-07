// POST /api/admin/pedidos/BP-XXXXXXXX/novo-link — gera um link novo do pedido
// para a cliente que perdeu o acesso (outro celular, histórico apagado).
// O link antigo deixa de funcionar.

import { json, erro } from "../../../../_lib/http.js";
import { exigirAdmin } from "../../../../_lib/admin.js";
import { pedidoPorId, agoraIso } from "../../../../_lib/pedidos.js";
import { sha256, hex } from "../../../../_lib/seguranca.js";

export async function onRequestPost({ request, env, params }) {
  const bloqueio = exigirAdmin(request, env);
  if (bloqueio) return bloqueio;
  const pedido = await pedidoPorId(env.DB, String(params.id || ""));
  if (!pedido) return erro("Pedido não encontrado.", 404);
  const token = hex(crypto.getRandomValues(new Uint8Array(24)));
  await env.DB.prepare("UPDATE pedidos SET token_hash = ?, atualizado_em = ? WHERE id = ?")
    .bind(await sha256(token), agoraIso(), pedido.id).run();
  const link = `${new URL(request.url).origin}/pedido/?id=${pedido.id}&t=${token}`;
  return json({ link });
}
