CREATE TABLE consumo_cliente (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id UUID NOT NULL,
    ocorrido_em TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    metodo VARCHAR(10) NOT NULL,
    operacao TEXT NOT NULL,
    duracao_ms BIGINT NOT NULL CHECK (duracao_ms >= 0)
);

CREATE INDEX consumo_cliente_periodo_idx
    ON consumo_cliente (usuario_id, ocorrido_em DESC, id DESC);
