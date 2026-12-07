// GET /api/dominio?nome=studioana&ext=.com.br — confere se o nome parece livre.
// A consulta não reserva o nome; o pedido confere de novo antes de cobrar.

import { json, erro } from "../_lib/http.js";
import { normalizarNome, validarNome, consultarDisponibilidade, EXTENSOES } from "../_lib/dominio.js";

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const ext = url.searchParams.get("ext");
  if (!EXTENSOES.includes(ext)) return erro("Escolha a terminação do domínio.");
  const nome = normalizarNome(url.searchParams.get("nome"));
  const msg = validarNome(nome);
  if (msg) return json({ error: msg, nome }, 400);
  const consulta = await consultarDisponibilidade(nome, ext);
  return json({ nome, extensao: ext, ...consulta }, 200, { "Cache-Control": "private, max-age=60" });
}
