import base64
import os
import secrets
import unittest
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import httpx
import psycopg
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from backend.services.identidade import cobranca
from backend.services.shared.auth import issue_token
from backend.services.shared.errors import install_error_handlers


ENV_TESTE = {
    "AUTH_TOKEN_SECRET": "segredo-de-teste-com-mais-de-32-bytes!!",
    "RENDER_EXTERNAL_HOSTNAME": cobranca.HOST_IDENTIDADE_PRODUCAO,
}
ROTA_ENVIO = "/api/consumo/me/fatura/email?mes=2024-12"
ROTA_RESGATE = "/api/consumo/fatura/email/resgatar"
REDIRECIONAMENTO = "https://script.googleusercontent.com/macros/echo?teste=1"


@unittest.skipUnless(os.getenv("WELLFLIX_TEST_DATABASE_URL"), "Requer banco de teste PostgreSQL")
class FaturasAppsScriptTest(unittest.TestCase):
    def setUp(self):
        dsn = os.environ["WELLFLIX_TEST_DATABASE_URL"]
        schema = "teste_faturas_" + uuid4().hex
        with psycopg.connect(dsn) as conn:
            conn.execute(f"CREATE SCHEMA {schema}")
        self.addCleanup(self._remover_schema, dsn, schema)
        self.connection = partial(psycopg.connect, dsn, row_factory=dict_row, options=f"-c search_path={schema}")
        self.usuario_id = uuid4()
        self.email = "atleta@example.test"
        migrations = Path(cobranca.__file__).parent / "migrations"
        with self.connection() as conn:
            for migration in ("001_identidade.sql", "008_faturas_email.sql"):
                conn.execute((migrations / migration).read_text(encoding="utf-8"))
            conn.execute(
                "INSERT INTO usuarios (id, nome_completo, email, cpf, hash_senha) VALUES (%s, %s, %s, %s, %s)",
                (self.usuario_id, "Bia", self.email, "00000000000", "demonstrativo"),
            )
        self.enterContext(patch.dict(os.environ, ENV_TESTE))
        self.enterContext(patch.object(cobranca, "connection", self.connection))
        self.enterContext(patch.object(cobranca.clients, "call", return_value={
            "nome_plano": "Básico", "preco_mensal_centavos": 2900,
        }))
        app = FastAPI()
        app.include_router(cobranca.router)
        install_error_handlers(app)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        token = issue_token(str(self.usuario_id), ["atleta"], "atleta")
        self.headers = {"Authorization": f"Bearer {token}"}

    @staticmethod
    def _remover_schema(dsn, schema):
        with psycopg.connect(dsn) as conn:
            conn.execute(f"DROP SCHEMA {schema} CASCADE")

    def test_envio_resgata_apenas_uma_vez_e_usa_o_email_da_conta(self):
        def chamar_script(url, *, json, timeout):
            self.assertEqual(url, cobranca.URL_APPS_SCRIPT_EMAIL)
            self.assertEqual(set(json), {"solicitacao"})
            with ThreadPoolExecutor(max_workers=2) as executor:
                tentativas = list(executor.map(lambda _: self.client.post(ROTA_RESGATE, json=json), range(2)))
            self.assertEqual(sorted(resposta.status_code for resposta in tentativas), [200, 404])
            resgate = next(resposta for resposta in tentativas if resposta.status_code == 200)
            self.assertEqual(resgate.headers["Cache-Control"], "no-store")
            conteudo = resgate.json()["data"]
            self.assertEqual(conteudo["email"], self.email)
            self.assertIn("NÃO PAGAR", conteudo["assunto"])
            self.assertIn("NÃO PAGUE", conteudo["texto"])
            self.assertIn("Mensalidade do plano Básico", conteudo["texto"])
            self.assertIn("R$ 29,00", conteudo["texto"])
            self.assertIn("540529.00", conteudo["texto"])
            self.assertTrue(base64.b64decode(conteudo["qr_png_base64"]).startswith(b"\x89PNG"))
            return httpx.Response(302, headers={"Location": REDIRECIONAMENTO})

        resposta_google = httpx.Response(200, json={"ok": True}, request=httpx.Request("GET", REDIRECIONAMENTO))
        with patch.object(cobranca.httpx, "post", side_effect=chamar_script) as script, \
                patch.object(cobranca.httpx, "get", return_value=resposta_google) as ler_confirmacao:
            resposta = self.client.post(ROTA_ENVIO, headers=self.headers, json={"email": "outra-pessoa@example.test"})
            self.assertEqual(resposta.status_code, 200, resposta.text)
            self.assertEqual(resposta.json()["data"], {"enviado_para": self.email, "mes": "2024-12"})
            repetida = self.client.post(ROTA_ENVIO, headers=self.headers)
            self.assertEqual(repetida.status_code, 429)
            script.assert_called_once()
            ler_confirmacao.assert_called_once_with(REDIRECIONAMENTO, timeout=15)
        with self.connection() as conn:
            self.assertIsNone(conn.execute("SELECT dados FROM faturas_email").fetchone()["dados"])

    def test_resgate_recusa_codigo_expirado_ou_forjado(self):
        codigo = secrets.token_urlsafe(32)
        with self.connection() as conn:
            conn.execute(
                "INSERT INTO faturas_email VALUES (%s, %s, clock_timestamp() - interval '1 second', %s)",
                (self.usuario_id, sha256(codigo.encode("ascii")).digest(), Jsonb({"email": self.email})),
            )
        for invalido in (codigo, secrets.token_urlsafe(32)):
            resposta = self.client.post(ROTA_RESGATE, json={"solicitacao": invalido})
            self.assertEqual(resposta.status_code, 404)
            self.assertNotIn(self.email, resposta.text)

    def test_sem_resgate_nao_informa_sucesso_e_limpa_o_pedido(self):
        request = httpx.Request("POST", cobranca.URL_APPS_SCRIPT_EMAIL)
        for resposta_google in (
            httpx.Response(200, json={"ok": True}, request=request),
            httpx.Response(200, json={"ok": False}, request=request),
            httpx.Response(302, headers={"Location": "https://example.test/redirect"}, request=request),
        ):
            with self.subTest(resposta=resposta_google), patch.object(cobranca.httpx, "post", return_value=resposta_google):
                resposta = self.client.post(ROTA_ENVIO, headers=self.headers)
                self.assertEqual(resposta.status_code, 502)
            with self.connection() as conn:
                self.assertIsNone(conn.execute("SELECT 1 FROM faturas_email").fetchone())
