/*
 * POST /api/pedidos — registra o pedido ANTES do pagamento.
 *
 * O navegador gera um token secreto (48 caracteres hex) e o envia junto.
 * O servidor guarda só o SHA-256 dele. O mesmo token enviado de novo
 * (clique duplo, internet instável) devolve o mesmo pedido.
 *
 * Com a API do Asaas configurada: cria um checkout ligado ao pedido
 * (externalReference) e devolve o link dele. Sem API/webhook, registra o pedido
 * e avisa por e-mail para a equipe emitir uma cobrança identificada.
 */

import catalogo, { totalDoPedido } from "../../../assets/data/catalogo.js";
import { json, erro, mesmaOrigem, lerJson, texto, EMAIL, normalizarWhatsapp, linkWhatsapp, mensagemLinkPedido } from "../../_lib/http.js";
import { protocolo, sha256 } from "../../_lib/seguranca.js";
import { normalizarNome, validarNome, consultarDisponibilidade, EXTENSOES } from "../../_lib/dominio.js";
import { asaasApiConfigurada, criarCheckout, webhookConfigurado } from "../../_lib/asaas.js";
import { tentarAviso, tentarEmailCliente, textoLinkCliente } from "../../_lib/email.js";
import {
  inserirPedido, pedidoPorTokenHash, salvarCheckout, mudarModo, visaoPublica, agoraIso
} from "../../_lib/pedidos.js";


function urlsDoPedido(origem, id, token) {
  const base = `${origem}/pedido/?id=${encodeURIComponent(id)}&t=${token}`;
  return {
    acompanhar: base,
    sucesso: base + "&retorno=sucesso",
    cancelado: base + "&retorno=cancelado",
    expirado: base + "&retorno=expirado"
  };
}

function resposta(pedido, token, origem, extra = {}) {
  const urls = urlsDoPedido(origem, pedido.id, token);
  const publico = visaoPublica(pedido);
  return {
    pedido: publico,
    token,
    pagarUrl: publico.linkPagamento,
    acompanharUrl: urls.acompanhar,
    ...extra
  };
}

function textoAviso(p, acompanharUrl) {
  const zap = linkWhatsapp(p.whatsapp, mensagemLinkPedido(p.nome, p.id, acompanharUrl));
  const linhas = [
    "👉 Enviar o link do pedido no WhatsApp da cliente (1 toque):",
    zap || "(WhatsApp inválido — copie o link abaixo)",
    "",
    `Link do pedido da cliente: ${acompanharUrl}`,
    "",
    `Pedido: ${p.id}`,
    `Status: aguardando pagamento`,
    `Total: R$ ${(p.total_centavos / 100).toFixed(2).replace(".", ",")}`,
    `Pagamento: ${p.modo_pagamento === "api" ? "checkout do Asaas ligado ao pedido (confirmação automática)" : "emita uma cobrança no Asaas com o número deste pedido"}`,
    "",
    `Nome: ${p.nome}`,
    `Negócio: ${p.negocio}`,
    `WhatsApp: ${p.whatsapp}`,
    `E-mail: ${p.email || "não informado"}`,
    `Instagram: ${p.instagram || "não informado"}`,
    `Manutenção mensal: ${p.manutencao ? "quer assinar (link separado)" : "não"}`
  ];
  if (p.extensao) {
    const nomes = p.extensao === "ambos" ? `${p.dominio_nome}.com.br e ${p.dominio_nome}.com` : p.dominio_nome + p.extensao;
    linhas.push(`Domínio: ${nomes} — ${p.dominio_status === "disponivel"
      ? "parecia disponível na consulta (incluído no total)"
      : "NÃO foi possível verificar: confira e cobre o adicional depois"}`);
  }
  return linhas.join("\n");
}

