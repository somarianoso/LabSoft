from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from backend.services.shared.auth import require_role
from backend.services.shared.config import success
from backend.services.shared.database import connection_factory

router = APIRouter(tags=["atividade"])
connection = connection_factory("catalogo")
Athlete = Annotated[dict, Depends(require_role("atleta"))]


class PlaybackRequest(BaseModel):
    id: UUID


@router.post("/api/videos/{video_id}/reproducoes")
def register_playback(video_id: UUID, body: PlaybackRequest, user: Athlete):
    with connection() as conn, conn.cursor() as cur:
        cur.execute("""
            INSERT INTO reproducoes(usuario_id, id, video_id, processamento_ms, reais_por_segundo)
            SELECT %s, %s, id, EXTRACT(EPOCH FROM clock_timestamp() - statement_timestamp()) * 1000, 0.001
            FROM videos WHERE id = %s AND situacao = 'publicado'
            ON CONFLICT (usuario_id, id) DO NOTHING
        """, (user["id"], body.id, video_id))
        if not cur.rowcount:
            cur.execute("SELECT video_id FROM reproducoes WHERE usuario_id = %s AND id = %s", (user["id"], body.id))
            previous = cur.fetchone()
            if not previous:
                raise HTTPException(404, detail={"code": "VIDEO_NOT_FOUND", "message": "Vídeo publicado não encontrado."})
            if previous["video_id"] != video_id:
                raise HTTPException(409, detail={"code": "PLAYBACK_CONFLICT", "message": "Identificador de reprodução já utilizado."})
    return success({"id": body.id})


def latest_ratings(cur, user_id):
    cur.execute("""
        SELECT id, titulo, gostou, instante FROM historico_avaliacoes
        WHERE usuario_id = %s ORDER BY instante DESC, id DESC LIMIT 100
    """, (user_id,))
    return cur.fetchall()


@router.get("/api/avaliacoes/me")
def rating_history(user: Athlete):
    with connection() as conn, conn.cursor() as cur:
        return success(latest_ratings(cur, user["id"]))


@router.get("/api/atividade/me")
def activity(user: Athlete):
    with connection() as conn, conn.cursor() as cur:
        cur.execute("""
            SELECT v.id, v.titulo, count(*) AS vezes, max(r.inicio) AS ultimo
            FROM reproducoes r JOIN videos v ON v.id = r.video_id
            WHERE usuario_id = %s AND v.situacao = 'publicado'
            GROUP BY v.id ORDER BY vezes DESC, ultimo DESC, v.id
        """, (user["id"],))
        videos = cur.fetchall()
        ultimo = max(videos, key=lambda row: row["ultimo"], default=None)
        cur.execute("""
            SELECT coalesce(sum(processamento_ms), 0) AS ms,
                   coalesce(sum(processamento_ms * reais_por_segundo / 1000), 0) AS custo
            FROM reproducoes WHERE usuario_id = %s
        """, (user["id"],))
        consumo = cur.fetchone()
        cur.execute("""
            WITH preferencias AS (
                SELECT cv.categoria_id, count(*) AS usos
                FROM reproducoes r JOIN categorias_video cv ON cv.video_id = r.video_id
                WHERE r.usuario_id = %s GROUP BY cv.categoria_id
            )
            SELECT v.id, v.titulo FROM videos v
            JOIN categorias_video cv ON cv.video_id = v.id
            JOIN preferencias p ON p.categoria_id = cv.categoria_id
            WHERE v.situacao = 'publicado' AND NOT EXISTS (
                SELECT 1 FROM reproducoes r WHERE r.usuario_id = %s AND r.video_id = v.id
            )
            GROUP BY v.id ORDER BY sum(p.usos) DESC, v.data_publicacao DESC, v.id LIMIT 5
        """, (user["id"], user["id"]))
        sugestoes = cur.fetchall()
        return success({"videos": videos, "ultimo": ultimo, "sugestoes": sugestoes, "consumo": consumo, "avaliacoes": latest_ratings(cur, user["id"])})
