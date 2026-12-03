CREATE TABLE faturas_email (
    usuario_id UUID PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
    codigo_hash BYTEA NOT NULL UNIQUE,
    expira_em TIMESTAMPTZ NOT NULL,
    dados JSONB
);
