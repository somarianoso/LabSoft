import os

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from psycopg import Error as DatabaseError
from psycopg.errors import UndefinedTable

load_dotenv()


def configure_app(app: FastAPI, service: str) -> None:
    from backend.services.shared import database, observabilidade
    from backend.services.shared.migrate import SERVICES_DIR, migrate_on_startup
    from backend.services.shared.consumo import instalar_consulta_interna

    observabilidade.instalar(app, service)
    if service != "identidade":
        instalar_consulta_interna(app, service)
    # Primeiro handler de startup: o banco do serviço é migrado antes de o
    # relay/consumidor de eventos começarem.
    app.router.add_event_handler("startup", lambda: migrate_on_startup(service))
    required_migrations = {path.name for path in (SERVICES_DIR / service / "migrations").glob("*.sql")}

    @app.get("/ready", tags=["operacional"], summary="Verificar banco e migrações do serviço")
    def readiness(response: Response):
        headers = {"Cache-Control": "no-store"}
        try:
            with database.connect(database.resolve_schema(service), connect_timeout=2) as conn:
                conn.execute("SET LOCAL statement_timeout = '1s'")
                applied = {row["nome"] for row in conn.execute("SELECT nome FROM schema_migrations")}
        except UndefinedTable:
            applied = set()
        except (DatabaseError, RuntimeError):
            raise HTTPException(503, headers=headers, detail={
                "code": "BANCO_INDISPONIVEL", "message": "Não foi possível consultar o banco do serviço.",
            })
        if not required_migrations <= applied:
            raise HTTPException(503, headers=headers, detail={
                "code": "MIGRACOES_PENDENTES", "message": "Há migrações pendentes no serviço.",
            })
        response.headers.update(headers)
        return success({"status": "ready", "service": service})

    @app.get("/", include_in_schema=False)
    def service_info():
        return success({
            "status": "ok",
            "service": app.title,
            "health": "/health",
            "ready": "/ready",
            "docs": "/docs",
        })

    origins = [
        origin.strip()
        for origin in os.getenv("FRONTEND_ORIGIN", "").split(",")
        if origin.strip()
    ]
    if origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
            allow_credentials=False,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
            expose_headers=["X-Request-ID"],
        )


def success(data):
    return {"data": data}
