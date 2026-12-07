// POST /api/pedidos/BP-XXXXXXXX/aprovar  { t } — a cliente aprova a prévia.
// Depois disso o pedido fica "aguardando publicação" (publicação manual).

import { json, erro, mesmaOrigem, lerJson } from "../../../_lib/http.js";
import { pedidoComToken, visaoPublica, agoraIso, ETAPA, STATUS } from "../../../_lib/pedidos.js";
import { tentarAviso } from "../../../_lib/email.js";
import { ultimoMaterial } from "../../../_lib/material.js";

export async function onRequestPost({ request, env, params, waitUntil }) {
  if (!mesmaOrigem(request)) return erro("Origem inválida.", 403);
  if (!env.DB) return erro("Ainda não está ativo.", 503);
  const corpo = await lerJson(request);
  const pedido = await pedidoComToken(env.DB, String(params.id || ""), corpo && corpo.t);
  if (!pedido) return erro("Pedido não encontrado. Confira o link.", 404);

  if (pedido.etapa === ETAPA.APROVADO || pedido.etapa === ETAPA.PUBLICADO) {
    return json({ pedido: visaoPublica(pedido), jaAprovado: true });
  }
  if (pedido.etapa !== ETAPA.MATERIAL_RECEBIDO) return erro("Envie o material antes de aprovar a prévia.", 409);
  if (pedido.tipo !== "cortesia" && pedido.status !== STATUS.PAGO) {
    return erro("A aprovação fica disponível depois da confirmação do pagamento.", 409);
  }

  const agora = agoraIso();
  const m = await ultimoMaterial(env.DB, pedido.id);
  const r = await env.DB.prepare("UPDATE pedidos SET etapa = ?, aprovado_em = ?, material_publicado = ?, atualizado_em = ? WHERE id = ? AND etapa = ?")
    .bind(ETAPA.APROVADO, agora, m ? m.protocolo : null, agora, pedido.id, ETAPA.MATERIAL_RECEBIDO).run();
  const atual = await env.DB.prepare("SELECT * FROM pedidos WHERE id = ?").bind(pedido.id).first();

  if (r.meta.changes === 1) {
    const aviso = tentarAviso(env, {
      assunto: `Prévia aprovada: ${pedido.id} — ${pedido.negocio} (publicar)`,
      texto: [
        `${pedido.nome} aprovou a prévia do pedido ${pedido.id} (${pedido.tipo === "cortesia" ? "cortesia" : "venda"}).`,
        `Modelo: ${pedido.modelo || "não escolhido"}.`,
        "Próximo passo: tocar em Publicar no painel (/admin/). O endereço é criado automaticamente.",
        "Domínio próprio: só depois de combinar e de a cliente autorizar."
      ].join("\n")
    });
    if (typeof waitUntil === "function") waitUntil(aviso); else await aviso;
  }
  return json({ pedido: visaoPublica(atual) });
}
