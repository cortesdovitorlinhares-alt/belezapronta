/*
 * Consulta de domínio pelo RDAP público (sem conta, sem chave):
 *   .com.br → https://rdap.registro.br/domain/<nome>.com.br
 *   .com    → https://rdap.verisign.com/com/v1/domain/<nome>.com
 * Resposta 404 = não consta no registro (parece disponível).
 * Resposta 200 = registrado. Qualquer outra coisa = não deu para saber.
 *
 * A consulta NÃO reserva o nome. Alguns nomes podem estar reservados ou
 * bloqueados pelo registro mesmo sem aparecer no RDAP.
 */

const RDAP = {
  ".com.br": (nome) => `https://rdap.registro.br/domain/${nome}.com.br`,
  ".com": (nome) => `https://rdap.verisign.com/com/v1/domain/${nome}.com`
};

export const EXTENSOES = [".com.br", ".com", "ambos"];

/** Nome digitado → parte antes da terminação, minúsculo e sem acentos. */
export function normalizarNome(valor) {
  return String(valor || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/^https?:\/\//, "").replace(/^www\./, "")
    .replace(/\.(com\.br|com)\/?$/, "")
    .replace(/\s+/g, "")
    .replace(/[^a-z0-9-]/g, "");
}

/** Mensagem de erro em português, ou "" se o nome é aceitável. */
export function validarNome(nome) {
  if (nome.length < 2) return "Escreva o nome que você quer no endereço (mínimo 2 letras).";
  if (nome.length > 26) return "Use no máximo 26 caracteres.";
  if (/^-|-$/.test(nome) || nome.includes("--")) return "O nome não pode começar ou terminar com hífen, nem ter dois hífens seguidos.";
  if (/^\d+$/.test(nome)) return "O nome precisa ter pelo menos uma letra.";
  return "";
}

export function dominiosDaEscolha(nome, extensao) {
  if (extensao === "ambos") return [nome + ".com.br", nome + ".com"];
  return [nome + extensao];
}

async function consultarUm(dominio, fetcher) {
  const ext = dominio.endsWith(".com.br") ? ".com.br" : ".com";
  const nome = dominio.slice(0, -ext.length);
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), 6000);
  try {
    const r = await fetcher(RDAP[ext](nome), {
      headers: { Accept: "application/rdap+json" },
      signal: controle.signal
    });
    if (r.status === 404) return { dominio, status: "disponivel" };
    if (r.status === 200) return { dominio, status: "registrado" };
    return { dominio, status: "indeterminado" };
  } catch {
    return { dominio, status: "indeterminado" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Consulta um ou dois domínios. Resultado geral:
 *   disponivel    → todos parecem livres
 *   registrado    → pelo menos um já tem dono
 *   indeterminado → não foi possível confirmar (verificação manual)
 */
export async function consultarDisponibilidade(nome, extensao, fetcher = fetch) {
  const resultados = await Promise.all(dominiosDaEscolha(nome, extensao).map((d) => consultarUm(d, fetcher)));
  let geral = "disponivel";
  if (resultados.some((r) => r.status === "registrado")) geral = "registrado";
  else if (resultados.some((r) => r.status === "indeterminado")) geral = "indeterminado";
  return { status: geral, resultados };
}
