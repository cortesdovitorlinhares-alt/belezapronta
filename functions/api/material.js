const limit = 4 * 1024 * 1024;
const maxContent = 5 * limit + 32 * 1024;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const keyPattern = /^[a-f0-9]{64}\/[1-5]\.(jpg|png|webp)$/;
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };

function json(body, status = 200) {
  return Response.json(body, { status, headers });
}

function ready(env) {
  return Boolean(env.MATERIAL_BUCKET && env.RESEND_API_KEY && env.MATERIAL_FROM && env.MATERIAL_TO && env.MATERIAL_ORIGIN);
}

export async function onRequestGet({ request, env }) {
  const key = new URL(request.url).searchParams.get("foto");
  if (key === null) return ready(env) && new URL(request.url).origin === env.MATERIAL_ORIGIN ? json({ ready: true }) : json({ ready: false }, 503);
  if (!keyPattern.test(key) || !env.MATERIAL_BUCKET) return json({ error: "Foto não encontrada." }, 404);
  const object = await env.MATERIAL_BUCKET.get(key);
  if (!object || Date.now() - object.uploaded.getTime() > 14 * 86400000) return json({ error: "Foto não encontrada ou link expirado." }, 404);
  return new Response(object.body, {
    headers: { ...headers, "Content-Type": object.httpMetadata.contentType, "Content-Disposition": `attachment; filename="foto-${key.split("/")[1]}"` }
  });
}

function value(form, name, max) {
  const field = form.get(name);
  return typeof field === "string" && field.trim().length <= max ? field.trim() : "";
}

async function format(file) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return ["jpg", "image/jpeg"];
  if (bytes[0] === 137 && text.slice(1, 8) === "PNG\r\n\x1a\n") return ["png", "image/png"];
  if (text.startsWith("RIFF") && text.slice(8) === "WEBP") return ["webp", "image/webp"];
  return null;
}

export async function onRequestPost({ request, env }) {
  if (!ready(env)) return json({ error: "O envio pelo site está indisponível." }, 503);
  const url = new URL(request.url);
  if (url.origin !== env.MATERIAL_ORIGIN || request.headers.get("Origin") !== url.origin) return json({ error: "Origem inválida." }, 403);
  const size = Number(request.headers.get("Content-Length"));
  if (!Number.isFinite(size) || size <= 0 || size > maxContent) return json({ error: "Envie até cinco fotos de até 4 MB cada." }, 413);
  let form;
  try { form = await request.formData(); }
  catch { return json({ error: "Não foi possível ler o formulário." }, 400); }

  const business = value(form, "negocio", 100);
  const contact = value(form, "contato", 150);
  const details = value(form, "detalhes", 3000);
  const order = value(form, "pedido", 40);
  const files = form.getAll("fotos").filter(file => typeof file === "string" || file.name || file.size);
  if (!business || !emailPattern.test(contact) || !details || form.get("autorizacao") !== "sim") {
    return json({ error: "Confira os dados e marque a autorização de envio." }, 400);
  }
  if (files.length > 5 || files.some(file => typeof file === "string" || !file.size || file.size > limit)) {
    return json({ error: "Envie até cinco fotos de até 4 MB cada." }, 400);
  }
  const formats = await Promise.all(files.map(format));
  if (formats.includes(null)) return json({ error: "Use fotos JPG, PNG ou WebP." }, 400);

  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
  const protocol = "BP-" + token.slice(0, 12).toUpperCase();
  const saved = [];
  try {
    for (const [index, file] of files.entries()) {
      const [extension, contentType] = formats[index];
      const key = `${token}/${index + 1}.${extension}`;
      await env.MATERIAL_BUCKET.put(key, file.stream(), { httpMetadata: { contentType } });
      saved.push(key);
    }
    const links = saved.map(key => `${url.origin}/api/material?foto=${encodeURIComponent(key)}`);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.MATERIAL_FROM, to: [env.MATERIAL_TO], reply_to: contact,
        subject: `Material recebido — ${protocol}`,
        text: [`Negócio: ${business}`, `Contato: ${contact}`, `Pedido: ${order || "não informado"}`, details,
          links.length ? "Fotos — links privados por até 14 dias:\n" + links.join("\n") : "Sem fotos."].join("\n\n")
      })
    });
    if (!response.ok) throw new Error("Email delivery rejected");
  } catch {
    if (saved.length) await env.MATERIAL_BUCKET.delete(saved).catch(() => {});
    return json({ error: "Não foi possível enviar o material. Seus dados continuam no formulário. Tente novamente." }, 502);
  }
  const number = env.MATERIAL_WHATSAPP;
  const message = encodeURIComponent(`Olá! Enviei o material do meu site pelo BelezaPronta. Protocolo: ${protocol}.`);
  return json({ protocol, whatsapp: /^\d{10,15}$/.test(number || "") ? `https://wa.me/${number}?text=${message}` : null }, 201);
}
