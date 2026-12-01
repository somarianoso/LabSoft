from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from backend.services.shared.auth import require_role
from backend.services.shared.config import success
from backend.services.shared.database import connection_factory

router = APIRouter()
connection = connection_factory("catalogo")
Athlete = Annotated[dict, Depends(require_role("atleta"))]
HISTORY_SIZE = 5


class Progresso(BaseModel):
    versao: int = Field(gt=0, le=2147483647)
    posicao_segundos: float = Field(ge=0, allow_inf_nan=False)
    concluido: bool


@router.put("/api/videos/{video_id}/reproducoes/{sessao_id}")
def salvar_progresso(video_id: UUID, sessao_id: UUID, body: Progresso, user: Athlete):
    with connection() as conn:
        if not conn.execute("SELECT 1 FROM videos WHERE id = %s AND situacao = 'publicado'", (video_id,)).fetchone():
            raise HTTPException(404, detail={"code": "VIDEO_NOT_FOUND", "message": "Vídeo indisponível."})
        # Pausa, saída da página e término podem chegar fora de ordem.
        conn.execute("""
            INSERT INTO sessoes_reproducao (usuario_id, sessao_id, video_id, versao, posicao_segundos, concluido)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (usuario_id, sessao_id) DO UPDATE SET
                versao = EXCLUDED.versao, posicao_segundos = EXCLUDED.posicao_segundos, concluido = EXCLUDED.concluido
            WHERE sessoes_reproducao.video_id = EXCLUDED.video_id
              AND sessoes_reproducao.versao < EXCLUDED.versao AND NOT sessoes_reproducao.concluido
        """, (user["id"], sessao_id, video_id, body.versao, body.posicao_segundos, body.concluido))
    return success({"sessao_id": sessao_id})


@router.get("/api/preferencias/me")
def preferencias(user: Athlete, response: Response, video_atual: UUID | None = None):
    response.headers["Cache-Control"] = "no-store"
    with connection() as conn:
        recentes = conn.execute("""
            SELECT * FROM (
                SELECT DISTINCT ON (video_id) video_id, iniciada_em, concluido, posicao_segundos
                FROM sessoes_reproducao WHERE usuario_id = %s
                ORDER BY video_id, iniciada_em DESC, sessao_id DESC
            ) AS distintos ORDER BY iniciada_em DESC, video_id LIMIT %s
        """, (user["id"], HISTORY_SIZE)).fetchall()
        ids = [row["video_id"] for row in recentes]
        personalizada = len(ids) == HISTORY_SIZE
        if personalizada:
            recomendados = conn.execute("""
                WITH categorias_vistas AS (
                    SELECT categoria_id, count(*) AS frequencia
                    FROM categorias_video WHERE video_id = ANY(%s::uuid[])
                    GROUP BY categoria_id
                )
                SELECT v.id, afinidade.categoria
                FROM videos v
                CROSS JOIN LATERAL (
                    SELECT COALESCE(sum(vistas.frequencia), 0) AS pontuacao,
                           (array_agg(c.nome ORDER BY vistas.frequencia DESC, c.nome))[1] AS categoria
                    FROM categorias_video cv
                    JOIN categorias_vistas vistas USING (categoria_id)
                    JOIN categorias c ON c.id = cv.categoria_id
                    WHERE cv.video_id = v.id
                ) AS afinidade
                WHERE v.situacao = 'publicado' AND v.id IS DISTINCT FROM %s::uuid
                ORDER BY EXISTS (
                    SELECT 1 FROM sessoes_reproducao s WHERE s.usuario_id = %s AND s.video_id = v.id
                ), afinidade.pontuacao DESC, random()
                LIMIT 4
            """, (ids, video_atual, user["id"])).fetchall()
        else:
            recomendados = conn.execute("""
                SELECT v.id, NULL::text AS categoria
                FROM videos v WHERE v.situacao = 'publicado' AND v.id IS DISTINCT FROM %s::uuid
                ORDER BY random() LIMIT 4
            """, (video_atual,)).fetchall()

        ultimo = recentes[0] if recentes and not recentes[0]["concluido"] else None
        card_ids = [r["id"] for r in recomendados] + ([ultimo["video_id"]] if ultimo else [])
        cards = conn.execute("""
            SELECT v.id, v.titulo, v.duracao_segundos, v.url_conteudo, u.nome_completo AS profissional,
                COALESCE((SELECT json_agg(json_build_object('nome', c.nome) ORDER BY c.nome)
                          FROM categorias_video cv JOIN categorias c ON c.id = cv.categoria_id
                          WHERE cv.video_id = v.id), '[]'::json) AS categorias,
                (SELECT avg(a.gostou::int)::float FROM avaliacoes a WHERE a.video_id = v.id) AS avaliacao_media
            FROM videos v LEFT JOIN usuarios_replica u ON u.id = v.profissional_id
            WHERE v.situacao = 'publicado' AND v.id = ANY(%s::uuid[])
        """, (card_ids,)).fetchall()
        por_id = {r["id"]: r for r in cards}
        continuar = None
        if ultimo and ultimo["video_id"] in por_id:
            continuar = {**por_id[ultimo["video_id"]], "posicao_segundos": ultimo["posicao_segundos"]}
        return success({
            "personalizada": personalizada,
            "continuar": continuar,
            "recomendacoes": [
                {**por_id[r["id"]], "categoria_recomendacao": r["categoria"]}
                for r in recomendados if r["id"] in por_id
            ],
        })


