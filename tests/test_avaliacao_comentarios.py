import os
import unittest
from contextlib import nullcontext
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from backend.services.catalogo import main
from backend.services.shared.auth import current_user


@unittest.skipUnless(os.getenv("WELLFLIX_TEST_DATABASE_URL"), "Requer banco de teste PostgreSQL")
class AvaliacaoComentariosTest(unittest.TestCase):
    def test_comentarios_exibem_apenas_a_avaliacao_atual_do_autor_no_mesmo_video(self):
        with psycopg.connect(os.environ["WELLFLIX_TEST_DATABASE_URL"], row_factory=dict_row) as conn:
            schema = "teste_comentarios_" + uuid4().hex
            conn.execute(f"CREATE SCHEMA {schema}")
            conn.execute(f"SET LOCAL search_path TO {schema}")
            migrations = Path(main.__file__).parent / "migrations"
            for migration in sorted(migrations.glob("*.sql")):
                conn.execute(migration.read_text(encoding="utf-8"))
            video, outro, autor, sem_avaliacao = (uuid4() for _ in range(4))
            for vid in (video, outro):
                conn.execute("""
                    INSERT INTO videos (id, profissional_id, titulo, url_conteudo, duracao_segundos, situacao)
                    VALUES (%s, %s, 'Aula', '/media/test.mp4', 120, 'publicado')
                """, (vid, uuid4()))

            user = {"id": str(autor), "roles": ["atleta"]}
            with patch.object(main, "connection", lambda: nullcontext(conn)), patch.dict(
                main.app.dependency_overrides, {current_user: lambda: user}
            ):
                client = TestClient(main.app)
                path = f"/api/videos/{video}"
                client.put(path + "/avaliacao", json={"gostou": False}).raise_for_status()
                comment = client.post(path + "/comentarios", json={"conteudo": "Opinião"}).raise_for_status().json()["data"]
                self.assertIs(comment["gostou"], False)
                client.put(path + "/avaliacao", json={"gostou": True}).raise_for_status()

                user["id"] = str(sem_avaliacao)
                client.put(f"/api/videos/{outro}/avaliacao", json={"gostou": False}).raise_for_status()
                comment = client.post(path + "/comentarios", json={"conteudo": "Pergunta"}).raise_for_status().json()["data"]
                self.assertIsNone(comment["gostou"])
                detail = client.get(path).raise_for_status().json()["data"]
                replies = client.get(path + "/comentarios").raise_for_status().json()["data"]
                for comments in (detail["comentarios"], replies):
                    self.assertEqual({c["conteudo"]: c["gostou"] for c in comments}, {"Opinião": True, "Pergunta": None})
            conn.rollback()
