/*
 * /api/material — a cliente envia dados e fotos do site.
 * Base: branch contato-material (Vitor). Agora: ligado ao pedido (número +
 * token), campos organizados para a prévia automática, fotos no D1 e links
 * assinados com validade no e-mail.
 *
 * "Material recebido" (resposta 201) só sai DEPOIS que o Resend aceitou o
 * e-mail de aviso. Se o e-mail falhar, nada fica gravado e a cliente pode
 * tentar de novo.
 *
 * Configuração no Cloudflare Pages: DB, ADMIN_TOKEN (ou LINK_SECRET), RESEND_API_KEY,
 * AVISO_EMAIL_DE, AVISO_EMAIL_PARA (ver docs/configuracao.md).
 */

import { json, erro, mesmaOrigem, EMAIL, normalizarWhatsapp } from "../_lib/http.js";
import { protocolo, linkAssinado } from "../_lib/seguranca.js";
import { materialConfigurado, segredoLinks } from "../_lib/config.js";
import { enviarAviso } from "../_lib/email.js";
import { pedidoComToken, agoraIso, ETAPA, podeEditar, MSG_SEM_EDICAO } from "../_lib/pedidos.js";
import { formatoDaFoto, lerServicos, ultimoMaterial, LIMITE_FOTO, MAX_FOTOS, CHAVE_FOTO } from "../_lib/material.js";

const LIMITE_TOTAL = MAX_FOTOS * LIMITE_FOTO + 128 * 1024;
const VALIDADE_LINK = 14 * 24 * 60 * 60 * 1000;

function valor(form, nome, max) {
  const campo = form.get(nome);
  return typeof campo === "string" && campo.trim().length <= max ? campo.trim() : "";
}

