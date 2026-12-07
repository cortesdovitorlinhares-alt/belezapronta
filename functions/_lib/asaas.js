/*
 * Integração com a API de Checkout do Asaas.
 * Docs: https://docs.asaas.com/docs/checkout-asaas
 *
 * Configuração no Cloudflare Pages (segredos, nunca no GitHub):
 *   ASAAS_API_KEY         chave de API (Integrações → Chaves de API)
 *   ASAAS_AMBIENTE        "sandbox" ou "producao" (obrigatório)
 *   ASAAS_WEBHOOK_TOKEN   token do webhook, 32 a 255 caracteres, diferente da API key
 *
 * Sem ASAAS_API_KEY + ASAAS_AMBIENTE, o site usa os links fixos do catálogo
 * (o pedido é registrado antes e a conferência do pagamento é manual).
 */

import catalogo from "../../assets/data/catalogo.js";

const BASE = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  producao: "https://api.asaas.com/v3"
};

const LINK = {
  sandbox: "https://sandbox.asaas.com/checkoutSession/show?id=",
  producao: "https://asaas.com/checkoutSession/show?id="
};

export function asaasApiConfigurada(env) {
  return Boolean(env.ASAAS_API_KEY && BASE[env.ASAAS_AMBIENTE]);
}

export function webhookConfigurado(env) {
  return typeof env.ASAAS_WEBHOOK_TOKEN === "string" && env.ASAAS_WEBHOOK_TOKEN.length >= 32;
}

/** Itens do checkout; a soma é sempre igual ao total do pedido. */
export function itensDoPedido(pedido) {
  const itens = [{
    name: catalogo.plano.nome,
    description: "Criação da página profissional BelezaPronta",
    quantity: 1,
    value: catalogo.plano.preco
  }];
  if (pedido.extensao && pedido.dominio_status === "disponivel") {
    const d = catalogo.dominio[pedido.extensao];
    itens.push({
      name: d.nome,
      description: "Registro no nome da cliente por 1 ano: " + pedido.dominio_nome,
      quantity: 1,
      value: d.preco
    });
  }
  return itens;
}

/**
 * Cria o checkout ligado ao pedido (externalReference = número do pedido).
 * Devolve { id, link }.
 */
export async function criarCheckout(env, pedido, urls) {
  const corpo = {
    billingTypes: catalogo.formasPagamento,
    chargeTypes: ["DETACHED"],
    minutesToExpire: 1440,
    externalReference: pedido.id,
    callback: { successUrl: urls.sucesso, cancelUrl: urls.cancelado, expiredUrl: urls.expirado },
    items: itensDoPedido(pedido)
  };
  const r = await fetch(BASE[env.ASAAS_AMBIENTE] + "/checkouts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "BelezaPronta",
      access_token: env.ASAAS_API_KEY
    },
    body: JSON.stringify(corpo)
  });
  let dados = null;
  try { dados = await r.json(); } catch { /* resposta sem JSON */ }
  if (!r.ok || !dados || typeof dados.id !== "string") {
    const motivo = dados && dados.errors ? JSON.stringify(dados.errors).slice(0, 300) : "HTTP " + r.status;
    throw new Error("Asaas recusou o checkout: " + motivo);
  }
  const link = typeof dados.link === "string" && /^https:\/\//.test(dados.link)
    ? dados.link
    : LINK[env.ASAAS_AMBIENTE] + encodeURIComponent(dados.id);
  return { id: dados.id, link };
}
