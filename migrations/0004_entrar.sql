-- BelezaPronta — migração 4: "Entrar" sem senha.
-- Cada pedido pode ter vários links de acesso válidos (um por aparelho/e-mail
-- de entrada), além do link original. No banco só o SHA-256 de cada um.
CREATE TABLE IF NOT EXISTS acessos (
  token_hash  TEXT PRIMARY KEY,
  pedido_id   TEXT NOT NULL,
  criado_em   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS acessos_pedido ON acessos (pedido_id);

-- Pedidos de link por e-mail (para limitar abusos). Guarda só o hash do e-mail.
CREATE TABLE IF NOT EXISTS entradas (
  email_hash  TEXT NOT NULL,
  criado_em   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS entradas_email ON entradas (email_hash, criado_em);