const VALIDADE_MINIATURA = 60 * 60 * 1000;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Dias (0=dom…6=sáb) e horário para o formulário de agendamento do site. */
function lerAgenda(form) {
  const dias = [...new Set(form.getAll("agenda_dias").map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  const abre = valor(form, "agenda_abre", 5);
  const fecha = valor(form, "agenda_fecha", 5);
  if (!dias.length || !HORA.test(abre) || !HORA.test(fecha) || abre >= fecha) return null;
  return { dias, abre, fecha };
}

function servicosEmTexto(servicos) {
  return (servicos || []).map((s) => s.detalhe ? `${s.nome} | ${s.detalhe.split(" · ").join(" | ")}` : s.nome).join("\n");
}

export async function onRequestGet({ request, env }) {
  // 200 nos dois casos: o navegador só precisa saber se mostra o formulário.
  const ready = materialConfigurado(env);
  const url = new URL(request.url);
  const pedidoId = (url.searchParams.get("pedido") || "").toUpperCase();
  const token = url.searchParams.get("t") || "";
  if (!ready || !pedidoId) return json({ ready });

  // Com o link do pedido: devolve o último envio para a cliente só ajustar.
  const pedido = await pedidoComToken(env.DB, pedidoId, token);
  if (!pedido) return json({ ready });
  if (!podeEditar(pedido)) return json({ ready, etapa: pedido.etapa, semEdicao: MSG_SEM_EDICAO });
  const m = await ultimoMaterial(env.DB, pedido.id);
  if (!m) return json({ ready, etapa: pedido.etapa });
  const segredo = await segredoLinks(env);
  const fotos = await Promise.all(m.fotos.map(async (chave) => ({
    chave, url: await linkAssinado(url.origin, "/api/material/foto", chave, segredo, VALIDADE_MINIATURA)
  })));
  const d = m.dados || {};
  return json({
    ready,
    etapa: pedido.etapa,
    anterior: {
      negocio: d.negocio || m.negocio || "",
      apresentacao: d.apresentacao || "",
      servicos: servicosEmTexto(d.servicos),
      whatsapp_negocio: d.whatsapp || "",
      endereco: d.endereco || "",
      horarios: d.horarios || "",
      instagram: d.instagram ? "@" + d.instagram : "",
      contato: m.email || "",
      detalhes: d.observacoes || "",
      agenda: d.agenda || null,
      servicosFotos: (d.servicos || []).map((s) => (s.foto && m.fotos[s.foto - 1]) || ""),
      fotos
    }
  });
}

export async function onRequestPost({ request, env }) {
  if (!materialConfigurado(env)) return erro("O envio pelo site está indisponível.", 503);
  if (!mesmaOrigem(request)) return erro("Origem inválida.", 403);
  const tamanho = Number(request.headers.get("Content-Length"));
  if (!Number.isFinite(tamanho) || tamanho <= 0 || tamanho > LIMITE_TOTAL) {
    return erro(`Envie até ${MAX_FOTOS} fotos. Se o erro continuar, envie menos fotos por vez.`, 413);
  }

  let form;
  try { form = await request.formData(); } catch { return erro("Não foi possível ler o formulário."); }

  const dados = {
    negocio: valor(form, "negocio", 100),
    apresentacao: valor(form, "apresentacao", 200),
    servicos: lerServicos(valor(form, "servicos", 3000)),
    endereco: valor(form, "endereco", 200),
    horarios: valor(form, "horarios", 400),
    instagram: valor(form, "instagram", 60).replace(/^@/, ""),
    whatsapp: normalizarWhatsapp(valor(form, "whatsapp_negocio", 20)),
    observacoes: valor(form, "detalhes", 2000),
    agenda: lerAgenda(form)
  };
  if (!dados.agenda) delete dados.agenda;
  const email = valor(form, "contato", 150);
  const pedidoId = valor(form, "pedido", 20).toUpperCase();
  const token = valor(form, "t", 64);
  const arquivos = form.getAll("fotos").filter((f) => typeof f !== "string" && f && f.size > 0);
  const manter = [...new Set(form.getAll("manter").filter((k) => typeof k === "string" && CHAVE_FOTO.test(k)))];

  const campos = {};
  if (!dados.negocio) campos.negocio = "Informe o nome do negócio.";
  if (email && !EMAIL.test(email)) campos.contato = "Confira o e-mail.";
  if (!dados.servicos.length) campos.servicos = "Informe pelo menos um serviço.";
  if (form.get("whatsapp_negocio") && !dados.whatsapp) campos.whatsapp_negocio = "Confira o WhatsApp (com DDD).";
  if (form.get("autorizacao") !== "sim") campos.autorizacao = "Confirme a autorização das fotos e informações.";
  if (Object.keys(campos).length) return json({ error: "Confira os campos destacados.", campos }, 400);

  if (arquivos.length + manter.length > MAX_FOTOS) return erro(`Use no máximo ${MAX_FOTOS} fotos (as que ficaram + as novas).`);
  const fotos = [];
  for (const arq of arquivos) {
    if (arq.size > LIMITE_FOTO) return erro("Uma das fotos ficou grande demais. Tente de novo ou envie outra foto.");
    const bytes = new Uint8Array(await arq.arrayBuffer());
    const tipo = formatoDaFoto(bytes);
    if (!tipo) return erro("Use fotos JPG, PNG ou WebP.");
    fotos.push({ bytes, tipo });
  }

  // Ligação com o pedido: se veio número de pedido, o link precisa ser válido.
  let pedido = null;
  if (pedidoId) {
    pedido = await pedidoComToken(env.DB, pedidoId, token);
    if (!pedido) return erro("Link do pedido inválido. Use o botão da página do seu pedido.", 403);
    if (!podeEditar(pedido)) return erro(MSG_SEM_EDICAO, 403);
  }

  // Fotos que a cliente manteve: só valem as do último envio deste pedido.
  let mantidas = [];
  if (manter.length) {
    const anterior = pedido ? await ultimoMaterial(env.DB, pedido.id) : null;
    if (!anterior || manter.some((k) => !anterior.fotos.includes(k))) {
      return erro("As fotos anteriores mudaram. Recarregue a página e tente de novo.", 409);
    }
    mantidas = anterior.fotos.filter((k) => manter.includes(k));
  }

  const proto = protocolo("BM");
  const agora = agoraIso();
  // Fotos mantidas continuam apontando para onde já estão (sem cópia); as novas ganham chaves deste envio
  const novas = fotos.map((_, i) => `${proto}/${i + 1}`);
  const chaves = [...mantidas, ...novas];

  // Foto de cada serviço: chave de foto mantida ou "nova:i" → posição (1…) na lista final
  let fotosServ = [];
  try { fotosServ = JSON.parse(valor(form, "servicos_fotos", 4000) || "[]"); } catch { fotosServ = []; }
  if (Array.isArray(fotosServ)) {
    dados.servicos.forEach((s, i) => {
      const ref = typeof fotosServ[i] === "string" ? fotosServ[i] : "";
      const nova = /^nova:(\d{1,2})$/.exec(ref);
      const pos = nova ? (Number(nova[1]) < novas.length ? mantidas.length + Number(nova[1]) + 1 : 0) : chaves.indexOf(ref) + 1;
      if (pos > 0) s.foto = pos;
    });
  }
  const gravar = [
    env.DB.prepare(
      "INSERT INTO materiais (protocolo, pedido_id, criado_em, negocio, email, detalhes, fotos, dados) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(proto, pedido ? pedido.id : null, agora, dados.negocio, email || "", dados.observacoes, JSON.stringify(chaves), JSON.stringify(dados)),
    ...fotos.map((f, i) => env.DB.prepare(
      "INSERT INTO material_fotos (protocolo, n, tipo, bytes, criado_em) VALUES (?, ?, ?, ?, ?)"
    ).bind(proto, i + 1, f.tipo, f.bytes, agora))
  ];

  try {
    await env.DB.batch(gravar);
  } catch (e) {
    console.error("Falha ao gravar material:", e && e.message);
    return erro("Não foi possível guardar o material. Tente de novo; se continuar, envie menos fotos.", 500);
  }

  const origem = new URL(request.url).origin;
  try {
    const segredo = await segredoLinks(env);
    const links = await Promise.all(chaves.map((k) =>
      linkAssinado(origem, "/api/material/foto", k, segredo, VALIDADE_LINK)));
    await enviarAviso(env, {
      assunto: `Material recebido ${proto}${pedido ? " — pedido " + pedido.id : ""} — ${dados.negocio}`,
      responderPara: email || undefined,
      texto: [
        `Protocolo: ${proto}`,
        `Pedido: ${pedido ? `${pedido.id} (${pedido.tipo === "cortesia" ? "cortesia" : pedido.status}) — modelo ${pedido.modelo || "não escolhido"}` : "não informado"}`,
        `Negócio: ${dados.negocio}`,
        `E-mail da cliente: ${email || "não informado"}`,
        `WhatsApp do negócio: ${dados.whatsapp || "não informado"}`,
        `Instagram: ${dados.instagram ? "@" + dados.instagram : "não informado"}`,
        `Endereço: ${dados.endereco || "não informado"}`,
        `Horários: ${dados.horarios || "não informado"}`,
        dados.apresentacao ? `Apresentação: ${dados.apresentacao}` : "",
        "",
        "Serviços:",
        ...dados.servicos.map((s) => `• ${s.nome}${s.detalhe ? " — " + s.detalhe : ""}`),
        "",
        dados.observacoes ? "Observações:\n" + dados.observacoes + "\n" : "",
        links.length
          ? "Fotos (links privados e assinados, valem 14 dias — baixe e guarde):\n" + links.join("\n")
          : "Sem fotos.",
        "",
        "A cliente já pode ver a prévia automática na página do pedido."
      ].filter((l) => l !== "").join("\n")
    });
  } catch (e) {
    // Sem aviso confirmado, não dizemos "recebido": desfaz e pede nova tentativa.
    console.error("Falha no aviso de material:", e && e.message);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM material_fotos WHERE protocolo = ?").bind(proto),
      env.DB.prepare("DELETE FROM materiais WHERE protocolo = ?").bind(proto)
    ]).catch(() => {});
    return erro("Não conseguimos confirmar o recebimento agora. Seus dados continuam no formulário. Tente novamente.", 502);
  }

  let etapa = null;
  if (pedido) {
    await env.DB.prepare("UPDATE pedidos SET etapa = ?, atualizado_em = ? WHERE id = ? AND etapa = ?")
      .bind(ETAPA.MATERIAL_RECEBIDO, agoraIso(), pedido.id, ETAPA.MATERIAL_PENDENTE).run();
    const atual = await env.DB.prepare("SELECT etapa FROM pedidos WHERE id = ?").bind(pedido.id).first();
    etapa = atual && atual.etapa;
  }
  return json({ protocolo: proto, pedido: pedido ? pedido.id : null, etapa, fotos: chaves.length }, 201);
}
