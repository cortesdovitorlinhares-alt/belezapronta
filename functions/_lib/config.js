// O que já está configurado no Cloudflare (só verdadeiro/falso, sem segredos).

import { asaasApiConfigurada, webhookConfigurado } from "./asaas.js";
import { emailConfigurado } from "./email.js";

export function materialConfigurado(env) {
  return Boolean(env.MATERIAL_BUCKET && emailConfigurado(env) && typeof env.LINK_SECRET === "string" && env.LINK_SECRET.length >= 32);
}

export function situacao(env) {
  return {
    pedidos: Boolean(env.DB),
    asaasApi: asaasApiConfigurada(env),
    asaasAmbiente: asaasApiConfigurada(env) ? env.ASAAS_AMBIENTE : null,
    webhook: webhookConfigurado(env),
    email: emailConfigurado(env),
    material: materialConfigurado(env)
  };
}
