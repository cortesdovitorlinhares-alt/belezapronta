// O que já está configurado no Cloudflare (só verdadeiro/falso, sem segredos).

import { asaasApiConfigurada, webhookConfigurado } from "./asaas.js";
import { emailConfigurado } from "./email.js";

/** Envio de material: banco (fotos ficam no D1), e-mail e segredo dos links. */
export function materialConfigurado(env) {
  return Boolean(env.DB && emailConfigurado(env) && typeof env.LINK_SECRET === "string" && env.LINK_SECRET.length >= 32);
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
