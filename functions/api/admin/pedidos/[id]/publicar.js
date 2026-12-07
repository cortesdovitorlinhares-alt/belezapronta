// POST /api/admin/pedidos/BP-XXXXXXXX/publicar { url } — marca como publicado
// (a publicação em si ainda é manual). Só depois da aprovação da cliente.

import { json, erro, lerJson } from "../../../../_lib/http.js";
import { exigirAdmin } from "../../../../_lib/admin.js";
import { pedidoPorId, visaoPublica, agoraIso, ETAPA } from "../../../../_lib/pedidos.js";

export async function onRequestPost({ request, env, params }) {
  const bloqueio = exigirAdmin(request, env);
  if (bloqueio) return bloqueio;
  const pedido = await pedidoPorId(env.DB, String(params.id || ""));
  if (!pedido) return erro("Pedido não encontrado.", 404);
  if (pedido.etapa !== ETAPA.APROVADO && pedido.etapa !== ETAPA.PUBLICADO) {
    return erro("A cliente ainda não aprovou a prévia.", 409);
  }
  const corpo = (await lerJson(request)) || {};
  let url;
  try { url = new URL(String(corpo.url || "")); } catch { url = null; }
  if (!url || url.protocol !== "https:" || String(corpo.url).length > 200) return erro("Informe o endereço publicado, começando com https://");
  const agora = agoraIso();
  await env.DB.prepare("UPDATE pedidos SET etapa = ?, url_publicada = ?, publicado_em = COALESCE(publicado_em, ?), atualizado_em = ? WHERE id = ?")
    .bind(ETAPA.PUBLICADO, url.toString(), agora, agora, pedido.id).run();
  return json({ pedido: visaoPublica(await pedidoPorId(env.DB, pedido.id)) });
}
