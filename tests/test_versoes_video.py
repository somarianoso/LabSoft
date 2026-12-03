import io
import os
import unittest
from contextlib import nullcontext
from fractions import Fraction
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import av
import numpy as np
import psycopg
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from backend.services.catalogo import main, midia
from backend.services.catalogo.reproducao import emitir_acesso_midia
from backend.services.shared.auth import current_user


def mp4(width, height, frames=12):
    """MP4 H.264 curtinho, para testar versões de qualidade."""
    buffer = io.BytesIO()
    with av.open(buffer, "w", format="mp4") as out:
        stream = out.add_stream("libx264", rate=24)
        stream.width, stream.height, stream.pix_fmt = width, height, "yuv420p"
        for i in range(frames):
            frame = av.VideoFrame.from_ndarray(np.full((height, width, 3), i * 10, dtype=np.uint8), format="rgb24")
            frame.pts, frame.time_base = i, Fraction(1, 24)
            for packet in stream.encode(frame):
                out.mux(packet)
        for packet in stream.encode():
            out.mux(packet)
    return buffer.getvalue()


@unittest.skipUnless(os.getenv("WELLFLIX_TEST_DATABASE_URL"), "Requer banco de teste PostgreSQL")
class VersoesDeQualidadeTest(unittest.TestCase):
    """Requisito 4: o mesmo vídeo em outras resoluções, escolhidas no player."""

    def setUp(self):
        conn = psycopg.connect(os.environ["WELLFLIX_TEST_DATABASE_URL"], row_factory=dict_row)
        self.addCleanup(conn.close)
        self.addCleanup(conn.rollback)
        schema = "teste_versoes_" + uuid4().hex
        conn.execute(f"CREATE SCHEMA {schema}")
        conn.execute(f"SET LOCAL search_path TO {schema}")
        for migration in sorted((Path(main.__file__).parent / "migrations").glob("*.sql")):
            conn.execute(migration.read_text(encoding="utf-8"))
        for modulo in (main, midia):
            patcher = patch.object(modulo, "connection", lambda: nullcontext(conn))
            patcher.start()
            self.addCleanup(patcher.stop)
        self.dono, self.video = uuid4(), uuid4()
        conn.execute("""INSERT INTO videos (id, profissional_id, titulo, url_conteudo, duracao_segundos, situacao)
                        VALUES (%s, %s, 'Aula', %s, 300, 'publicado')""", (self.video, self.dono, f"/api/videos/{self.video}/midia"))
        conn.execute("INSERT INTO video_arquivos (video_id, nome, tamanho) VALUES (%s, 'aula.mp4', 4)", (self.video,))
        conn.execute("INSERT INTO video_blocos (video_id, numero, conteudo) VALUES (%s, 0, 'orig')", (self.video,))
        self.user = {"id": str(self.dono), "roles": ["profissional"]}
        main.app.dependency_overrides[current_user] = lambda: self.user
        self.addCleanup(main.app.dependency_overrides.clear)
        self.client = TestClient(main.app)

    def enviar(self, conteudo, qualidade):
        return self.client.post(f"/api/videos/{self.video}/versoes", data={"qualidade": qualidade},
                                files={"arquivo": ("aula-240p.mp4", conteudo, "video/mp4")})

    def test_envia_lista_e_entrega_a_versao_escolhida(self):
        arquivo = mp4(426, 240)
        criada = self.enviar(arquivo, "240p")
        self.assertEqual(criada.status_code, 201, criada.text)
        self.assertEqual(criada.json()["data"]["altura"], 240)
        self.assertEqual([q["qualidade"] for q in self.client.get(f"/api/videos/{self.video}").json()["data"]["qualidades"]], ["240p"])
        with patch.dict(os.environ, {"AUTH_TOKEN_SECRET": "segredo-de-teste-com-mais-de-32-bytes!!"}):
            url = f"/api/videos/{self.video}/midia?acesso={emitir_acesso_midia(self.video)}"
            self.assertEqual(self.client.get(url + "&qualidade=240p").content, arquivo)
            parte = self.client.get(url + "&qualidade=240p", headers={"Range": "bytes=4-11"})
            self.assertEqual((parte.status_code, parte.content), (206, arquivo[4:12]))
            # sem a versão pedida, entrega a padrão
            self.assertEqual(self.client.get(url + "&qualidade=720p").content, b"orig")
            self.assertEqual(self.client.get(url).content, b"orig")

    def test_recusa_resolucao_errada_duplicada_e_quem_nao_e_dono(self):
        self.assertEqual(self.enviar(mp4(426, 240), "720p").json()["error"]["code"], "QUALITY_MISMATCH")
        self.assertEqual(self.enviar(mp4(426, 240), "240p").status_code, 201)
        self.assertEqual(self.enviar(mp4(426, 240), "240p").json()["error"]["code"], "VERSION_EXISTS")
        self.user.update(id=str(uuid4()))
        self.assertEqual(self.enviar(mp4(426, 240), "240p").status_code, 403)
        self.user.update(roles=["moderador"])
        self.assertNotEqual(self.enviar(mp4(1280, 720, 4), "720p").status_code, 403)


if __name__ == "__main__":
    unittest.main()