@router.get("/api/atletas/me/historico")
def meu_historico(user: Athlete, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with connection() as conn:
        rows = conn.execute("""
            WITH ultimas_sessoes AS (
                SELECT DISTINCT ON (video_id) video_id, iniciada_em, concluido, posicao_segundos
                FROM sessoes_reproducao WHERE usuario_id = %s
                ORDER BY video_id, iniciada_em DESC, sessao_id DESC
            ),
            ordenadas AS (
                SELECT *, row_number() OVER (ORDER BY iniciada_em DESC, video_id) AS ordem
                FROM ultimas_sessoes
            )
            SELECT v.id, v.titulo, s.iniciada_em, s.concluido, s.posicao_segundos, s.ordem
            FROM ordenadas s JOIN videos v ON v.id = s.video_id
            WHERE v.situacao = 'publicado'
            ORDER BY s.ordem LIMIT 30
        """, (user["id"],)).fetchall()
    ultimo = rows[0] if rows and rows[0]["ordem"] == 1 and not rows[0]["concluido"] else None
    return success({"continuar": ultimo, "historico": rows})


@router.get("/api/atletas/me/avaliacoes", summary="Meu histórico de avaliações e comentários")
def minhas_avaliacoes(user: Athlete, response: Response):
    """Requisito 5 (avaliação do vídeo): o que o atleta avaliou e comentou, do mais recente ao mais antigo."""
    response.headers["Cache-Control"] = "no-store"
    with connection() as conn:
        avaliacoes = conn.execute("""
            SELECT a.video_id, v.titulo, a.gostou, a.data_atualizacao AS quando
            FROM avaliacoes a JOIN videos v ON v.id = a.video_id
            WHERE a.usuario_id = %s
            ORDER BY a.data_atualizacao DESC LIMIT 100
        """, (user["id"],)).fetchall()
        comentarios = conn.execute("""
            SELECT c.id, c.video_id, v.titulo, c.conteudo, c.data_criacao AS quando, a.gostou
            FROM comentarios c
            JOIN videos v ON v.id = c.video_id
            LEFT JOIN avaliacoes a ON a.video_id = c.video_id AND a.usuario_id = c.usuario_id
            WHERE c.usuario_id = %s
            ORDER BY c.data_criacao DESC LIMIT 100
        """, (user["id"],)).fetchall()
    return success({"avaliacoes": avaliacoes, "comentarios": comentarios})
