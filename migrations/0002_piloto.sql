-- BelezaPronta — migração 2: convites de cortesia, etapas do pedido
-- (material → prévia → aprovação → publicação) e fotos guardadas no D1.
-- Aplique UMA vez, depois da 0001 (Cloudflare → D1 → Console → colar → Execute).

-- Tipo do pedido e etapas da entrega
ALTER TABLE pedidos ADD COLUMN tipo TEXT NOT NULL DEFAULT 'venda';            -- venda | cortesia
ALTER TABLE pedidos ADD COLUMN modelo TEXT;                                   -- manicure | lash | salao
ALTER TABLE pedidos ADD COLUMN etapa TEXT NOT NULL DEFAULT 'material_pendente';
  -- material_pendente → material_recebido (prévia disponível) → aprovado (aguardando publicação) → publicado
ALTER TABLE pedidos ADD COLUMN aprovado_em TEXT;
ALTER TABLE pedidos ADD COLUMN publicado_em TEXT;
ALTER TABLE pedidos ADD COLUMN url_publicada TEXT;

-- Material com campos organizados (serviços, endereço, horários...) em JSON
ALTER TABLE materiais ADD COLUMN dados TEXT;

-- Convite de cortesia: o código vai só no link; aqui fica o SHA-256 dele.
CREATE TABLE IF NOT EXISTS convites (
  codigo_hash  TEXT PRIMARY KEY,
  rotulo       TEXT NOT NULL,          -- ex.: "Irmã — piloto"
  criado_em    TEXT NOT NULL,
  expira_em    TEXT NOT NULL,
  usado_em     TEXT,                   -- preenchido no primeiro (e único) uso
  pedido_id    TEXT
);

-- Fotos enviadas pela cliente (já reduzidas no celular, até ~1,8 MB cada).
-- Ficam no D1 para não depender do R2 (que exige cartão cadastrado).
CREATE TABLE IF NOT EXISTS material_fotos (
  protocolo  TEXT NOT NULL,
  n          INTEGER NOT NULL,
  tipo       TEXT NOT NULL,
  bytes      BLOB NOT NULL,
  criado_em  TEXT NOT NULL,
  PRIMARY KEY (protocolo, n)
);
