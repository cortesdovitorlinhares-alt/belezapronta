// Dados da prévia automática: modelo escolhido + último material enviado.
// As fotos vão como links assinados que valem 1 hora.

import { linkAssinado } from "./seguranca.js";
import { visaoPublica } from "./pedidos.js";
import { ultimoMaterial } from "./material.js";
import { segredoLinks } from "./config.js";

export async function montarPrevia(env, pedido, origem) {
  const m = await ultimoMaterial(env.DB, pedido.id);
  if (!m) return null;
  const segredo = await segredoLinks(env);
  const fotos = await Promise.all(m.fotos.map((k) =>
    linkAssinado(origem, "/api/material/foto", k, segredo, 60 * 60 * 1000)));
  const { observacoes, ...publico } = m.dados;
  return {
    pedido: visaoPublica(pedido),
    material: { protocolo: m.protocolo, enviadoEm: m.criado_em, ...publico },
    fotos
  };
}
