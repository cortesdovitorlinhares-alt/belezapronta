// GET /api/material/foto?k=...&exp=...&sig=... — baixa uma foto enviada pela
// cliente. Só funciona com o link assinado que chega no seu e-mail, dentro da
// validade. Para proteger ainda mais, coloque /api/material/foto atrás do
// Cloudflare Access (ver docs/configuracao.md).

import { json, NO_STORE } from "../../_lib/http.js";
import { conferirAssinatura } from "../../_lib/seguranca.js";

const CHAVE = /^material\/BM-[A-Z0-9]{8}\/[1-5]\.(jpg|png|webp)$/;

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const chave = url.searchParams.get("k") || "";
  const ok = CHAVE.test(chave) && env.MATERIAL_BUCKET &&
    await conferirAssinatura(env.LINK_SECRET, chave, url.searchParams.get("exp"), url.searchParams.get("sig"));
  if (!ok) return json({ error: "Link inválido ou expirado." }, 404);

  const objeto = await env.MATERIAL_BUCKET.get(chave);
  if (!objeto) return json({ error: "Foto não encontrada." }, 404);
  const nome = chave.split("/").slice(1).join("-");
  return new Response(objeto.body, {
    headers: {
      ...NO_STORE,
      "Content-Type": (objeto.httpMetadata && objeto.httpMetadata.contentType) || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${nome}"`,
      "X-Robots-Tag": "noindex"
    }
  });
}
