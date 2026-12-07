/*
 * POST /api/asaas/webhook — confirmações de pagamento enviadas pelo Asaas.
 *
 * Segurança:
 *  - o cabeçalho "asaas-access-token" precisa ser igual a ASAAS_WEBHOOK_TOKEN
 *    (comparação em tempo constante). Sem o token configurado, recusa tudo.
 *  - o pedido só vira "pago" se o checkout/cobrança bater com o que foi
 *    gravado (id do checkout e valor, quando o Asaas manda).
 * Reenvios: o Asaas entrega "pelo menos uma vez". Cada evento é gravado com
 * o "id" dele numa tabela com chave única, na mesma transação que atualiza o
 * pedido. Evento repetido não muda nada e não gera e-mail de novo.
 *
 * Eventos usados (configure no painel do Asaas):
 *   CHECKOUT_PAID, CHECKOUT_EXPIRED, CHECKOUT_CANCELED,
 *   PAYMENT_CONFIRMED, PAYMENT_RECEIVED, PAYMENT_REFUNDED
 */

import { json } from "../../_lib/http.js";
import { iguaisTempoConstante } from "../../_lib/seguranca.js";
import { webhookConfigurado } from "../../_lib/asaas.js";
import { STATUS, agoraIso, pedidoPorId, pedidoPorCheckout } from "../../_lib/pedidos.js";
import { tentarAviso } from "../../_lib/email.js";

const PAGO = new Set(["CHECKOUT_PAID", "PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"]);
const ENCERRADO = { CHECKOUT_EXPIRED: STATUS.EXPIRADO, CHECKOUT_CANCELED: STATUS.CANCELADO };

function reais(centavos) {
  return "R$ " + (centavos / 100).toFixed(2).replace(".", ",");
}

/** Descobre o pedido e confere se os dados do evento batem com ele. */
async function localizar(db, evento) {
  const checkout = evento.checkout && typeof evento.checkout === "object" ? evento.checkout : null;
  const pagamento = evento.payment && typeof evento.payment === "object" ? evento.payment : null;
  const ref = (checkout && checkout.externalReference) || (pagamento && pagamento.externalReference) || null;

  let pedido = null;
  if (typeof ref === "string" && /^BP-[A-Z0-9]{8}$/.test(ref)) pedido = await pedidoPorId(db, ref);
  if (!pedido && checkout && typeof checkout.id === "string") pedido = await pedidoPorCheckout(db, checkout.id);
  if (!pedido) return { pedido: null, motivo: "sem_pedido", pagamento };

  // Se o evento traz o id do checkout, ele precisa ser o mesmo que criamos.
  if (checkout && typeof checkout.id === "string" && pedido.asaas_checkout_id && checkout.id !== pedido.asaas_checkout_id) {
    return { pedido, motivo: "checkout_divergente", pagamento };
  }
  // Se traz o valor, ele precisa bater com o total do pedido.
  const valor = pagamento && Number(pagamento.value);
  if (pagamento && Number.isFinite(valor) && Math.round(valor * 100) !== pedido.total_centavos) {
    return { pedido, motivo: "valor_divergente", pagamento };
  }
  return { pedido, motivo: null, pagamento };
}

