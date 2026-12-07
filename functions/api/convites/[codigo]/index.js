// GET /api/convites/<código> — o convite existe? já foi usado? (sem dados pessoais)

import { json } from "../../../_lib/http.js";
import { conviteDoCodigo, expirado } from "../../../_lib/convites.js";

export async function onRequestGet({ env, params }) {
  if (!env.DB) return json({ valido: false, motivo: "inativo" });
  const c = await conviteDoCodigo(env.DB, String(params.codigo || ""));
  if (!c) return json({ valido: false, motivo: "nao_encontrado" });
  if (c.usado_em) return json({ valido: false, motivo: "usado", rotulo: c.rotulo });
  if (expirado(c)) return json({ valido: false, motivo: "expirado", rotulo: c.rotulo });
  return json({ valido: true, rotulo: c.rotulo });
}
