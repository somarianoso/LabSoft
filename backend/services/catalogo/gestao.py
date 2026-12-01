"""Gestão do banco de vídeos pelo moderador (requisito 7: importação e exportação).

- Exportar: todos os vídeos, em qualquer situação, em CSV ou JSON.
- Importar: lista de vídeos (o frontend lê CSV ou JSON). Com ``id`` existente,
  atualiza título, descrição e duração e ACRESCENTA categorias; sem ``id``, cria
  o vídeo como "aguardando_revisao" (passa pela moderação). Nunca apaga nada:
  categorias que não vierem na planilha continuam no vídeo.
"""

import csv
import io
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

from backend.services.shared.auth import require_role
from backend.services.shared.config import success
from backend.services.shared.database import connection_factory

router = APIRouter(prefix="/api/gestao/videos")
connection = connection_factory("catalogo")
Moderator = Annotated[dict, Depends(require_role("moderador"))]
CAMPOS = ["id", "titulo", "descricao", "situacao", "duracao_segundos", "url_conteudo", "profissional_id",
          "profissional", "categorias", "aprovacao_percentual", "total_avaliacoes", "total_comentarios",
          "arquivo_no_banco", "data_criacao", "data_publicacao"]


def _videos(cur) -> list[dict]:
    cur.execute("""
        SELECT v.id, v.titulo, COALESCE(v.descricao, '') AS descricao, v.situacao, v.duracao_segundos,
               v.url_conteudo, v.profissional_id, u.nome_completo AS profissional,
               COALESCE((SELECT string_agg(c.nome, '; ' ORDER BY c.nome) FROM categorias_video cv
                         JOIN categorias c ON c.id = cv.categoria_id WHERE cv.video_id = v.id), '') AS categorias,
               (SELECT round(100 * avg(CASE WHEN a.gostou THEN 1 ELSE 0 END))::int FROM avaliacoes a WHERE a.video_id = v.id) AS aprovacao_percentual,
               (SELECT count(*) FROM avaliacoes a WHERE a.video_id = v.id)::int AS total_avaliacoes,
               (SELECT count(*) FROM comentarios c WHERE c.video_id = v.id)::int AS total_comentarios,
               EXISTS (SELECT 1 FROM video_arquivos f WHERE f.video_id = v.id) AS arquivo_no_banco,
               v.data_criacao, v.data_publicacao
        FROM videos v LEFT JOIN usuarios_replica u ON u.id = v.profissional_id
        ORDER BY v.data_criacao DESC, v.id
    """)
    return cur.fetchall()


@router.get("/exportar", summary="Exportar o banco de vídeos (CSV ou JSON)")
def exportar(user: Moderator, formato: Literal["csv", "json"] = Query(default="csv")):
    with connection() as conn, conn.cursor() as cur:
        linhas = _videos(cur)
    if formato == "json":
        return success(linhas)
    saida = io.StringIO()
    escritor = csv.DictWriter(saida, fieldnames=CAMPOS, extrasaction="ignore")
    escritor.writeheader()
    for linha in linhas:
        escritor.writerow({k: ("" if v is None else v) for k, v in linha.items()})
    return Response(
        content="﻿" + saida.getvalue(),  # BOM: o Excel abre os acentos corretamente
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="wellflix-videos.csv"', "Cache-Control": "no-store"},
    )


class ImportRequest(BaseModel):
    videos: list[dict[str, Any]] = Field(min_length=1, max_length=500)


def _texto(valor) -> str:
    return "" if valor is None else str(valor).strip()


def _categorias(cur, valor) -> list[UUID]:
    nomes = valor if isinstance(valor, list) else [n for n in _texto(valor).replace(",", ";").split(";")]
    ids = []
    for nome in dict.fromkeys(_texto(n) for n in nomes):
        if not nome:
            continue
        if len(nome) > 100:
            raise ValueError(f"categoria '{nome[:20]}…' com mais de 100 caracteres")
        cur.execute(
            "INSERT INTO categorias (nome) VALUES (%s) ON CONFLICT (nome) DO UPDATE SET nome = EXCLUDED.nome RETURNING id",
            (nome,),
        )
        ids.append(cur.fetchone()["id"])
    return ids


@router.post("/importar", summary="Importar vídeos (só acrescenta ou atualiza)")
def importar(body: ImportRequest, user: Moderator):
    criados, atualizados, erros = [], [], []
    with connection() as conn:
        for linha, item in enumerate(body.videos, start=2):  # linha 1 é o cabeçalho do CSV
            try:
                with conn.transaction(), conn.cursor() as cur:
                    titulo = _texto(item.get("titulo"))
                    descricao = _texto(item.get("descricao"))
                    duracao = _texto(item.get("duracao_segundos"))
                    if duracao and (not duracao.isdigit() or int(duracao) <= 0):
                        raise ValueError("duracao_segundos deve ser um número inteiro positivo")
                    if len(titulo) > 200:
                        raise ValueError("título com mais de 200 caracteres")
                    categorias = _categorias(cur, item.get("categorias"))
                    video_id = _texto(item.get("id"))
                    if video_id:
                        cur.execute("""
                            UPDATE videos SET titulo = COALESCE(NULLIF(%s, ''), titulo),
                                descricao = COALESCE(NULLIF(%s, ''), descricao),
                                duracao_segundos = COALESCE(%s, duracao_segundos)
                            WHERE id = %s RETURNING id
                        """, (titulo, descricao, int(duracao) if duracao else None, UUID(video_id)))
                        if not cur.fetchone():
                            raise ValueError("id não encontrado no banco de vídeos")
                        destino = atualizados
                    else:
                        url = _texto(item.get("url_conteudo"))
                        profissional = _texto(item.get("profissional_id"))
                        if not titulo or not duracao or not url.startswith(("https://", "http://")) or not profissional:
                            raise ValueError("vídeo novo precisa de titulo, duracao_segundos, url_conteudo (http/https) e profissional_id")
                        video_id = str(uuid4())
                        cur.execute(
                            "INSERT INTO videos (id, profissional_id, titulo, descricao, duracao_segundos, url_conteudo, situacao) "
                            "VALUES (%s, %s, %s, %s, %s, %s, 'aguardando_revisao')",
                            (video_id, UUID(profissional), titulo, descricao, int(duracao), url),
                        )
                        destino = criados
                    cur.executemany(
                        "INSERT INTO categorias_video (video_id, categoria_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                        [(video_id, categoria) for categoria in categorias],
                    )
                    destino.append(video_id)
            except (ValueError, TypeError) as erro:
                erros.append({"linha": linha, "motivo": str(erro) or "valor inválido"})
            except Exception:
                erros.append({"linha": linha, "motivo": "não foi possível gravar esta linha"})
    return success({"criados": len(criados), "atualizados": len(atualizados), "erros": erros})
