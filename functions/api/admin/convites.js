// /api/admin/convites — criar e listar convites de cortesia (só no painel).
//   POST { rotulo, dias } → { link }   (o link aparece UMA vez; guarde)
//   GET                  → lista (sem os códigos)

import { json, erro, lerJson, texto } from "../../_lib/http.js";
import { exigirAdmin } from "../../_lib/admin.js";
import { novoCodigo } from "../../_lib/convites.js";
import { sha256 } from "../../_lib/seguranca.js";
import { agoraIso } from "../../_lib/pedidos.js";

export async function onRequestPost({ request, env }) {
  const bloqueio = exigirAdmin(request, env);
  if (bloqueio) return bloqueio;
  const corpo = (await lerJson(request)) || {};
  const rotulo = texto(corpo.rotulo, 60);
  if (rotulo.length < 2) return erro("Dê um nome ao convite (ex.: Irmã — piloto).");
  const dias = Number.isInteger(corpo.dias) && corpo.dias >= 1 && corpo.dias <= 90 ? corpo.dias : 30;
  const codigo = novoCodigo();
  const agora = agoraIso();
  const expira = new Date(Date.now() + dias * 86400000).toISOString();
  await env.DB.prepare("INSERT INTO convites (codigo_hash, rotulo, criado_em, expira_em) VALUES (?, ?, ?, ?)")
    .bind(await sha256(codigo), rotulo, agora, expira).run();
  const link = `${new URL(request.url).origin}/convite/?c=${codigo}`;
  return json({ rotulo, link, expiraEm: expira }, 201);
}

export async function onRequestGet({ request, env }) {
  const bloqueio = exigirAdmin(request, env);
  if (bloqueio) return bloqueio;
  const { results } = await env.DB.prepare(
    "SELECT rotulo, criado_em, expira_em, usado_em, pedido_id FROM convites ORDER BY criado_em DESC LIMIT 50"
  ).all();
  return json({ convites: results });
}
