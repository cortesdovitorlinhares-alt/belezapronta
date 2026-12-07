// GET /api/sites/<slug> — dados públicos do site publicado (versão que a
// cliente aprovou/publicou). Fotos em /api/sites/<slug>/foto?n=1.

import { json } from "../../../_lib/http.js";
import { siteDoSlug } from "../../../_lib/site.js";

export async function onRequestGet({ request, env, params }) {
  if (!env.DB) return json({ error: "Indisponível." }, 503);
  const site = await siteDoSlug(env.DB, String(params.slug || ""));
  if (!site) return json({ error: "Página não encontrada." }, 404);
  const origem = new URL(request.url).origin;
  const { observacoes, ...publico } = site.material.dados;
  return new Response(JSON.stringify({
    pedido: { modelo: site.pedido.modelo, negocio: site.pedido.negocio, etapa: site.pedido.etapa, tipo: site.pedido.tipo },
    material: { ...publico },
    fotos: site.material.fotos.map((_, i) => `${origem}/api/sites/${site.pedido.slug}/foto?n=${i + 1}&v=${site.material.protocolo}`)
  }), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60" } });
}
