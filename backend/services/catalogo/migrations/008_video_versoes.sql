-- Versões do mesmo vídeo em outras resoluções (requisito 4: definição do vídeo
-- conforme a banda). Só acrescenta tabelas: o arquivo original continua em
-- video_arquivos/video_blocos e segue sendo a qualidade "padrão".

CREATE TABLE video_versoes (
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    qualidade VARCHAR(8) NOT NULL CHECK (qualidade IN ('240p', '360p', '480p', '720p', '1080p')),
    largura INTEGER NOT NULL CHECK (largura > 0),
    altura INTEGER NOT NULL CHECK (altura > 0),
    taxa_kbps INTEGER CHECK (taxa_kbps > 0),
    nome TEXT NOT NULL,
    tamanho INTEGER NOT NULL CHECK (tamanho > 0),
    data_criacao TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (video_id, qualidade)
);

CREATE TABLE video_versao_blocos (
    video_id UUID NOT NULL,
    qualidade VARCHAR(8) NOT NULL,
    numero INTEGER NOT NULL CHECK (numero >= 0),
    conteudo BYTEA NOT NULL CHECK (octet_length(conteudo) BETWEEN 1 AND 1048576),
    PRIMARY KEY (video_id, qualidade, numero),
    FOREIGN KEY (video_id, qualidade) REFERENCES video_versoes (video_id, qualidade) ON DELETE CASCADE
);
