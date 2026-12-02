from io import BytesIO
from pathlib import Path
from unittest import TestCase
from unittest.mock import MagicMock, patch
from uuid import uuid4

from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient

from backend.services.catalogo import main, midia
from backend.services.shared.auth import current_user


SAMPLE = (Path(__file__).parent / "fixtures" / "amostra.mp4").read_bytes()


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
        url = f"/api/videos/{uuid4()}"
        self.assertEqual(client.get(url + "/previa").status_code, 403)
        with patch.object(midia, "connection") as connect, patch.object(midia, "read_blocks", return_value=iter([SAMPLE])):
            query = connect.return_value.__enter__.return_value.execute
            query.return_value.fetchone.return_value = None
            self.assertEqual(client.get(url + "/midia").status_code, 404)
            self.assertEqual(query.call_args.args[1][1], ["publicado"])
            query.return_value.fetchone.return_value = {"nome": "a.mp4", "tamanho": len(SAMPLE)}
            response = client.get(url + "/midia?download=1")
            self.assertEqual(response.content, SAMPLE)
            self.assertIn("attachment", response.headers["Content-Disposition"])
            user["roles"] = ["moderador"]
            self.assertEqual(client.get(url + "/previa").status_code, 200)
            self.assertEqual(query.call_args.args[1][1], ["aguardando_revisao", "rejeitado"])
