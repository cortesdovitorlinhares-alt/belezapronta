// GET /api/sites/<slug>/foto?n=1 — foto pública do site publicado.

import { json } from "../../../_lib/http.js";
import { siteDoSlug } from "../../../_lib/site.js";
import { lerFoto } from "../../../_lib/material.js";

export async function onRequestGet({ request, env, params }) {
  if (!env.DB) return json({ error: "Indisponível." }, 503);
  const site = await siteDoSlug(env.DB, String(params.slug || ""));
  const n = Number(new URL(request.url).searchParams.get("n"));
  const chave = site && Number.isInteger(n) && n >= 1 ? site.material.fotos[n - 1] : null;
  const foto = chave ? await lerFoto(env.DB, chave) : null;
  if (!foto) return json({ error: "Foto não encontrada." }, 404);
  return new Response(foto.bytes, {
    headers: { "Content-Type": foto.tipo, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" }
  });
}
