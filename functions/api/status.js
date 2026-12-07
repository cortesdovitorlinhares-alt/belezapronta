// GET /api/status — o que já está configurado no Cloudflare (sem segredos).
// O site usa isto para escolher entre o fluxo completo e o fluxo simples.

import { json } from "../_lib/http.js";
import { situacao } from "../_lib/config.js";

export async function onRequestGet({ env }) {
  return json(situacao(env));
}
