// GET /api/admin/pedidos — últimos pedidos com etapa e materiais (só no painel).

import { json } from "../../../_lib/http.js";
import { exigirAdmin } from "../../../_lib/admin.js";

export async function onRequestGet({ request, env }) {
  const bloqueio = exigirAdmin(request, env);
  if (bloqueio) return bloqueio;
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.tipo, p.status, p.etapa, p.modelo, p.nome, p.negocio, p.whatsapp, p.total_centavos,
            p.extensao, p.dominio_nome, p.dominio_status, p.criado_em, p.aprovado_em, p.publicado_em, p.url_publicada, p.edicao_ate, p.material_publicado, p.manutencao,
            (SELECT COUNT(*) FROM materiais m WHERE m.pedido_id = p.id) AS materiais,
            (SELECT m.protocolo FROM materiais m WHERE m.pedido_id = p.id ORDER BY m.criado_em DESC LIMIT 1) AS ultimo_material
     FROM pedidos p ORDER BY p.criado_em DESC LIMIT 50`
  ).all();
  return json({ pedidos: results });
}
