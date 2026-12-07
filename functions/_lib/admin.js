// Autorização do painel /admin/ (cabeçalho "Authorization: Bearer <ADMIN_TOKEN>").

import { json } from "./http.js";
import { iguaisTempoConstante } from "./seguranca.js";
import { adminConfigurado } from "./config.js";

/** Devolve uma resposta de erro, ou null se o pedido está autorizado. */
export function exigirAdmin(request, env) {
  if (!adminConfigurado(env)) return json({ error: "Painel não configurado (falta ADMIN_TOKEN ou DB)." }, 503);
  const cabecalho = request.headers.get("Authorization") || "";
  const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7) : "";
  if (!iguaisTempoConstante(token, env.ADMIN_TOKEN)) return json({ error: "Senha do painel incorreta." }, 401);
  return null;
}
