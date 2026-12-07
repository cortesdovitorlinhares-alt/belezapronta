-- BelezaPronta — migração 3: site publicado automático e edição pela cliente.
-- material_publicado: protocolo do material que aparece no site no ar
-- slug: endereço do site (/s/<slug>)
-- edicao_ate: até quando a cliente pode editar o site já publicado (manutenção mensal em dia)
ALTER TABLE pedidos ADD COLUMN material_publicado TEXT;
ALTER TABLE pedidos ADD COLUMN slug TEXT;
ALTER TABLE pedidos ADD COLUMN edicao_ate TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS pedidos_slug ON pedidos (slug);
