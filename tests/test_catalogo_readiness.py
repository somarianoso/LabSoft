from unittest import TestCase
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from psycopg import OperationalError
from psycopg.errors import UndefinedTable

from backend.services.catalogo import main


class CatalogoReadinessTest(TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        self.connect = self.enterContext(patch.object(main, "connect"))
        self.conn = self.connect.return_value.__enter__.return_value

    def test_ready_aceita_as_migracoes_exigidas_e_registros_extras(self):
        self.conn.execute.return_value = [
            {"nome": name} for name in main.REQUIRED_MIGRATIONS | {"registro_extra.sql"}
        ]
        response = self.client.get("/ready")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["data"]["status"], "ready")
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(self.connect.call_args.kwargs["connect_timeout"], 2)

    def test_ready_recusa_migracao_pendente_ou_tabela_ausente(self):
        applied = sorted(main.REQUIRED_MIGRATIONS)[:-1]
        for result in ([{"nome": name} for name in applied], UndefinedTable()):
            with self.subTest(result=result):
                self.conn.execute = MagicMock(side_effect=[None, result])
                response = self.client.get("/ready")
                self.assertEqual(response.status_code, 503)
                self.assertEqual(response.json()["error"]["code"], "MIGRACOES_PENDENTES")

    def test_ready_recusa_banco_indisponivel_e_health_responde(self):
        self.connect.side_effect = OperationalError("detalhes da conexão")
        response = self.client.get("/ready")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["error"]["code"], "BANCO_INDISPONIVEL")
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertNotIn("detalhes da conexão", response.text)
        self.assertEqual(self.client.get("/health").status_code, 200)
