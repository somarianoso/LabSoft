from importlib import import_module
from unittest import TestCase
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from psycopg import OperationalError
from psycopg.errors import UndefinedTable

from backend.services.shared.migrate import SERVICES, SERVICES_DIR


class ServiceReadinessTest(TestCase):
    def setUp(self):
        self.connect = self.enterContext(patch("backend.services.shared.database.connect"))
        self.apps = {service: import_module(f"backend.services.{service}.main").app for service in SERVICES}
        self.client = TestClient(self.apps["catalogo"])
        self.conn = self.connect.return_value.__enter__.return_value

    def migrations(self, service):
        return {path.name for path in (SERVICES_DIR / service / "migrations").glob("*.sql")}

    def test_ready_aceita_as_migracoes_exigidas_e_registros_extras(self):
        for service, app in self.apps.items():
            with self.subTest(service=service), patch.dict("os.environ", {"DB_SCHEMA": f"teste_{service}"}):
                self.conn.execute.return_value = [
                    {"nome": name} for name in self.migrations(service) | {"registro_extra.sql"}
                ]
                response = TestClient(app).get("/ready")
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json()["data"], {"status": "ready", "service": service})
                self.assertEqual(response.headers["Cache-Control"], "no-store")
                self.connect.assert_called_with(f"teste_{service}", connect_timeout=2)

    def test_ready_recusa_migracao_pendente_ou_tabela_ausente(self):
        applied = sorted(self.migrations("catalogo"))[:-1]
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
