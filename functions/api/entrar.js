// POST /api/entrar { email } — "Entrar" sem senha: manda para o e-mail da
// cliente um link novo de acesso a cada pedido dela. Responde sempre igual
// (não revela se o e-mail existe) e limita a 3 pedidos de link por hora.

import { json, erro, mesmaOrigem, lerJson, texto, EMAIL } from "../_lib/http.js";
import { sha256, hex } from "../_lib/seguranca.js";
import { agoraIso } from "../_lib/pedidos.js";
import { emailClienteAtivo, tentarEmailCliente } from "../_lib/email.js";

const RESPOSTA = { ok: true, mensagem: "Se este e-mail estiver cadastrado, o link de acesso chega em instantes. Confira também o spam." };

export async function onRequestPost({ request, env, waitUntil }) {
  if (!mesmaOrigem(request)) return erro("Origem inválida.", 403);
  if (!env.DB || !emailClienteAtivo(env)) return erro("O acesso por e-mail ainda não está ativo. Fale com a BelezaPronta pelo WhatsApp.", 503);
  const corpo = await lerJson(request);
  const email = texto(corpo && corpo.email, 150).toLowerCase();
  if (!EMAIL.test(email)) return json({ error: "Confira o e-mail.", campos: { email: "Confira o e-mail." } }, 400);

  const emailHash = await sha256("entrar:" + email);
  const umaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const recentes = await env.DB.prepare("SELECT COUNT(*) AS n FROM entradas WHERE email_hash = ? AND criado_em > ?").bind(emailHash, umaHora).first();
  if (recentes && recentes.n >= 3) return json(RESPOSTA);
  await env.DB.prepare("INSERT INTO entradas (email_hash, criado_em) VALUES (?, ?)").bind(emailHash, agoraIso()).run();

  const { results } = await env.DB.prepare(
    `SELECT DISTINCT p.id, p.nome, p.negocio FROM pedidos p
     WHERE p.status NOT IN ('cancelado', 'reembolsado') AND (lower(p.email) = ?
        OR p.id IN (SELECT pedido_id FROM materiais WHERE lower(email) = ?))
     ORDER BY p.criado_em DESC LIMIT 3`
  ).bind(email, email).all();
  if (!results.length) return json(RESPOSTA);

  const origem = new URL(request.url).origin;
  const agora = agoraIso();
  const linhas = [];
  for (const p of results) {
    const token = hex(crypto.getRandomValues(new Uint8Array(24)));
    await env.DB.prepare("INSERT INTO acessos (token_hash, pedido_id, criado_em) VALUES (?, ?, ?)").bind(await sha256(token), p.id, agora).run();
    linhas.push(`${p.negocio || p.id}: ${origem}/pedido/?id=${p.id}&t=${token}`);
  }
  const primeiro = String(results[0].nome || "").trim().split(/\s+/)[0] || "";
  const envio = tentarEmailCliente(env, {
    para: email,
    assunto: "Seu acesso à BelezaPronta",
    texto: [
      `Oi${primeiro ? ", " + primeiro : ""}!`,
      "",
      "Toque no link para entrar no seu pedido, editar o seu site e ver a prévia:",
      "",
      ...linhas,
      "",
      "O link fica salvo no celular depois que você abre. Se não foi você que pediu, pode ignorar este e-mail.",
      "",
      "BelezaPronta"
    ].join("\n")
  });
  if (typeof waitUntil === "function") waitUntil(envio); else await envio;
  return json(RESPOSTA);
}
