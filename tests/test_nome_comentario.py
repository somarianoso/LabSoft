import os
import unittest
from contextlib import nullcontext
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import jwt
import psycopg
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from backend.services.catalogo import main
from backend.services.shared import auth
from backend.services.shared.auth import current_user


class TokenComNomeTest(unittest.TestCase):
    def test_token_leva_o_nome_e_current_user_devolve(self):
        with patch.dict(os.environ, {"AUTH_TOKEN_SECRET": "segredo-de-teste-com-mais-de-32-bytes!!"}):
            token = auth.issue_token(str(uuid4()), ["atleta"], "atleta", "Bia Souza")
            claims = jwt.decode(token, options={"verify_signature": False})
            self.assertEqual(claims["nome"], "Bia Souza")
            request = type("R", (), {"state": type("S", (), {})()})()
            user = current_user(request, f"Bearer {token}")
            self.assertEqual(user["name"], "Bia Souza")
            self.assertEqual(user["issued_at"], claims["iat"])
            # Tokens antigos, sem nome, continuam válidos.
            sem_nome = current_user(request, f"Bearer {auth.issue_token(str(uuid4()), ['atleta'], 'atleta')}")
            self.assertIsNone(sem_nome["name"])


@unittest.skipUnless(os.getenv("WELLFLIX_TEST_DATABASE_URL"), "Requer banco de teste PostgreSQL")
class NomeNoComentarioTest(unittest.TestCase):
    """Sem o evento do Kafka, o autor do comentário não pode virar "Atleta"."""

    def test_comentario_guarda_o_nome_do_token_sem_desfazer_troca_mais_recente(self):
        with psycopg.connect(os.environ["WELLFLIX_TEST_DATABASE_URL"], row_factory=dict_row) as conn:
            schema = "teste_nome_" + uuid4().hex
            conn.execute(f"CREATE SCHEMA {schema}")
            conn.execute(f"SET LOCAL search_path TO {schema}")
            for migration in sorted((Path(main.__file__).parent / "migrations").glob("*.sql")):
                conn.execute(migration.read_text(encoding="utf-8"))
            video, autora = uuid4(), uuid4()
            conn.execute("""
                INSERT INTO videos (id, profissional_id, titulo, url_conteudo, duracao_segundos, situacao)
                VALUES (%s, %s, 'Aula', '/media/test.mp4', 120, 'publicado')
            """, (video, uuid4()))

            user = {"id": str(autora), "roles": ["atleta"], "name": "Bia Souza", "issued_at": 1_900_000_000}
            with patch.object(main, "connection", lambda: nullcontext(conn)), patch.dict(
                main.app.dependency_overrides, {current_user: lambda: user}
            ):
                client = TestClient(main.app)
                path = f"/api/videos/{video}/comentarios"
                criado = client.post(path, json={"conteudo": "legal"}).raise_for_status().json()["data"]
                self.assertEqual(criado["usuario"], "Bia Souza")
                lista = client.get(path).raise_for_status().json()["data"]
                self.assertEqual([c["usuario"] for c in lista], ["Bia Souza"])

                # Um evento mais novo (troca de nome) não é desfeito por um token mais antigo.
                conn.execute("UPDATE usuarios_replica SET nome_completo = 'Beatriz Souza', atualizado_em = to_timestamp(1900000500) WHERE id = %s", (autora,))
                client.put(f"/api/videos/{video}/avaliacao", json={"gostou": True}).raise_for_status()
                self.assertEqual(client.get(path).json()["data"][0]["usuario"], "Beatriz Souza")

                # Um token mais novo atualiza o nome.
                user.update(name="Beatriz S.", issued_at=1_900_001_000)
                client.put(f"/api/videos/{video}/avaliacao", json={"gostou": False}).raise_for_status()
                self.assertEqual(client.get(path).json()["data"][0]["usuario"], "Beatriz S.")
            conn.rollback()


if __name__ == "__main__":
    unittest.main()
