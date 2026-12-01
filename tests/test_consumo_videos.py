import os
import unittest
from contextlib import nullcontext
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from backend.services.catalogo import main
from backend.services.identidade import administracao
from backend.services.shared import auth

SEGREDO = {"AUTH_TOKEN_SECRET": "segredo-de-teste-com-mais-de-32-bytes!!"}


class AberturaDeVideoTest(unittest.TestCase):
    def test_token_opcional_marca_o_cliente_e_visitante_segue_livre(self):
        with patch.dict(os.environ, SEGREDO):
            request = SimpleNamespace(state=SimpleNamespace())
            self.assertIsNone(auth.optional_user(request, None))
            self.assertIsNone(auth.optional_user(request, "Bearer invalido"))
            self.assertFalse(hasattr(request.state, "cliente_id"))
            atleta = str(uuid4())
            token = auth.issue_token(atleta, ["atleta"], "atleta", "Bia")
            self.assertEqual(auth.optional_user(request, f"Bearer {token}")["id"], atleta)
            self.assertEqual(request.state.cliente_id, atleta)


class CustoDeVideoTest(unittest.TestCase):
    def test_identidade_tarifa_por_segundo_assistido(self):
        dados = {
            "totais": {"sessoes": 2, "completos": 1, "parciais": 1, "assistido_segundos": 720.0},
            "sessoes": [{"assistido_segundos": 600.0}, {"assistido_segundos": 120.0}],
        }
        agora = datetime.now(timezone.utc)
        with patch.object(administracao.clients, "call", return_value=dados) as call:
            resultado = administracao.carregar_consumo_videos(uuid4(), agora - timedelta(days=1), agora)
        self.assertEqual(call.call_args.args[:2], ("catalogo", "GET"))
        tarifa = administracao.TARIFA_VIDEO_MICRORREAIS_POR_SEGUNDO
        self.assertEqual([s["custo_microrreais"] for s in resultado["sessoes"]], [600 * tarifa, 120 * tarifa])
        self.assertEqual(resultado["totais"]["custo_microrreais"], 720 * tarifa)


@unittest.skipUnless(os.getenv("WELLFLIX_TEST_DATABASE_URL"), "Requer banco de teste PostgreSQL")
class ConsumoDeVideoNoCatalogoTest(unittest.TestCase):
    def test_soma_parcial_e_completo_no_periodo(self):
        with psycopg.connect(os.environ["WELLFLIX_TEST_DATABASE_URL"], row_factory=dict_row) as conn, \
                patch.dict(os.environ, SEGREDO):
            schema = "teste_consumo_video_" + uuid4().hex
            conn.execute(f"CREATE SCHEMA {schema}")
            conn.execute(f"SET LOCAL search_path TO {schema}")
            for migration in sorted((Path(main.__file__).parent / "migrations").glob("*.sql")):
                conn.execute(migration.read_text(encoding="utf-8"))
            video, cliente = uuid4(), uuid4()
            conn.execute("""
                INSERT INTO videos (id, profissional_id, titulo, url_conteudo, duracao_segundos, situacao)
                VALUES (%s, %s, 'Aula de 10 min', '/media/test.mp4', 600, 'publicado')
            """, (video, uuid4()))
            for posicao, concluido, dias_atras in ((120, False, 1), (590, True, 2), (300, False, 40)):
                conn.execute("""
                    INSERT INTO sessoes_reproducao (usuario_id, sessao_id, video_id, iniciada_em, versao, posicao_segundos, concluido)
                    VALUES (%s, %s, %s, now() - make_interval(days => %s), 1, %s, %s)
                """, (cliente, uuid4(), video, dias_atras, posicao, concluido))

            agora = datetime.now(timezone.utc)
            params = {"inicio": (agora - timedelta(days=30)).isoformat(), "fim": agora.isoformat()}
            with patch.object(main, "connection", lambda: nullcontext(conn)):
                client = TestClient(main.app)
                url = f"/internal/consumo/{cliente}/videos"
                negado = client.get(url, params=params,
                                    headers={"Authorization": f"Bearer {auth.issue_service_token('conta')}"})
                self.assertEqual(negado.status_code, 403)
                dados = client.get(url, params=params, headers={
                    "Authorization": f"Bearer {auth.issue_service_token('identidade')}",
                }).raise_for_status().json()["data"]
            conn.rollback()
        # A sessão de 40 dias atrás fica fora; a completa conta a duração inteira.
        self.assertEqual(dados["totais"], {"sessoes": 2, "completos": 1, "parciais": 1, "assistido_segundos": 720.0})
        self.assertEqual([(s["concluido"], s["assistido_segundos"]) for s in dados["sessoes"]], [(False, 120.0), (True, 600.0)])


if __name__ == "__main__":
    unittest.main()
