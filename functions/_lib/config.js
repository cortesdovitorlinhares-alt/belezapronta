// O que já está configurado no Cloudflare (só verdadeiro/falso, sem segredos).

import { asaasApiConfigurada, webhookConfigurado } from "./asaas.js";
import { emailConfigurado } from "./email.js";
import { assinar } from "./seguranca.js";

/** Há segredo para assinar links? LINK_SECRET próprio ou derivado do ADMIN_TOKEN. */
export function temSegredoLinks(env) {
  return (typeof env.LINK_SECRET === "string" && env.LINK_SECRET.length >= 32) ||
    (typeof env.ADMIN_TOKEN === "string" && env.ADMIN_TOKEN.length >= 20);
}

/**
 * Segredo dos links das fotos. Se LINK_SECRET não estiver configurado, é
 * derivado do ADMIN_TOKEN (HMAC com um rótulo fixo), para ter um campo a
 * menos no painel. Trocar o ADMIN_TOKEN invalida os links já enviados.
 */
export async function segredoLinks(env) {
  if (typeof env.LINK_SECRET === "string" && env.LINK_SECRET.length >= 32) return env.LINK_SECRET;
  if (typeof env.ADMIN_TOKEN === "string" && env.ADMIN_TOKEN.length >= 20) return assinar(env.ADMIN_TOKEN, "belezapronta:links-de-fotos:v1");
  return "";
}

/** Envio de material: banco (fotos ficam no D1), e-mail e segredo dos links. */
export function materialConfigurado(env) {
  return Boolean(env.DB && emailConfigurado(env) && temSegredoLinks(env));
}

/** Painel /admin/: senha própria, guardada como segredo no Cloudflare. */
export function adminConfigurado(env) {
  return Boolean(env.DB && typeof env.ADMIN_TOKEN === "string" && env.ADMIN_TOKEN.length >= 20);
}

export function situacao(env) {
  return {
    pedidos: Boolean(env.DB),
    asaasApi: asaasApiConfigurada(env),
    asaasAmbiente: asaasApiConfigurada(env) ? env.ASAAS_AMBIENTE : null,
    webhook: webhookConfigurado(env),
    email: emailConfigurado(env),
    material: materialConfigurado(env),
    admin: adminConfigurado(env)
  };
}
