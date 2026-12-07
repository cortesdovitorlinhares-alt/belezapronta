// Respostas JSON e checagens comuns das funções do Cloudflare Pages.

export const NO_STORE = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff"
};

export function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...NO_STORE, ...extraHeaders }
  });
}

export function erro(mensagem, status = 400) {
  return json({ error: mensagem }, status);
}

/**
 * Pedidos do navegador precisam vir do próprio site (cabeçalho Origin igual
 * ao endereço da função). Isso vale para produção e para as prévias.
 */
export function mesmaOrigem(request) {
  const origem = request.headers.get("Origin");
  return Boolean(origem) && origem === new URL(request.url).origin;
}

/** Lê JSON com limite de tamanho. Devolve null se for inválido. */
export async function lerJson(request, limite = 16 * 1024) {
  const tamanho = Number(request.headers.get("Content-Length") || "0");
  if (tamanho > limite) return null;
  try {
    const texto = await request.text();
    if (texto.length > limite) return null;
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

/** Texto limpo e com tamanho máximo; vazio se não for texto. */
export function texto(valor, max) {
  if (typeof valor !== "string") return "";
  const limpo = valor.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  return limpo.length <= max ? limpo : "";
}

export const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

/** WhatsApp brasileiro: DDD + número (10 ou 11 dígitos), com ou sem 55. */
export function normalizarWhatsapp(valor) {
  let d = String(valor || "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  return /^[1-9]{2}9?\d{8}$/.test(d) ? d : "";
}

/** Link wa.me que abre a conversa com a cliente já com a mensagem pronta. */
export function linkWhatsapp(numero, mensagem) {
  const d = normalizarWhatsapp(numero);
  return d ? `https://wa.me/55${d}?text=${encodeURIComponent(mensagem)}` : "";
}

/** Mensagem padrão com o link do pedido para mandar à cliente. */
export function mensagemLinkPedido(nome, id, url) {
  const primeiro = String(nome || "").trim().split(/\s+/)[0] || "";
  return `Oi${primeiro ? ", " + primeiro : ""}! Aqui é da BelezaPronta 💜 Seu pedido ${id} está registrado. ` +
    `Por este link você acompanha tudo, envia as fotos e informações e vê a prévia do seu site: ${url}\n` +
    `Guarde esta mensagem. Qualquer dúvida, é só responder aqui.`;
}
