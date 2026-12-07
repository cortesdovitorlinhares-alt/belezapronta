/*
 * /api/material — a cliente envia dados e fotos do site.
 * Base: branch contato-material (Vitor). Mudanças: ligado ao pedido, fotos
 * com link ASSINADO e com validade (não basta adivinhar o endereço), registro
 * no D1 e origem conferida pelo próprio endereço (funciona nas prévias).
 *
 * Configuração no Cloudflare Pages:
 *   MATERIAL_BUCKET  binding R2 de um bucket PRIVADO (sem URL pública)
 *   LINK_SECRET      segredo aleatório (32+ caracteres) para assinar os links
 *   RESEND_API_KEY, AVISO_EMAIL_DE, AVISO_EMAIL_PARA  (ver _lib/email.js)
 *   DB               opcional, mas necessário para ligar ao pedido
 */

import { json, erro, mesmaOrigem, EMAIL } from "../_lib/http.js";
import { protocolo, linkAssinado } from "../_lib/seguranca.js";
import { materialConfigurado } from "../_lib/config.js";
import { enviarAviso } from "../_lib/email.js";
import { pedidoComToken, agoraIso } from "../_lib/pedidos.js";

const LIMITE_FOTO = 4 * 1024 * 1024;
const MAX_FOTOS = 5;
const LIMITE_TOTAL = MAX_FOTOS * LIMITE_FOTO + 64 * 1024;
const VALIDADE_LINK = 14 * 24 * 60 * 60 * 1000;

function valor(form, nome, max) {
  const campo = form.get(nome);
  return typeof campo === "string" && campo.trim().length <= max ? campo.trim() : "";
}

/** Confere o formato pelos primeiros bytes (não confia na extensão). */
async function formato(arquivo) {
  const b = new Uint8Array(await arquivo.slice(0, 12).arrayBuffer());
  const t = String.fromCharCode(...b);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["jpg", "image/jpeg"];
  if (b[0] === 0x89 && t.slice(1, 8) === "PNG\r\n\x1a\n") return ["png", "image/png"];
  if (t.startsWith("RIFF") && t.slice(8, 12) === "WEBP") return ["webp", "image/webp"];
  return null;
}

export async function onRequestGet({ env }) {
  // 200 nos dois casos: o navegador só precisa saber se mostra o formulário.
  return json({ ready: materialConfigurado(env) });
}

export async function onRequestPost({ request, env }) {
  if (!materialConfigurado(env)) return erro("O envio pelo site está indisponível.", 503);
  if (!mesmaOrigem(request)) return erro("Origem inválida.", 403);
  const tamanho = Number(request.headers.get("Content-Length"));
  if (!Number.isFinite(tamanho) || tamanho <= 0 || tamanho > LIMITE_TOTAL) {
    return erro("Envie até cinco fotos de até 4 MB cada.", 413);
  }

  let form;
  try { form = await request.formData(); } catch { return erro("Não foi possível ler o formulário."); }

  const negocio = valor(form, "negocio", 100);
  const email = valor(form, "contato", 150);
  const detalhes = valor(form, "detalhes", 3000);
  const pedidoId = valor(form, "pedido", 20).toUpperCase();
  const token = valor(form, "t", 64);
  const fotos = form.getAll("fotos").filter((f) => typeof f !== "string" && f && f.size > 0);

  if (!negocio || !EMAIL.test(email) || !detalhes || form.get("autorizacao") !== "sim") {
    return erro("Confira os dados e marque a autorização de envio.");
  }
  if (fotos.length > MAX_FOTOS || fotos.some((f) => f.size > LIMITE_FOTO)) {
    return erro("Envie até cinco fotos de até 4 MB cada.");
  }
  const formatos = await Promise.all(fotos.map(formato));
  if (formatos.includes(null)) return erro("Use fotos JPG, PNG ou WebP.");

  // Ligação com o pedido: se veio número de pedido, o link precisa ser válido.
  let pedido = null;
  if (pedidoId) {
    if (!env.DB) return erro("Não foi possível conferir o pedido agora. Tente de novo mais tarde.", 503);
    pedido = await pedidoComToken(env.DB, pedidoId, token);
    if (!pedido) return erro("Link do pedido inválido. Use o botão da página do seu pedido.", 403);
  }

  const proto = protocolo("BM");
  const origem = new URL(request.url).origin;
  const salvas = [];
  try {
    for (const [i, foto] of fotos.entries()) {
      const [ext, tipo] = formatos[i];
      const chave = `material/${proto}/${i + 1}.${ext}`;
      await env.MATERIAL_BUCKET.put(chave, foto.stream(), { httpMetadata: { contentType: tipo } });
      salvas.push(chave);
    }
    if (env.DB) {
      await env.DB.prepare(
        "INSERT INTO materiais (protocolo, pedido_id, criado_em, negocio, email, detalhes, fotos) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).bind(proto, pedido ? pedido.id : null, agoraIso(), negocio, email, detalhes, JSON.stringify(salvas)).run();
    }
    const links = await Promise.all(salvas.map((k) =>
      linkAssinado(origem, "/api/material/foto", k, env.LINK_SECRET, VALIDADE_LINK)));
    await enviarAviso(env, {
      assunto: `Material recebido ${proto}${pedido ? " — pedido " + pedido.id : ""} — ${negocio}`,
      responderPara: email,
      texto: [
        `Protocolo: ${proto}`,
        `Pedido: ${pedido ? `${pedido.id} (${pedido.status})` : "não informado"}`,
        `Negócio: ${negocio}`,
        `E-mail da cliente: ${email}`,
        "",
        detalhes,
        "",
        links.length
          ? "Fotos (links privados e assinados, valem 14 dias — baixe e guarde):\n" + links.join("\n")
          : "Sem fotos."
      ].join("\n")
    });
  } catch (e) {
    console.error("Falha no envio de material:", e && e.message);
    if (salvas.length) await env.MATERIAL_BUCKET.delete(salvas).catch(() => {});
    if (env.DB) await env.DB.prepare("DELETE FROM materiais WHERE protocolo = ?").bind(proto).run().catch(() => {});
    return erro("Não foi possível enviar o material. Seus dados continuam no formulário. Tente novamente.", 502);
  }

  return json({ protocolo: proto, pedido: pedido ? pedido.id : null }, 201);
}
