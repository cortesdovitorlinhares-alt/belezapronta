// GET /api/material/foto?k=BM-XXXXXXXX/1&exp=...&sig=... — abre uma foto
// enviada pela cliente. Só com link ASSINADO e dentro da validade (o e-mail
// traz links de 14 dias; a prévia usa links de 1 hora).

import { json, NO_STORE } from "../../_lib/http.js";
import { conferirAssinatura } from "../../_lib/seguranca.js";
import { lerFoto } from "../../_lib/material.js";
import { segredoLinks } from "../../_lib/config.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const chave = url.searchParams.get("k") || "";
  const ok = env.DB && /^BM-[A-Z0-9]{8}\/[1-9]$/.test(chave) &&
    await conferirAssinatura(await segredoLinks(env), chave, url.searchParams.get("exp"), url.searchParams.get("sig"));
  if (!ok) return json({ error: "Link inválido ou expirado." }, 404);

  const foto = await lerFoto(env.DB, chave);
  if (!foto) return json({ error: "Foto não encontrada." }, 404);
  const baixar = url.searchParams.get("baixar") === "1";
  return new Response(foto.bytes, {
    headers: {
      ...NO_STORE,
      "Content-Type": foto.tipo,
      "Content-Disposition": `${baixar ? "attachment" : "inline"}; filename="${chave.replace("/", "-")}"`,
      "X-Robots-Tag": "noindex"
    }
  });
}