export async function onRequestPost({ request, env, waitUntil }) {
  // Falha fechada: sem token configurado, não aceita nada.
  if (!webhookConfigurado(env)) return json({ error: "Webhook não configurado." }, 503);
  if (!iguaisTempoConstante(request.headers.get("asaas-access-token") || "", env.ASAAS_WEBHOOK_TOKEN)) {
    return json({ error: "Token inválido." }, 401);
  }
  if (!env.DB) return json({ error: "Banco não configurado." }, 503);

  let evento;
  try {
    const corpo = await request.text();
    if (corpo.length > 256 * 1024) return json({ error: "Evento grande demais." }, 413);
    evento = JSON.parse(corpo);
  } catch {
    return json({ error: "JSON inválido." }, 400);
  }
  const eventoId = evento && typeof evento.id === "string" ? evento.id.slice(0, 200) : "";
  const tipo = evento && typeof evento.event === "string" ? evento.event.slice(0, 80) : "";
  if (!eventoId || !tipo) return json({ error: "Evento sem id ou tipo." }, 400);

  const agora = agoraIso();
  const { pedido, motivo, pagamento } = await localizar(env.DB, evento);
  const pagamentoId = pagamento && typeof pagamento.id === "string" ? pagamento.id.slice(0, 80) : null;

  let resultado = "ignorado";
  let atualizacao = null;
  if (pedido && !motivo) {
    if (PAGO.has(tipo)) {
      resultado = "pago";
      atualizacao = env.DB.prepare(
        `UPDATE pedidos SET status = ?, pago_em = ?, asaas_pagamento_id = COALESCE(?, asaas_pagamento_id), atualizado_em = ?
         WHERE id = ? AND status IN (?, ?, ?)`
      ).bind(STATUS.PAGO, agora, pagamentoId, agora, pedido.id, STATUS.AGUARDANDO, STATUS.EXPIRADO, STATUS.CANCELADO);
    } else if (ENCERRADO[tipo]) {
      resultado = ENCERRADO[tipo];
      atualizacao = env.DB.prepare("UPDATE pedidos SET status = ?, atualizado_em = ? WHERE id = ? AND status = ?")
        .bind(ENCERRADO[tipo], agora, pedido.id, STATUS.AGUARDANDO);
    } else if (tipo === "PAYMENT_REFUNDED") {
      resultado = STATUS.REEMBOLSADO;
      atualizacao = env.DB.prepare("UPDATE pedidos SET status = ?, atualizado_em = ? WHERE id = ? AND status = ?")
        .bind(STATUS.REEMBOLSADO, agora, pedido.id, STATUS.PAGO);
    }
  } else if (motivo) {
    resultado = motivo;
  }

  // Grava o evento e atualiza o pedido na MESMA transação.
  const gravarEvento = env.DB.prepare(
    "INSERT INTO webhook_eventos (id, tipo, recebido_em, pedido_id, resultado) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING"
  ).bind(eventoId, tipo, agora, pedido ? pedido.id : null, resultado);
  const resultados = await env.DB.batch(atualizacao ? [gravarEvento, atualizacao] : [gravarEvento]);

  const novo = resultados[0].meta.changes === 1;
  if (!novo) return json({ ok: true, duplicado: true });

  const mudou = atualizacao ? resultados[1].meta.changes === 1 : false;

  // E-mails só para evento novo que mudou algo (ou precisa de atenção).
  let aviso = null;
  if (mudou && resultado === STATUS.PAGO) {
    aviso = {
      assunto: `Pagamento confirmado: ${pedido.id} — ${pedido.nome}`,
      texto: [
        `O Asaas confirmou o pagamento do pedido ${pedido.id} (${reais(pedido.total_centavos)}).`,
        `Cliente: ${pedido.nome} — ${pedido.negocio} — WhatsApp ${pedido.whatsapp}`,
        pedido.extensao ? `Domínio pedido: ${pedido.dominio_nome} (${pedido.extensao}) — ${pedido.dominio_status}` : "Sem domínio.",
        "Próximo passo: confira o material e registre o domínio no nome da cliente."
      ].join("\n")
    };
  } else if (motivo && PAGO.has(tipo)) {
    aviso = {
      assunto: `Atenção: pagamento do Asaas para conferir (${motivo})`,
      texto: [
        `Evento ${tipo} (${eventoId}) não foi ligado automaticamente a um pedido: ${motivo}.`,
        pedido ? `Pedido mais próximo: ${pedido.id} (${reais(pedido.total_centavos)}).` : "Nenhum pedido com esta referência.",
        pagamento ? `Cobrança ${pagamento.id || "?"}: valor ${pagamento.value ?? "?"}.` : "",
        "Confira no painel do Asaas e nos e-mails de pedido (link fixo = conferência manual)."
      ].join("\n")
    };
  }
  if (aviso) {
    const envio = tentarAviso(env, aviso);
    if (typeof waitUntil === "function") waitUntil(envio); else await envio;
  }

  return json({ ok: true, resultado });
}
