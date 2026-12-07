/*
 * POST /api/convites/<código>/resgatar — usa o convite de cortesia e cria o
 * pedido (sem cobrança). Uso ÚNICO, conferido no servidor, numa transação:
 * o pedido só é criado se o convite ainda estiver livre, e o convite é
 * marcado como usado no mesmo passo. Repetir com o mesmo token do navegador
 * (clique duplo) devolve o mesmo pedido. Não muda nenhum preço público.
 */

import { json, erro, mesmaOrigem, lerJson, texto, EMAIL, normalizarWhatsapp, linkWhatsapp, mensagemLinkPedido } from "../../../_lib/http.js";
import { protocolo, sha256 } from "../../../_lib/seguranca.js";
import { conviteDoCodigo, expirado } from "../../../_lib/convites.js";
import { MODELOS } from "../../../_lib/modelos.js";
import { pedidoPorTokenHash, visaoPublica, agoraIso, STATUS, ETAPA } from "../../../_lib/pedidos.js";
import { tentarAviso, tentarEmailCliente, textoLinkCliente } from "../../../_lib/email.js";

export async function onRequestPost({ request, env, params, waitUntil }) {
  if (!mesmaOrigem(request)) return erro("Origem inválida.", 403);
  if (!env.DB) return erro("Convites ainda não estão ativos.", 503);
  const codigo = String(params.codigo || "");
  const corpo = await lerJson(request);
  if (!corpo) return erro("Não foi possível ler os dados.");

  const token = typeof corpo.token === "string" && /^[a-f0-9]{48}$/.test(corpo.token) ? corpo.token : "";
  if (!token) return erro("Recarregue a página e tente de novo.");
  const tokenHash = await sha256(token);
  const origem = new URL(request.url).origin;
  const resposta = (p, extra = {}) => json({
    pedido: visaoPublica(p),
    token,
    acompanharUrl: `${origem}/pedido/?id=${p.id}&t=${token}`,
    materialUrl: `${origem}/enviar-material/?pedido=${p.id}&t=${token}`,
    ...extra
  }, extra.repetido ? 200 : 201);

  const convite = await conviteDoCodigo(env.DB, codigo);
  if (!convite) return erro("Convite não encontrado. Confira o link.", 404);

  // Mesmo navegador repetindo o envio: devolve o pedido já criado
  if (convite.usado_em) {
    const meu = await pedidoPorTokenHash(env.DB, tokenHash);
    if (meu && meu.id === convite.pedido_id) return resposta(meu, { repetido: true });
    return erro("Este convite já foi usado. Abra o link do seu pedido.", 409);
  }
  if (expirado(convite)) return erro("Este convite expirou. Peça um novo.", 410);

  const nome = texto(corpo.nome, 80);
  const negocio = texto(corpo.negocio, 100);
  const whatsapp = normalizarWhatsapp(corpo.whatsapp);
  const email = texto(corpo.email, 150);
  const modelo = typeof corpo.modelo === "string" && MODELOS[corpo.modelo] ? corpo.modelo : "";
  const campos = {};
  if (!modelo) campos.modelo = "Escolha um modelo.";
  if (nome.length < 2) campos.nome = "Informe seu nome.";
  if (negocio.length < 2) campos.negocio = "Informe o nome do negócio.";
  if (!whatsapp) campos.whatsapp = "Informe um WhatsApp com DDD.";
  if (email && !EMAIL.test(email)) campos.email = "Confira o e-mail.";
  if (Object.keys(campos).length) return json({ error: "Confira os campos destacados.", campos }, 400);

  const id = protocolo("BP");
  const agora = agoraIso();
  const resultados = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO pedidos (id, token_hash, criado_em, atualizado_em, status, modo_pagamento, total_centavos,
         manutencao, nome, negocio, whatsapp, email, tipo, modelo, etapa)
       SELECT ?, ?, ?, ?, ?, 'cortesia', 0, 0, ?, ?, ?, ?, 'cortesia', ?, ?
       WHERE EXISTS (SELECT 1 FROM convites WHERE codigo_hash = ? AND usado_em IS NULL)`
    ).bind(id, tokenHash, agora, agora, STATUS.CORTESIA, nome, negocio, whatsapp, email || null, modelo,
      ETAPA.MATERIAL_PENDENTE, convite.codigo_hash),
    env.DB.prepare("UPDATE convites SET usado_em = ?, pedido_id = ? WHERE codigo_hash = ? AND usado_em IS NULL")
      .bind(agora, id, convite.codigo_hash)
  ]);
  if (resultados[0].meta.changes !== 1) {
    // Outra aba usou o convite no mesmo instante
    const meu = await pedidoPorTokenHash(env.DB, tokenHash);
    if (meu) return resposta(meu, { repetido: true });
    return erro("Este convite já foi usado. Abra o link do seu pedido.", 409);
  }

  const pedido = await env.DB.prepare("SELECT * FROM pedidos WHERE id = ?").bind(id).first();
  const aviso = tentarAviso(env, {
    assunto: `Convite usado: ${id} — ${nome} (${convite.rotulo})`,
    texto: [
      `Convite "${convite.rotulo}" usado agora. Pedido de cortesia ${id}.`,
      `Nome: ${nome} — Negócio: ${negocio} — WhatsApp: ${whatsapp}`,
      `Modelo escolhido: ${MODELOS[modelo].nome}`,
      "Próximo passo: ela envia fotos e informações pela página do pedido.",
      "",
      "👉 Enviar o link do pedido no WhatsApp dela (1 toque):",
      linkWhatsapp(whatsapp, mensagemLinkPedido(nome, id, `${origem}/pedido/?id=${id}&t=${token}`)),
      "",
      `Link do pedido dela: ${origem}/pedido/?id=${id}&t=${token}`
    ].join("\n"),
    responderPara: email || undefined
  });
  if (typeof waitUntil === "function") waitUntil(aviso); else await aviso;
  const paraCliente = tentarEmailCliente(env, {
    para: email,
    assunto: `Seu site na BelezaPronta — pedido ${id}`,
    texto: textoLinkCliente(nome, id, `${origem}/pedido/?id=${id}&t=${token}`)
  });
  if (typeof waitUntil === "function") waitUntil(paraCliente); else await paraCliente;
  return resposta(pedido);
}
