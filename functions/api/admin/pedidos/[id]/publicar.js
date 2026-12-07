// POST /api/admin/pedidos/BP-XXXXXXXX/publicar { url? } — publica o site.
// Sem url: cria o endereço automático <origem>/s/<nome-do-negocio>, que mostra
// a versão aprovada pela cliente. Com url: registra um endereço externo
// (ex.: domínio próprio). Só depois da aprovação da cliente.

import { json, erro, lerJson } from "../../../../_lib/http.js";
import { exigirAdmin } from "../../../../_lib/admin.js";
import { pedidoPorId, visaoPublica, agoraIso, ETAPA, slugDoNegocio, slugLivre } from "../../../../_lib/pedidos.js";
import { ultimoMaterial } from "../../../../_lib/material.js";

export async function onRequestPost({ request, env, params }) {
  const bloqueio = exigirAdmin(request, env);
  if (bloqueio) return bloqueio;
  const pedido = await pedidoPorId(env.DB, String(params.id || ""));
  if (!pedido) return erro("Pedido não encontrado.", 404);
  if (pedido.etapa !== ETAPA.APROVADO && pedido.etapa !== ETAPA.PUBLICADO) {
    return erro("A cliente ainda não aprovou a prévia.", 409);
  }
  const corpo = (await lerJson(request)) || {};
  const ultimo = await ultimoMaterial(env.DB, pedido.id);
  const nome = (ultimo && ultimo.dados && ultimo.dados.negocio) || pedido.negocio;
  const slug = pedido.slug || await slugLivre(env.DB, slugDoNegocio(nome), pedido.id);
  let url;
  if (corpo.url) {
    try { url = new URL(String(corpo.url)); } catch { url = null; }
    if (!url || url.protocol !== "https:" || String(corpo.url).length > 200) return erro("Informe o endereço começando com https:// (ou deixe vazio para o automático).");
  } else {
    url = new URL(`/s/${slug}`, new URL(request.url).origin);
  }
  let materialPublicado = pedido.material_publicado;
  if (!materialPublicado) materialPublicado = ultimo ? ultimo.protocolo : null;
  const agora = agoraIso();
  await env.DB.prepare(
    "UPDATE pedidos SET etapa = ?, slug = ?, url_publicada = ?, material_publicado = ?, publicado_em = COALESCE(publicado_em, ?), atualizado_em = ? WHERE id = ?"
  ).bind(ETAPA.PUBLICADO, slug, url.toString(), materialPublicado, agora, agora, pedido.id).run();
  return json({ pedido: visaoPublica(await pedidoPorId(env.DB, pedido.id)) });
}
