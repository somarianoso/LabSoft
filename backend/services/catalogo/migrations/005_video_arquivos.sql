CREATE TABLE video_arquivos (
    video_id UUID PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    tamanho INTEGER NOT NULL CHECK (tamanho > 0)
);

CREATE TABLE video_blocos (
    video_id UUID NOT NULL REFERENCES video_arquivos(video_id) ON DELETE CASCADE,
    numero INTEGER NOT NULL CHECK (numero >= 0),
    conteudo BYTEA NOT NULL CHECK (octet_length(conteudo) BETWEEN 1 AND 1048576),
    PRIMARY KEY (video_id, numero)
);
