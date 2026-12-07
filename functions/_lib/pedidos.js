/*
 * Pedidos no banco D1 (binding "DB"). Estrutura em migrations/.
 * Valores em centavos para não ter erro de arredondamento.
 */

import { sha256, iguaisTempoConstante } from "./seguranca.js";

export const STATUS = {
  CORTESIA: "cortesia",
  AGUARDANDO: "aguardando_pagamento",
  PAGO: "pago",
  EXPIRADO: "expirado",
  CANCELADO: "cancelado",
  REEMBOLSADO: "reembolsado"
};

export const ETAPA = {
  MATERIAL_PENDENTE: "material_pendente",
  MATERIAL_RECEBIDO: "material_recebido",
  APROVADO: "aprovado",
  PUBLICADO: "publicado"
};

export function agoraIso() {
  return new Date().toISOString();
}

export async function inserirPedido(db, p) {
  await db.prepare(
    `INSERT INTO pedidos (id, token_hash, criado_em, atualizado_em, status, modo_pagamento,
       total_centavos, extensao, dominio_nome, dominio_status, manutencao, nome, negocio, whatsapp, email, instagram)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    p.id, p.token_hash, p.criado_em, p.criado_em, STATUS.AGUARDANDO, p.modo_pagamento,
    p.total_centavos, p.extensao, p.dominio_nome, p.dominio_status, p.manutencao ? 1 : 0,
    p.nome, p.negocio, p.whatsapp, p.email, p.instagram
  ).run();
}

export async function pedidoPorTokenHash(db, hash) {
  return db.prepare("SELECT * FROM pedidos WHERE token_hash = ?").bind(hash).first();
}

export async function mudarModo(db, id, modo) {
  await db.prepare("UPDATE pedidos SET modo_pagamento = ?, atualizado_em = ? WHERE id = ?").bind(modo, agoraIso(), id).run();
}

export async function pedidoPorId(db, id) {
  return db.prepare("SELECT * FROM pedidos WHERE id = ?").bind(id).first();
}

export async function pedidoPorCheckout(db, checkoutId) {
  return db.prepare("SELECT * FROM pedidos WHERE asaas_checkout_id = ?").bind(checkoutId).first();
}

export async function salvarCheckout(db, id, checkoutId, link) {
  await db.prepare("UPDATE pedidos SET asaas_checkout_id = ?, link_pagamento = ?, atualizado_em = ? WHERE id = ?")
    .bind(checkoutId, link, agoraIso(), id).run();
}

export async function salvarLinkFixo(db, id, link) {
  await db.prepare("UPDATE pedidos SET link_pagamento = ?, atualizado_em = ? WHERE id = ?")
    .bind(link, agoraIso(), id).run();
}

/** Confere o token do link de acompanhamento. Devolve o pedido ou null. */
export async function pedidoComToken(db, id, token) {
  if (!/^BP-[A-Z0-9]{8}$/.test(id || "") || !/^[a-f0-9]{48}$/.test(token || "")) return null;
  const pedido = await pedidoPorId(db, id);
  if (!pedido) return null;
  return iguaisTempoConstante(await sha256(token), pedido.token_hash) ? pedido : null;
}

/** Dados que a própria cliente pode ver na tela de acompanhamento. */
export function visaoPublica(p) {
  return {
    id: p.id,
    status: p.status,
    criadoEm: p.criado_em,
    pagoEm: p.pago_em || null,
    total: p.total_centavos / 100,
    extensao: p.extensao,
    dominio: p.dominio_nome,
    dominioStatus: p.dominio_status,
    manutencao: Boolean(p.manutencao),
    modoPagamento: p.modo_pagamento,
    linkPagamento: p.status === STATUS.AGUARDANDO ? p.link_pagamento || null : null,
    primeiroNome: String(p.nome || "").split(" ")[0],
    negocio: p.negocio,
    tipo: p.tipo || "venda",
    modelo: p.modelo || null,
    etapa: p.etapa || ETAPA.MATERIAL_PENDENTE,
    aprovadoEm: p.aprovado_em || null,
    publicadoEm: p.publicado_em || null,
    urlPublicada: p.url_publicada || null
  };
}
