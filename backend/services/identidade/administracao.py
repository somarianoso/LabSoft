from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from backend.services.shared import clients, consumo
from backend.services.shared.auth import require_role
from backend.services.shared.config import success
from backend.services.shared.database import connection_factory

router = APIRouter(prefix="/api/admin")
connection = connection_factory("identidade")
Moderador = Annotated[dict, Depends(require_role("moderador"))]
SERVICOS = ("identidade", "conta", "profissionais", "catalogo")
TARIFA_MICRORREAIS_POR_MS = 10


@router.get("/clientes")
def clientes(user: Moderador, response: Response, busca: Annotated[str, Query(max_length=120)] = ""):
    response.headers["Cache-Control"] = "no-store"
    with connection() as conn:
        rows = conn.execute("""
            SELECT u.id, u.nome_completo, u.email FROM usuarios u
            WHERE EXISTS (SELECT 1 FROM papeis_usuario p WHERE p.usuario_id = u.id
                          AND p.papel IN ('atleta', 'profissional'))
              AND (strpos(lower(u.nome_completo), lower(%s)) > 0 OR strpos(lower(u.email), lower(%s)) > 0)
            ORDER BY u.nome_completo, u.id LIMIT 30
        """, (busca.strip() or "", busca.strip() or "")).fetchall()
    return success(rows)


def carregar_consumo(servico, cliente_id, inicio, fim):
    if servico == "identidade":
        with connection() as conn:
            return consumo.consultar(conn, cliente_id, inicio, fim)
    try:
        return clients.call(servico, "GET", f"/internal/consumo/{cliente_id}", caller="identidade",
                            params={"inicio": inicio.isoformat(), "fim": fim.isoformat()})
    except HTTPException:
        return None


@router.get("/clientes/{cliente_id}/consumo")
def historico(cliente_id: UUID, user: Moderador, response: Response, dias: Literal["7", "30", "90"] = "30"):
    response.headers["Cache-Control"] = "no-store"
    with connection() as conn:
        existe = conn.execute("""
            SELECT 1 FROM papeis_usuario WHERE usuario_id = %s AND papel IN ('atleta', 'profissional')
        """, (cliente_id,)).fetchone()
    if not existe:
        raise HTTPException(404, detail={"code": "CLIENT_NOT_FOUND", "message": "Cliente não encontrado."})

    fim = datetime.now(timezone.utc)
    inicio = fim - timedelta(days=int(dias))
    with ThreadPoolExecutor(max_workers=len(SERVICOS) - 1) as executor:
        remotos = {s: executor.submit(carregar_consumo, s, cliente_id, inicio, fim) for s in SERVICOS[1:]}
        resultados = {"identidade": carregar_consumo("identidade", cliente_id, inicio, fim)}
        resultados.update({s: tarefa.result() for s, tarefa in remotos.items()})
    resumo, eventos, indisponiveis = [], [], []
    for servico, dados in resultados.items():
        if dados is None:
            indisponiveis.append(servico)
            continue
        resumo.append({
            "servico": servico, "requisicoes": dados["requisicoes"], "duracao_ms": dados["duracao_ms"],
            "custo_microrreais": dados["duracao_ms"] * TARIFA_MICRORREAIS_POR_MS,
        })
        eventos.extend({**item, "servico": servico} for item in dados["historico"])
    eventos.sort(key=lambda item: datetime.fromisoformat(item["ocorrido_em"]), reverse=True)
    return success({
        "inicio": inicio, "fim": fim, "tarifa_reais_por_segundo": TARIFA_MICRORREAIS_POR_MS / 1000,
        "resumo": resumo, "historico": eventos[:consumo.LIMITE_HISTORICO], "servicos_indisponiveis": indisponiveis,
    })
