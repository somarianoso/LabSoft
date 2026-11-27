CREATE TABLE reproducoes (
    usuario_id uuid NOT NULL,
    id uuid NOT NULL,
    video_id uuid NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    inicio timestamptz NOT NULL DEFAULT clock_timestamp(),
    processamento_ms numeric NOT NULL,
    reais_por_segundo numeric NOT NULL,
    PRIMARY KEY (usuario_id, id)
);
CREATE INDEX reproducoes_usuario_video ON reproducoes(usuario_id, video_id, inicio DESC);

CREATE TABLE historico_avaliacoes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id uuid NOT NULL,
    titulo text NOT NULL,
    gostou boolean,
    instante timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX historico_avaliacoes_usuario ON historico_avaliacoes(usuario_id, instante DESC);
INSERT INTO historico_avaliacoes(usuario_id, titulo, gostou, instante)
SELECT a.usuario_id, v.titulo, a.gostou, a.data_atualizacao
FROM avaliacoes a JOIN videos v ON v.id = a.video_id;

CREATE FUNCTION registrar_avaliacao() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        INSERT INTO historico_avaliacoes(usuario_id, titulo, gostou)
        SELECT OLD.usuario_id, titulo, NULL FROM videos WHERE id = OLD.video_id;
    ELSIF TG_OP = 'INSERT' OR NEW.gostou IS DISTINCT FROM OLD.gostou THEN
        INSERT INTO historico_avaliacoes(usuario_id, titulo, gostou)
        SELECT NEW.usuario_id, titulo, NEW.gostou FROM videos WHERE id = NEW.video_id;
    END IF;
    RETURN NULL;
END;
$$;
CREATE TRIGGER historico_de_votos AFTER INSERT OR UPDATE OR DELETE ON avaliacoes
FOR EACH ROW EXECUTE FUNCTION registrar_avaliacao();
