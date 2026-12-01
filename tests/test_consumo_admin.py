import os
import time
import unittest
from contextlib import nullcontext
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import psycopg
from fastapi import Depends, FastAPI, HTTPException
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from backend.services.identidade import administracao
from backend.services.shared import consumo, observabilidade
from backend.services.shared.auth import current_user, issue_service_token, issue_token


class AcessoAdminTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"AUTH_TOKEN_SECRET": "segredo-apenas-de-teste-" * 2}))
        app = FastAPI()
        app.include_router(administracao.router)
        consumo.instalar_consulta_interna(app, "catalogo")
        self.client = self.enterContext(TestClient(app))

    def test_rotas_administrativas_negam_outros_papeis(self):
        for url in ("/api/admin/clientes", f"/api/admin/clientes/{uuid4()}/consumo"):
            self.assertEqual(self.client.get(url).status_code, 401)
            for role in ("atleta", "profissional", "administrador"):
                jwt = issue_token(str(uuid4()), [role], role)
                self.assertEqual(self.client.get(url, headers={"Authorization": f"Bearer {jwt}"}).status_code, 403)

    def test_moderador_acessa_rotas_de_consumo(self):
        token = issue_token(str(uuid4()), ["moderador"], "moderador")
        headers = {"Authorization": f"Bearer {token}"}
        with patch.object(administracao, "connection") as connection:
            cursor = connection.return_value.__enter__.return_value.execute.return_value
            cursor.fetchall.return_value = []
            cursor.fetchone.return_value = None
            self.assertEqual(self.client.get("/api/admin/clientes", headers=headers).status_code, 200)
            self.assertEqual(
                self.client.get(f"/api/admin/clientes/{uuid4()}/consumo", headers=headers).status_code, 404,
            )

    def test_rota_interna_exige_token_de_identidade(self):
        url = f"/internal/consumo/{uuid4()}?inicio=2026-11-01T00:00:00Z&fim=2026-11-28T00:00:00Z"
        token = issue_token(str(uuid4()), ["moderador"], "moderador")
        self.assertEqual(self.client.get(url, headers={"Authorization": f"Bearer {token}"}).status_code, 401)
        token = issue_service_token("conta")
        self.assertEqual(self.client.get(url, headers={"Authorization": f"Bearer {token}"}).status_code, 403)


@unittest.skipUnless(os.getenv("WELLFLIX_TEST_DATABASE_URL"), "Requer banco de teste PostgreSQL")
class ConsumoTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"AUTH_TOKEN_SECRET": "segredo-apenas-de-teste-" * 2}))
        conn = psycopg.connect(os.environ["WELLFLIX_TEST_DATABASE_URL"], row_factory=dict_row)
        self.addCleanup(conn.close)
        self.addCleanup(conn.rollback)
        schema = "teste_consumo_" + uuid4().hex
        conn.execute(f"CREATE SCHEMA {schema}")
        conn.execute(f"SET LOCAL search_path TO {schema}")
        migrations = Path(administracao.__file__).parent / "migrations"
        for migration in sorted(migrations.glob("*.sql")):
            conn.execute(migration.read_text(encoding="utf-8"))
        self.conn = conn
        self.enterContext(patch.object(administracao, "connection", lambda: nullcontext(conn)))
        self.enterContext(patch.object(consumo, "pooled", lambda *args, **kwargs: nullcontext(conn)))
        app = FastAPI()
        app.include_router(administracao.router)
        observabilidade.instalar(app, "identidade")

        @app.get("/api/teste/{item_id}")
        def atividade(item_id: str, user=Depends(current_user)):
            return {"item": item_id}

        self.client = self.enterContext(TestClient(app))
        self.athlete = self.account("atleta", "Ana Cliente", "00000000001")
        self.moderator = self.account("moderador", "Moderador", "00000000002")

    def account(self, role, name, cpf):
        uid = self.conn.execute("""
            INSERT INTO usuarios (nome_completo, email, cpf, hash_senha)
            VALUES (%s, %s, %s, 'teste') RETURNING id
        """, (name, f"{cpf}@wellflix.test", cpf)).fetchone()["id"]
        self.conn.execute("INSERT INTO papeis_usuario (usuario_id, papel) VALUES (%s, %s)", (uid, role))
        return uid

    def registros(self):
        # O consumo é gravado em segundo plano, depois da resposta.
        for _ in range(40):
            rows = self.conn.execute("SELECT usuario_id, operacao FROM consumo_cliente").fetchall()
            if rows:
                return rows
            time.sleep(0.05)
        return []

    def headers(self, uid, role):
        return {"Authorization": f"Bearer {issue_token(str(uid), [role], role)}"}

    def test_registra_atividade_e_calcula_total_parcial(self):
        self.assertEqual(self.client.get("/api/teste/dado-privado", headers=self.headers(self.athlete, "atleta")).status_code, 200)
        rows = self.registros()
        self.assertEqual(rows, [{"usuario_id": self.athlete, "operacao": "/api/teste/{item_id}"}])
        self.conn.execute("UPDATE consumo_cliente SET duracao_ms = 120000")
        self.conn.execute("""
            INSERT INTO consumo_cliente (usuario_id, metodo, operacao, duracao_ms, ocorrido_em)
            VALUES (%s, 'GET', '/api/antiga', 2000, now() - interval '60 days')
        """, (self.athlete,))
        headers = self.headers(self.moderator, "moderador")
        clientes = self.client.get("/api/admin/clientes?busca=Ana", headers=headers)
        self.assertEqual([r["id"] for r in clientes.json()["data"]], [str(self.athlete)])
        with patch.object(administracao.clients, "call", side_effect=HTTPException(503)):
            resposta = self.client.get(f"/api/admin/clientes/{self.athlete}/consumo?dias=30", headers=headers)
        self.assertEqual(resposta.status_code, 200, resposta.text)
        self.assertEqual(resposta.headers["Cache-Control"], "no-store")
        report = resposta.json()["data"]
        self.assertEqual(report["resumo"][0]["custo_microrreais"], 1_200_000)
        self.assertEqual(report["resumo"][0]["requisicoes"], 1)
        self.assertEqual(len(report["historico"]), 1)
        self.assertEqual(report["servicos_indisponiveis"], ["conta", "profissionais", "catalogo"])
