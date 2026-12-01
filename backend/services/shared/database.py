"""Conexão com o banco de dados de cada microsserviço.

Cada serviço é dono de um schema próprio (``identidade``, ``conta``,
``profissionais``, ``catalogo``). A conexão fixa o ``search_path`` nesse
schema, então as consultas de um serviço não enxergam as tabelas dos outros:
dados de outro serviço só podem ser obtidos pela API dele.
"""

import os
import re
import threading
import time
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row

from backend.services.shared.observabilidade import metodo_requisicao, request_id

_SCHEMA_NAME = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


def resolve_schema(default_schema: str) -> str:
    schema = os.getenv("DB_SCHEMA", default_schema).strip()
    if not _SCHEMA_NAME.fullmatch(schema):
        raise RuntimeError("DB_SCHEMA inválido.")
    return schema


_CORRELACAO = re.compile(r"^[A-Za-z0-9-]{1,36}$")


def connect(schema: str, **kwargs) -> psycopg.Connection:
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL não configurada.")
    options = f"-c search_path={schema}"
    # O id da requisição em andamento vai para a sessão do PostgreSQL; os
    # eventos gravados no outbox nessa sessão o herdam (coluna "correlacao"),
    # e assim a mesma ação aparece nos logs de quem publica e de quem consome.
    rid = request_id.get()
    if _CORRELACAO.fullmatch(rid):
        options += f" -c wellflix.correlacao={rid}"
    return psycopg.connect(database_url, row_factory=dict_row, options=options, **kwargs)


_pools: dict[str, "ConnectionPool"] = {}
_ultimo_uso: dict[int, float] = {}


def _checar_se_parada(conn) -> None:
    """Só faz o "ping" em conexões paradas há mais de 30 s (cada ida ao banco custa caro)."""
    if time.monotonic() - _ultimo_uso.get(id(conn), 0) > 30:
        conn.execute("")
_pools_lock = threading.Lock()


def _pool(schema: str):
    """Pool de conexões por schema.

    No Render, abrir uma conexão com o PostgreSQL custa ~2 s; reaproveitar
    conexões abertas tira esse custo de cada requisição. Ajuste com
    DB_POOL_MAX (padrão 4 conexões por serviço) e DB_POOL_MIN (padrão 1).
    """
    pool = _pools.get(schema)
    if pool is not None:
        return pool
    from psycopg_pool import ConnectionPool

    with _pools_lock:
        if schema not in _pools:
            database_url = os.getenv("DATABASE_URL")
            if not database_url:
                raise RuntimeError("DATABASE_URL não configurada.")
            _pools[schema] = ConnectionPool(
                database_url,
                kwargs={"row_factory": dict_row, "options": f"-c search_path={schema}"},
                min_size=int(os.getenv("DB_POOL_MIN", "1")),
                max_size=int(os.getenv("DB_POOL_MAX", "4")),
                max_idle=300,
                max_lifetime=1800,
                check=_checar_se_parada,  # descarta conexões que o servidor fechou
                name=f"wellflix-{schema}",
                open=True,
            )
        return _pools[schema]


@contextmanager
def pooled(schema: str):
    """Conexão do pool, numa transação (commit no fim, rollback em erro)."""
    with _pool(schema).connection() as conn:
        rid = request_id.get()
        if _CORRELACAO.fullmatch(rid) and metodo_requisicao.get() not in ("GET", "HEAD"):
            # vale só para esta transação (o outbox lê com current_setting); leituras não gravam eventos
            conn.execute("SELECT set_config('wellflix.correlacao', %s, true)", (rid,))
        try:
            yield conn
        finally:
            _ultimo_uso[id(conn)] = time.monotonic()


def connection_factory(default_schema: str):
    """Cria o gerenciador ``connection()`` de um serviço, preso ao schema dele."""
    schema = resolve_schema(default_schema)

    @contextmanager
    def connection():
        with pooled(schema) as conn:
            yield conn

    return connection
