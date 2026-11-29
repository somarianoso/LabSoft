import os
import unittest
from contextlib import nullcontext
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import psycopg
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from backend.services.catalogo import preferencias
from backend.services.shared.auth import current_user


@unittest.skipUnless(os.getenv("WELLFLIX_TEST_DATABASE_URL"), "Requer banco de teste PostgreSQL")
class PreferenciasTest(unittest.TestCase):
    def setUp(self):
        # Toda a massa, inclusive o schema, vive em uma transação revertida no fim.
        conn = psycopg.connect(os.environ["WELLFLIX_TEST_DATABASE_URL"], row_factory=dict_row)
        self.addCleanup(conn.close)
        self.addCleanup(conn.rollback)
        schema = "teste_preferencias_" + uuid4().hex
        conn.execute(f"CREATE SCHEMA {schema}")
        conn.execute(f"SET LOCAL search_path TO {schema}")
        migrations = Path(preferencias.__file__).parent / "migrations"
        for migration in sorted(migrations.glob("*.sql")):
            conn.execute(migration.read_text(encoding="utf-8"))
        self.conn = conn
        self.enterContext(patch.object(preferencias, "connection", lambda: nullcontext(conn)))
        app = FastAPI()
        app.include_router(preferencias.router)
        self.user = {"id": str(uuid4()), "roles": ["atleta"]}
        app.dependency_overrides[current_user] = lambda: self.user
        self.client = self.enterContext(TestClient(app))
        self.ids = [uuid4() for _ in range(9)]
        for index, vid in enumerate(self.ids):
            conn.execute("""INSERT INTO videos (id, profissional_id, titulo, url_conteudo, duracao_segundos, situacao)
                            VALUES (%s, %s, %s, '/media/test.mp4', 30, 'publicado')""",
                         (vid, uuid4(), f"Aula {index}"))
            category = "Yoga" if index in (0, 1, 2, 3, 5) else "Basquete"
            conn.execute("INSERT INTO categorias_video SELECT %s, id FROM categorias WHERE nome = %s", (vid, category))

    def feed(self, current=None):
        return self.client.get("/api/preferencias/me", params={"video_atual": current} if current else {}).json()["data"]

    def play(self, vid, session=None, version=1, position=0, ended=False):
        return self.client.put(f"/api/videos/{vid}/reproducoes/{session or uuid4()}", json={
            "versao": version, "posicao_segundos": position, "concluido": ended,
        })

    def test_cinco_distintos_e_ordem_por_preferencia(self):
        for vid in self.ids[:5]:
            feed = self.feed()
            self.assertFalse(feed["personalizada"])
            self.assertTrue(all(row["categoria_recomendacao"] is None for row in feed["recomendacoes"]))
            for _ in range(2):
                self.assertEqual(self.play(vid).status_code, 200)
        feed = self.feed(self.ids[4])
        self.assertTrue(feed["personalizada"])
        self.assertEqual(feed["recomendacoes"][0]["id"], str(self.ids[5]))
        self.assertEqual(feed["recomendacoes"][0]["categoria_recomendacao"], "Yoga")
        self.assertNotIn(str(self.ids[4]), [item["id"] for item in feed["recomendacoes"]])
        self.user["id"] = str(uuid4())
        self.assertFalse(self.feed()["personalizada"])
        self.assertIsNone(self.feed()["continuar"])

    def test_motivo_usa_categoria_mais_frequente_e_omite_sem_afinidade(self):
        for vid in self.ids[:5]:
            self.play(vid).raise_for_status()
        self.conn.execute("INSERT INTO categorias_video SELECT %s, id FROM categorias WHERE nome = 'Basquete'",
                          (self.ids[5],))
        self.conn.execute("DELETE FROM categorias_video WHERE video_id = %s", (self.ids[6],))
        cards = {row["id"]: row for row in self.feed()["recomendacoes"]}
        self.assertEqual(cards[str(self.ids[5])]["categoria_recomendacao"], "Yoga")
        self.assertIsNone(cards[str(self.ids[6])]["categoria_recomendacao"])

    def test_retomada_reenvio_fim_e_arquivamento(self):
        first, last = self.ids[:2]
        self.play(first, position=8)
        session = uuid4()
        self.play(last, session, 2, 12.5)
        self.play(last, session, 1, 0)
        self.assertEqual(self.feed()["continuar"]["posicao_segundos"], 12.5)
        self.play(last, session, 3, 30, True)
        self.play(last, session, 2, 12.5)
        self.assertIsNone(self.feed()["continuar"])
        self.play(last, position=2)
        self.assertEqual(self.feed()["continuar"]["id"], str(last))
        self.conn.execute("UPDATE videos SET situacao = 'arquivado' WHERE id = %s", (last,))
        self.assertIsNone(self.feed()["continuar"])
        self.assertEqual(self.play(last).status_code, 404)

    def test_historico_privado_ordena_e_mostra_ultima_sessao_de_cada_video(self):
        primeiro, segundo = self.ids[:2]
        self.play(primeiro, ended=True)
        self.play(segundo, position=10)
        self.play(primeiro, position=15)
        path = "/api/atletas/me/historico"
        response = self.client.get(path, params={"usuario_id": str(uuid4())})
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        data = response.json()["data"]
        self.assertEqual([row["id"] for row in data["historico"]], [str(primeiro), str(segundo)])
        self.assertEqual(data["continuar"]["posicao_segundos"], 15)
        self.user["id"] = str(uuid4())
        self.assertEqual(self.client.get(path).json()["data"], {"continuar": None, "historico": []})
        self.user["roles"] = ["administrador"]
        self.assertEqual(self.client.get(path).status_code, 403)
