// POST /api/pedidos/BP-XXXXXXXX/publicar-alteracoes { t } — a cliente coloca
// no ar a versão mais nova do material (depois de ver a prévia).
// Antes da publicação: atualiza a versão aprovada. Depois: só com a
// manutenção mensal em dia (podeEditar).

import { json, erro, mesmaOrigem, lerJson } from "../../../_lib/http.js";
import { pedidoComToken, visaoPublica, agoraIso, ETAPA, podeEditar, MSG_SEM_EDICAO } from "../../../_lib/pedidos.js";
import { ultimoMaterial } from "../../../_lib/material.js";
import { tentarAviso } from "../../../_lib/email.js";

export async function onRequestPost({ request, env, params, waitUntil }) {
  if (!mesmaOrigem(request)) return erro("Origem inválida.", 403);
  if (!env.DB) return erro("Ainda não está ativo.", 503);
  const corpo = await lerJson(request);
  const pedido = await pedidoComToken(env.DB, String(params.id || ""), corpo && corpo.t);
  if (!pedido) return erro("Pedido não encontrado. Confira o link.", 404);
  if (pedido.etapa !== ETAPA.APROVADO && pedido.etapa !== ETAPA.PUBLICADO) {
    return erro("Aprove a prévia primeiro.", 409);
  }
  if (!podeEditar(pedido)) return erro(MSG_SEM_EDICAO, 403);
  const m = await ultimoMaterial(env.DB, pedido.id);
  if (!m) return erro("Nenhum material enviado.", 409);
  if (m.protocolo === pedido.material_publicado) return json({ pedido: visaoPublica(pedido), semMudancas: true });

  await env.DB.prepare("UPDATE pedidos SET material_publicado = ?, atualizado_em = ? WHERE id = ?")
    .bind(m.protocolo, agoraIso(), pedido.id).run();
  const atual = await env.DB.prepare("SELECT * FROM pedidos WHERE id = ?").bind(pedido.id).first();
  if (pedido.etapa === ETAPA.PUBLICADO) {
    const aviso = tentarAviso(env, {
      assunto: `Site atualizado pela cliente: ${pedido.id} — ${pedido.negocio}`,
      texto: `${pedido.nome} publicou alterações no site ${pedido.url_publicada || ""} (material ${m.protocolo}).`
    });
    if (typeof waitUntil === "function") waitUntil(aviso); else await aviso;
  }
  return json({ pedido: visaoPublica(atual) });
}
