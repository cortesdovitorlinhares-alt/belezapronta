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
