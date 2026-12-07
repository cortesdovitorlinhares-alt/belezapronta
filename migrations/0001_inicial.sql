-- BelezaPronta — migração 1: pedidos, eventos do webhook e materiais.
-- Como aplicar: Cloudflare → D1 → seu banco → Console. Cole este arquivo e
-- execute. Depois faça o mesmo com 0002 (e as próximas), na ordem.

CREATE TABLE IF NOT EXISTS pedidos (
  id                  TEXT PRIMARY KEY,          -- ex.: BP-7KQ2M9XA
  token_hash          TEXT NOT NULL UNIQUE,      -- SHA-256 do token secreto gerado no navegador;
                                                 -- UNIQUE evita pedido duplicado por clique duplo
  criado_em           TEXT NOT NULL,
  atualizado_em       TEXT NOT NULL,
  status              TEXT NOT NULL,             -- aguardando_pagamento | pago | expirado | cancelado | reembolsado
  modo_pagamento      TEXT NOT NULL,             -- api (checkout do Asaas) | link (link fixo, conferência manual)
  total_centavos      INTEGER NOT NULL,
  extensao            TEXT,                      -- NULL | .com.br | .com | ambos
  dominio_nome        TEXT,                      -- nome pedido, sem terminação
  dominio_status      TEXT,                      -- NULL | disponivel | verificacao_solicitada
  manutencao          INTEGER NOT NULL DEFAULT 0,
  nome                TEXT NOT NULL,
  negocio             TEXT NOT NULL,
  whatsapp            TEXT NOT NULL,
  email               TEXT,
  instagram           TEXT,
  asaas_checkout_id   TEXT,
  asaas_pagamento_id  TEXT,
  link_pagamento      TEXT,
  pago_em             TEXT
);

CREATE INDEX IF NOT EXISTS pedidos_checkout ON pedidos (asaas_checkout_id);
CREATE INDEX IF NOT EXISTS pedidos_criado ON pedidos (criado_em);

-- Cada evento do webhook do Asaas é gravado uma única vez (idempotência).
CREATE TABLE IF NOT EXISTS webhook_eventos (
  id           TEXT PRIMARY KEY,                 -- "id" do evento enviado pelo Asaas
  tipo         TEXT NOT NULL,
  recebido_em  TEXT NOT NULL,
  pedido_id    TEXT,
  resultado    TEXT
);

-- Material enviado pela cliente (fotos ficam no R2, aqui só as chaves).
CREATE TABLE IF NOT EXISTS materiais (
  protocolo   TEXT PRIMARY KEY,                  -- ex.: BM-4H7P2KQZ
  pedido_id   TEXT,
  criado_em   TEXT NOT NULL,
  negocio     TEXT NOT NULL,
  email       TEXT NOT NULL,
  detalhes    TEXT NOT NULL,
  fotos       TEXT NOT NULL                      -- JSON com as chaves no R2
);

CREATE INDEX IF NOT EXISTS materiais_pedido ON materiais (pedido_id);
