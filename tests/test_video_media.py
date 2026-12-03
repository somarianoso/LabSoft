import os
from fractions import Fraction
from io import BytesIO
from pathlib import Path
from unittest import TestCase
from unittest.mock import MagicMock, patch
from uuid import uuid4

import av
from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient

from backend.services.catalogo import main, midia
from backend.services.catalogo.reproducao import emitir_acesso_midia
from backend.services.shared.auth import current_user, issue_token


SAMPLE = (Path(__file__).parent / "fixtures" / "amostra.mp4").read_bytes()
TEST_SECRET = {"AUTH_TOKEN_SECRET": "segredo-de-teste-com-mais-de-32-bytes!!"}


class MediaTest(TestCase):
    def test_valid_mp4_preserves_bytes(self):
        source = BytesIO(SAMPLE)
        self.assertEqual(midia.validate_mp4(UploadFile(source, filename="treino.mp4")), ("treino.mp4", len(SAMPLE)))
        self.assertEqual(source.read(), SAMPLE)

    def test_invalid_and_oversized_files(self):
        for data in (b"", b"video", SAMPLE[:50]):
            with self.subTest(length=len(data)), self.assertRaises(HTTPException) as error:
                midia.validate_mp4(UploadFile(BytesIO(data), filename="treino.mp4"))
            self.assertEqual(error.exception.status_code, 422)
        with patch.object(midia, "MAX_FILE_SIZE", len(SAMPLE) - 1), self.assertRaises(HTTPException) as error:
            midia.validate_mp4(UploadFile(BytesIO(SAMPLE), filename="treino.mp4"))
        self.assertEqual(error.exception.status_code, 413)

    def test_partial_content(self):
        for header, expected in [(None, (0, 9)), ("bytes=0-0", (0, 0)), ("bytes=3-", (3, 9)),
                                 ("bytes=-4", (6, 9)), ("bytes=8-20", (8, 9))]:
            self.assertEqual(midia.byte_range(header, 10), expected)
        for header in ("bytes=10-", "bytes=4-3", "bytes=-0", "bytes=-", "bytes=0-1,3-4"):
            with self.assertRaises(HTTPException) as error:
                midia.byte_range(header, 10)
            self.assertEqual(error.exception.headers["Content-Range"], "bytes */10")

    def test_range_crosses_database_blocks(self):
        with patch.object(midia, "BLOCK_SIZE", 4), patch.object(midia, "cache_blocos", midia._CacheBlocos(0)), \
                patch.object(midia, "connection") as connect:
            conn = connect.return_value.__enter__.return_value
            blocos = {1: b"EFGH", 2: b"IJKL"}
            conn.execute.side_effect = lambda sql, args: MagicMock(fetchall=lambda: [
                {"numero": n, "conteudo": blocos[n]} for n in range(args[-2], args[-1] + 1)])
            self.assertEqual(b"".join(midia.read_blocks("id", 6, 9)), b"GHIJ")
            self.assertEqual(conn.execute.call_args_list[0].args[1], ("id", 1, 1))  # 1º lote: 1 bloco
            self.assertEqual(conn.execute.call_args.args[1], ("id", 2, 2))

    def test_streaming_devolve_a_conexao_a_cada_lote(self):
        blocos = {n: bytes([65 + n]) * 4 for n in range(5)}
        with patch.object(midia, "BLOCK_SIZE", 4), patch.object(midia, "BLOCOS_POR_LOTE", 2), \
                patch.object(midia, "cache_blocos", midia._CacheBlocos(0)), \
                patch.object(midia, "connection") as connect:
            conn = connect.return_value.__enter__.return_value
            conn.execute.side_effect = lambda sql, args: MagicMock(fetchall=lambda: [
                {"numero": n, "conteudo": blocos[n]} for n in range(args[-2], args[-1] + 1)])
            self.assertEqual(b"".join(midia.read_blocks("id", 0, 19)), b"".join(blocos.values()))
            self.assertEqual(connect.call_count, 3)  # 1 bloco no primeiro lote, depois lotes de 2

    def test_cache_evita_ir_ao_banco_de_novo(self):
        with patch.object(midia, "BLOCK_SIZE", 4), patch.object(midia, "cache_blocos", midia._CacheBlocos(1024)), \
                patch.object(midia, "connection") as connect:
            conn = connect.return_value.__enter__.return_value
            conn.execute.return_value.fetchall.return_value = [{"numero": 0, "conteudo": b"ABCD"}]
            self.assertEqual(b"".join(midia.read_blocks("id", 0, 3)), b"ABCD")
            self.assertEqual(b"".join(midia.read_blocks("id", 1, 2)), b"BC")
            self.assertEqual(connect.call_count, 1)

    def test_cache_respeita_o_limite(self):
        cache = midia._CacheBlocos(8)
        for n in range(3):
            cache.guardar(("v", "", n), b"1234")
        self.assertIsNone(cache.obter(("v", "", 0)))
        self.assertEqual(cache.obter(("v", "", 2)), b"1234")

    def test_upload_and_visibility_routes(self):
        client = TestClient(main.app)
        user = {"id": str(uuid4()), "roles": ["profissional"]}
        main.app.dependency_overrides[current_user] = lambda: user
        self.addCleanup(main.app.dependency_overrides.pop, current_user)
        category = uuid4()
        with patch.object(main, "authorized_categories", return_value={category}), patch.object(main, "connection") as connect:
            cursor = connect.return_value.__enter__.return_value.cursor.return_value.__enter__.return_value
            cursor.fetchone.return_value = {"situacao": "aguardando_revisao"}
            response = client.post("/api/videos/upload", files={"arquivo": ("a.mp4", SAMPLE, "video/mp4")},
                                   data={"titulo": "Aula", "duracao_segundos": 2, "categorias": str(category)})
            self.assertEqual(response.status_code, 201, response.text)
            self.assertEqual(cursor.execute.call_args.args[1][-1], SAMPLE)
        video_id = uuid4()
        url = f"/api/videos/{video_id}"
        self.assertEqual(client.get(url + "/previa").status_code, 403)
        with patch.dict(os.environ, TEST_SECRET), patch.object(midia, "connection") as connect, \
                patch.object(midia, "read_blocks", return_value=iter([SAMPLE])):
            self.assertEqual(client.get(url + "/midia?download=1").status_code, 403)
            self.assertEqual(client.get(url + "/midia", params={"acesso": emitir_acesso_midia(uuid4())}).status_code, 403)
            access = {"acesso": emitir_acesso_midia(video_id)}
            query = connect.return_value.__enter__.return_value.execute
            query.return_value.fetchone.return_value = None
            self.assertEqual(client.get(url + "/midia", params=access).status_code, 404)
            self.assertEqual(query.call_args.args[1][1], ["publicado"])
            query.return_value.fetchone.return_value = {"nome": "a.mp4", "tamanho": len(SAMPLE)}
            response = client.get(url + "/midia", params={**access, "download": "1"})
            self.assertEqual(response.content, SAMPLE)
            self.assertIn("attachment", response.headers["Content-Disposition"])
            user["roles"] = ["moderador"]
            self.assertEqual(client.get(url + "/previa").status_code, 200)
            self.assertEqual(query.call_args.args[1][1], ["aguardando_revisao", "rejeitado"])

    def test_atleta_so_recebe_acesso_integral_com_categoria_incluida_ou_plano_ilimitado(self):
        client = TestClient(main.app)
        video_id, athlete, category = uuid4(), uuid4(), uuid4()
        path = f"/api/videos/{video_id}"
        with patch.dict(os.environ, TEST_SECRET), patch.object(main, "connection") as connect, \
                patch.object(main.clients, "call") as account:
            conn = connect.return_value.__enter__.return_value
            conn.execute.return_value.fetchone.return_value = {
                "url_conteudo": path + "/midia", "profissional_id": uuid4(), "categorias": [uuid4(), category],
            }
            route = path + "/reproducao"
            sample = client.get(route).json()["data"]
            self.assertEqual(sample, {"url": path + "/amostra", "motivo": "visitante", "limite_segundos": 45})
            account.assert_not_called()
            token = issue_token(str(athlete), ["atleta"], "atleta")
            headers = {"Authorization": f"Bearer {token}"}
            base = {"situacao": "ativa", "limite_categorias": 2}
            for plan, reason in [
                (None, "sem_plano"),
                ({**base, "situacao": "cancelada", "categorias": [{"id": str(category)}]}, "sem_plano"),
                ({**base, "categorias": [{"id": str(uuid4())}]}, "fora_do_plano"),
                ({**base, "situacao": "pendente_pagamento", "categorias": [{"id": str(category)}]}, None),
                ({**base, "limite_categorias": None, "categorias": []}, None),
            ]:
                with self.subTest(plan=plan):
                    account.return_value = plan
                    response = client.get(route, headers=headers)
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.headers["Cache-Control"], "private, no-store")
                    playback = response.json()["data"]
                    if reason:
                        self.assertEqual(playback["motivo"], reason)
                        self.assertNotIn("download", playback)
                    else:
                        self.assertTrue(playback["url"].startswith(path + "/midia?acesso="))
                        self.assertEqual(playback["download"], playback["url"] + "&download=1")
                    account.assert_called_with("conta", "GET", "/api/assinaturas/atual", caller="catalogo", user_token=token)

    def test_amostra_e_um_mp4_com_menos_de_um_minuto_e_aceita_range(self):
        source = BytesIO()
        with av.open(source, "w", format="mp4") as original:
            stream = original.add_stream("libx264", rate=1)
            stream.width, stream.height, stream.pix_fmt = 64, 64, "yuv420p"
            for index in range(65):
                frame = av.VideoFrame(64, 64, "yuv420p")
                for plane in frame.planes:
                    plane.update(bytes(plane.buffer_size))
                frame.pts, frame.time_base = index, Fraction(1)
                original.mux(stream.encode(frame))
            original.mux(stream.encode())
        data = source.getvalue()
        video_id = uuid4()
        client = TestClient(main.app)
        route = f"/api/videos/{video_id}/amostra"
        with patch.object(midia, "media_file", return_value=({"tamanho": len(data)}, None)), \
                patch.object(midia, "read_blocks", side_effect=lambda _, start, end: [data[start:end + 1]]):
            response = client.get(route)
            self.assertEqual(response.status_code, 200, response.text[:100] if response.status_code != 200 else "")
            with av.open(BytesIO(response.content)) as sample:
                self.assertEqual(sample.duration / av.time_base, 45)
                self.assertEqual(len(list(sample.decode(video=0))), 45)
            part = client.get(route, headers={"Range": "bytes=0-11"})
            self.assertEqual((part.status_code, part.content), (206, response.content[:12]))
