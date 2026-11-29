CREATE TABLE sessoes_reproducao (
    usuario_id UUID NOT NULL,
    sessao_id UUID NOT NULL,
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    iniciada_em TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    versao INTEGER NOT NULL CHECK (versao > 0),
    posicao_segundos DOUBLE PRECISION NOT NULL CHECK (posicao_segundos >= 0),
    concluido BOOLEAN NOT NULL,
    PRIMARY KEY (usuario_id, sessao_id)
);

CREATE INDEX sessoes_usuario_video_idx
    ON sessoes_reproducao (usuario_id, video_id, iniciada_em DESC);