export async function onRequestPost({ request, env, waitUntil }) {
  if (!mesmaOrigem(request)) return erro("Origem inválida.", 403);
  if (!env.DB) return json({ error: "Pedidos pelo site ainda não estão ativos.", fallback: true }, 503);

  const corpo = await lerJson(request);
  if (!corpo || typeof corpo !== "object") return erro("Não foi possível ler o pedido.");

  const token = typeof corpo.token === "string" && /^[a-f0-9]{48}$/.test(corpo.token) ? corpo.token : "";
  if (!token) return erro("Pedido inválido. Recarregue a página e tente de novo.");
  const tokenHash = await sha256(token);
  const origem = new URL(request.url).origin;

  // Mesmo token = mesmo pedido (clique duplo ou reenvio)
  const existente = await pedidoPorTokenHash(env.DB, tokenHash);
  if (existente) return json(resposta(existente, token, origem, { repetido: true }));

  const nome = texto(corpo.nome, 80);
  const negocio = texto(corpo.negocio, 60);
  const whatsapp = normalizarWhatsapp(corpo.whatsapp);
  const email = texto(corpo.email, 150);
  const instagram = texto(corpo.instagram, 40);
  const manutencao = corpo.manutencao === true;
  const extensao = corpo.extensao == null || corpo.extensao === "" ? null : corpo.extensao;

  const campos = {};
  if (nome.length < 2) campos.nome = "Informe seu nome.";
  if (negocio.length < 2) campos.negocio = "Escolha o seu tipo de trabalho.";
  if (!whatsapp) campos.whatsapp = "Informe um WhatsApp com DDD, por exemplo (85) 99999-9999.";
  if (!email) campos.email = "Informe seu e-mail: é por ele que você recebe o link do pedido.";
  else if (!EMAIL.test(email)) campos.email = "Confira o e-mail.";
  if (extensao && !EXTENSOES.includes(extensao)) campos.extensao = "Escolha a terminação do domínio.";
  if (corpo.aceite !== true) campos.aceite = "Confirme que leu as condições.";

  let dominioNome = null;
  let dominioStatus = null;
  let consulta = null;
  if (extensao && !campos.extensao) {
    dominioNome = normalizarNome(corpo.dominio);
    const msg = validarNome(dominioNome);
    if (msg) campos.dominio = msg;
  }
  if (Object.keys(campos).length) return json({ error: "Confira os campos destacados.", campos }, 400);

  if (extensao) {
    consulta = await consultarDisponibilidade(dominioNome, extensao);
    if (consulta.status === "registrado") {
      return json({
        error: "Esse endereço já tem dono. Escolha outro nome.",
        campos: { dominio: "Já registrado: " + consulta.resultados.filter((r) => r.status === "registrado").map((r) => r.dominio).join(" e ") },
        consulta
      }, 409);
    }
    // Sem confirmação, o domínio fica para depois: não entra no total agora.
    dominioStatus = consulta.status === "disponivel" ? "disponivel" : "verificacao_solicitada";
  }

  const extensaoCobrada = dominioStatus === "disponivel" ? extensao : null;
  const total = totalDoPedido(catalogo, extensaoCobrada);
  const usarApi = asaasApiConfigurada(env) && webhookConfigurado(env);

  const pedido = {
    id: protocolo("BP"),
    token_hash: tokenHash,
    criado_em: agoraIso(),
    modo_pagamento: usarApi ? "api" : "link",
    total_centavos: Math.round(total * 100),
    extensao,
    dominio_nome: dominioNome,
    dominio_status: dominioStatus,
    manutencao,
    nome, negocio, whatsapp,
    email: email || null,
    instagram: instagram || null
  };

  try {
    await inserirPedido(env.DB, pedido);
  } catch (e) {
    // Corrida rara: o mesmo token chegou duas vezes ao mesmo tempo
    const outro = await pedidoPorTokenHash(env.DB, tokenHash);
    if (outro) return json(resposta(outro, token, origem, { repetido: true }));
    console.error("Falha ao gravar pedido:", e && e.message);
    return erro("Não foi possível registrar o pedido. Tente de novo em instantes.", 500);
  }

  if (usarApi) {
    try {
      const checkout = await criarCheckout(env, pedido, urlsDoPedido(origem, pedido.id, token));
      await salvarCheckout(env.DB, pedido.id, checkout.id, checkout.link);
      pedido.asaas_checkout_id = checkout.id;
      pedido.link_pagamento = checkout.link;
    } catch (e) {
      // O pedido permanece registrado para uma cobrança identificada manual.
      console.error("Checkout do Asaas falhou, pedido mantido para cobrança manual:", e && e.message);
      await mudarModo(env.DB, pedido.id, "link");
      pedido.modo_pagamento = "link";
    }
  }
  pedido.status = "aguardando_pagamento";

  const aviso = tentarAviso(env, {
    assunto: `Novo pedido ${pedido.id} — ${nome} (${negocio})`,
    texto: textoAviso(pedido, urlsDoPedido(origem, pedido.id, token).acompanhar),
    responderPara: pedido.email || undefined
  });
  if (typeof waitUntil === "function") waitUntil(aviso); else await aviso;
  const paraCliente = tentarEmailCliente(env, {
    para: pedido.email,
    assunto: `Seu pedido ${pedido.id} na BelezaPronta`,
    texto: textoLinkCliente(nome, pedido.id, urlsDoPedido(origem, pedido.id, token).acompanhar)
  });
  if (typeof waitUntil === "function") waitUntil(paraCliente); else await paraCliente;

  return json(resposta(pedido, token, origem, { consulta }), 201);
}
