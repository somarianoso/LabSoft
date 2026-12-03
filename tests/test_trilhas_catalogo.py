import os
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from backend.services.conta import main
from backend.services.shared import auth


@unittest.skipUnless(os.getenv("WELLFLIX_TEST_DATABASE_URL"), "Requer banco de teste PostgreSQL")
class TrilhasCatalogoTest(unittest.TestCase):
    def test_inclui_publicado_sem_replica_e_recusa_video_arquivado(self):
        with psycopg.connect(os.environ["WELLFLIX_TEST_DATABASE_URL"], row_factory=dict_row) as conn:
            schema = "teste_trilhas_" + uuid4().hex
            conn.execute(f"CREATE SCHEMA {schema}")
            conn.execute(f"SET LOCAL search_path TO {schema}")
            for migration in sorted((Path(main.__file__).parent / "migrations").glob("*.sql")):
                conn.execute(migration.read_text(encoding="utf-8"))

            @contextmanager
            def connection():
                with conn.transaction():
                    yield conn

            atleta, primeiro, segundo, arquivado = [str(uuid4()) for _ in range(4)]
            situations = {primeiro: "publicado", segundo: "publicado", arquivado: "arquivado"}

            def catalogo(service, method, path, **kwargs):
                self.assertEqual((service, method, kwargs["caller"]), ("catalogo", "GET", "conta"))
                return {"situacao": situations[path.rsplit("/", 1)[1]]}

            with (
                patch.object(main, "connection", connection),
                patch.object(main.clients, "call", side_effect=catalogo),
                patch.dict(os.environ, {"AUTH_TOKEN_SECRET": "segredo-de-teste-com-mais-de-32-bytes!!"}),
            ):
                client = TestClient(main.app)
                headers = {"Authorization": f"Bearer {auth.issue_token(atleta, ['atleta'], 'atleta', 'Ana')}"}
                invalid = client.post("/api/trilhas", headers=headers, json={"nome": "Inválida", "video_id": arquivado})
                self.assertEqual(invalid.status_code, 409)
                self.assertEqual(client.get("/api/trilhas", headers=headers).json()["data"], [])
                created = client.post("/api/trilhas", headers=headers, json={"nome": "Yoga", "video_id": primeiro})
                self.assertEqual(created.status_code, 201)
                self.assertEqual(created.json()["data"]["video_id"], primeiro)
                trail = "/api/trilhas/" + created.json()["data"]["id"]
                for video, status in ((segundo, 201), (segundo, 409), (arquivado, 409)):
                    self.assertEqual(client.post(trail + "/videos", headers=headers, json={"video_id": video}).status_code, status)
                entries = client.get(trail, headers=headers).json()["data"]["videos"]
                self.assertEqual([(entry["ordem"], entry["video_id"]) for entry in entries], [(1, primeiro), (2, segundo)])
            conn.rollback()
