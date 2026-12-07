/*
 * BelezaPronta — catálogo ÚNICO de preços, links de pagamento e formas de
 * pagamento. Usado pelo navegador (/contratar/, /pedido/) e pelas funções
 * do Cloudflare (/api/pedidos). Os textos do index.html e do
 * contratar/index.html também citam preços: o `npm test` confere se batem.
 *
 * Para mudar um preço:
 *   1. altere aqui;
 *   2. crie o link novo no Asaas com o mesmo valor e troque em `links`;
 *   3. rode `npm test` e ajuste os textos que ele apontar.
 */
export default {
  plano: { nome: "Plano Inicial", preco: 197 },

  // Adicional de domínio no 1º ano, por opção de terminação
  dominio: {
    ".com.br": { nome: "Domínio .com.br", preco: 150 },
    ".com": { nome: "Domínio .com", preco: 150 },
    ambos: { nome: "Domínios .com.br e .com", preco: 250 }
  },

  manutencao: { nome: "Manutenção mensal", preco: 39 },

  /*
   * Links fixos do Asaas (usados quando a API do Asaas não está
   * configurada). Cada link tem valor fixo: a chave é a combinação.
   */
  links: {
    plano: { url: "https://www.asaas.com/000/c/ck46r6th6m97fdhq", valor: 197 },
    "plano+.com.br": { url: "https://www.asaas.com/000/c/gg6ghuv79b0f6msp", valor: 347 },
    "plano+.com": { url: "https://www.asaas.com/000/c/gg6ghuv79b0f6msp", valor: 347 },
    "plano+ambos": { url: "https://www.asaas.com/000/c/dj1ea4dio1tui6qm", valor: 447 },
    manutencao: { url: "https://www.asaas.com/000/c/dg7pzog5hynpdkhi", valor: 39 }
  },

  /*
   * Formas de pagamento que FUNCIONAM hoje. O site só promete o que está
   * aqui. Quando o Pix estiver ativo nos links (ou na conta, para a API),
   * acrescente "PIX" e troque a versão dos arquivos (npm run versao).
   */
  formasPagamento: ["CREDIT_CARD"]
};

/** Chave do link para a escolha da cliente: "plano", "plano+.com.br"... */
export function chaveDoPedido(extensao) {
  return extensao ? "plano+" + extensao : "plano";
}

/** Total a pagar agora (a manutenção é cobrada à parte, por assinatura). */
export function totalDoPedido(catalogo, extensao) {
  const dominio = extensao ? catalogo.dominio[extensao] : null;
  if (extensao && !dominio) throw new Error("Terminação inválida: " + extensao);
  return catalogo.plano.preco + (dominio ? dominio.preco : 0);
}

/** Texto curto das formas de pagamento, para botões e avisos. */
export function textoFormas(catalogo) {
  const pix = catalogo.formasPagamento.includes("PIX");
  const cartao = catalogo.formasPagamento.includes("CREDIT_CARD");
  if (pix && cartao) return "Pix ou cartão";
  if (pix) return "Pix";
  return "cartão";
}
