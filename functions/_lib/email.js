/*
 * Avisos por e-mail via Resend (https://resend.com), só para o dono do site.
 * Configuração no Cloudflare Pages (Settings → Variables and Secrets):
 *   RESEND_API_KEY  (segredo)
 *   AVISO_EMAIL_DE  remetente validado no Resend; sem domínio próprio, use
 *                   "BelezaPronta <onboarding@resend.dev>" (só entrega para o
 *                   e-mail da própria conta do Resend)
 *   AVISO_EMAIL_PARA  seu Gmail comercial
 * Nunca coloque esses valores no GitHub.
 */

export function emailConfigurado(env) {
  return Boolean(env.RESEND_API_KEY && env.AVISO_EMAIL_DE && env.AVISO_EMAIL_PARA);
}

/** Envia o aviso. Lança erro se o Resend recusar. */
export async function enviarAviso(env, { assunto, texto, responderPara }) {
  if (!emailConfigurado(env)) throw new Error("E-mail não configurado");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.AVISO_EMAIL_DE,
      to: [env.AVISO_EMAIL_PARA],
      ...(responderPara ? { reply_to: responderPara } : {}),
      subject: assunto,
      text: texto
    })
  });
  if (!r.ok) throw new Error("Resend recusou o e-mail: HTTP " + r.status);
}

/** Versão que nunca lança (para avisos que não podem travar o fluxo). */
export async function tentarAviso(env, dados) {
  try {
    await enviarAviso(env, dados);
    return true;
  } catch (e) {
    console.error("Aviso por e-mail falhou:", e && e.message);
    return false;
  }
}

/**
 * E-mail para a CLIENTE (link do pedido etc.). Só funciona com remetente de
 * domínio próprio verificado no Resend — com onboarding@resend.dev o Resend
 * só entrega para o dono da conta, então aqui nem tentamos.
 */
export function emailClienteAtivo(env) {
  return Boolean(env.RESEND_API_KEY && env.AVISO_EMAIL_DE && !/@resend\.dev>?\s*$/i.test(env.AVISO_EMAIL_DE));
}

export async function tentarEmailCliente(env, { para, assunto, texto, responderPara }) {
  if (!emailClienteAtivo(env) || !para) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.AVISO_EMAIL_DE,
        to: [para],
        reply_to: responderPara || env.AVISO_EMAIL_PARA || undefined,
        subject: assunto,
        text: texto
      })
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return true;
  } catch (e) {
    console.error("E-mail para a cliente falhou:", e && e.message);
    return false;
  }
}

export function textoLinkCliente(nome, id, url) {
  const primeiro = String(nome || "").trim().split(/\s+/)[0] || "";
  return [
    `Oi${primeiro ? ", " + primeiro : ""}!`,
    "",
    `Seu pedido ${id} na BelezaPronta está registrado.`,
    "Por este link você acompanha tudo, envia fotos e informações, vê a prévia do seu site e, depois, edita quando quiser:",
    "",
    url,
    "",
    "Guarde este e-mail: o link é só seu. Qualquer dúvida, é só responder.",
    "",
    "BelezaPronta"
  ].join("\n");
}
