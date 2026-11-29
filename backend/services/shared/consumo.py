import logging
from datetime import datetime
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException

from backend.services.shared.auth import require_service
from backend.services.shared.database import connect, resolve_schema

log = logging.getLogger("wellflix.consumo")
LIMITE_HISTORICO = 100


def registrar(servico, cliente_id, metodo, operacao, duracao_ms):
    try:
        with connect(resolve_schema(servico), connect_timeout=2) as conn:
            conn.execute("SET LOCAL statement_timeout = '2s'")
            conn.execute(
                "INSERT INTO consumo_cliente (usuario_id, metodo, operacao, duracao_ms) VALUES (%s, %s, %s, %s)",
                (cliente_id, metodo, operacao, duracao_ms),
            )
    except Exception as error:
        log.warning("Falha ao registrar consumo de %s: %s", servico, type(error).__name__)


def consultar(conn, cliente_id, inicio, fim):
    linhas = conn.execute("""
        WITH eventos AS (
            SELECT id, ocorrido_em, metodo, operacao, duracao_ms
            FROM consumo_cliente
            WHERE usuario_id = %s AND ocorrido_em >= %s AND ocorrido_em < %s
        ),
        ultimos AS (
            SELECT * FROM eventos ORDER BY ocorrido_em DESC, id DESC LIMIT %s
        )
        SELECT (SELECT count(*) FROM eventos) AS requisicoes,
               (SELECT COALESCE(sum(duracao_ms), 0)::bigint FROM eventos) AS duracao_ms,
               COALESCE(json_agg(ultimos ORDER BY ocorrido_em DESC, id DESC), '[]'::json) AS historico
        FROM ultimos
    """, (cliente_id, inicio, fim, LIMITE_HISTORICO)).fetchone()
    return linhas


def instalar_consulta_interna(app: FastAPI, servico: str):
    @app.get("/internal/consumo/{cliente_id}", include_in_schema=False)
    def consumo_cliente(cliente_id: UUID, inicio: datetime, fim: datetime, origem: str = Depends(require_service)):
        if origem != "identidade":
            raise HTTPException(403, detail={"code": "FORBIDDEN", "message": "Acesso restrito ao serviço de Identidade."})
        with connect(resolve_schema(servico), connect_timeout=2) as conn:
            return {"data": consultar(conn, cliente_id, inicio, fim)}
