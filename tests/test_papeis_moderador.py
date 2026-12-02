import os
import unittest
from unittest.mock import MagicMock, patch
from uuid import uuid4

import jwt
from fastapi.testclient import TestClient

from backend.services.identidade import main
from backend.services.shared.auth import issue_token

SEGREDO = "segredo-apenas-de-teste-" * 2


class PapeisDoModeradorTest(unittest.TestCase):
    """O moderador pode ter também conta de atleta e de profissional, na mesma conta."""

    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"AUTH_TOKEN_SECRET": SEGREDO}))
        self.uid = str(uuid4())
        self.cursor = MagicMock()
        connection = self.enterContext(patch.object(main, "connection"))
        # "with connection() as conn, conn.cursor() as cur"
        conn = connection.return_value.__enter__.return_value
        conn.cursor.return_value.__enter__.return_value = self.cursor
        self.client = TestClient(main.app)

    def headers(self, roles, papel):
        return {"Authorization": f"Bearer {issue_token(self.uid, roles, papel, 'Mod')}"}

    def conta(self, papeis):
        self.cursor.fetchone.return_value = {
            "id": self.uid, "nome_completo": "Mod", "email": "mod@wellflix.test", "papeis": papeis,
        }

    def test_so_moderador_pode_ativar_papel(self):
        for papel in ("atleta", "profissional"):
            resposta = self.client.post(
                "/api/usuarios/me/papeis", json={"papel": "atleta"}, headers=self.headers([papel], papel),
            )
            self.assertEqual(resposta.status_code, 403)
        self.assertEqual(self.client.post("/api/usuarios/me/papeis", json={"papel": "atleta"}).status_code, 401)

    def test_nao_permite_ativar_moderador_ou_outro_papel(self):
        for papel in ("moderador", "administrador"):
            resposta = self.client.post(
                "/api/usuarios/me/papeis", json={"papel": papel},
                headers=self.headers(["moderador"], "moderador"),
            )
            self.assertEqual(resposta.status_code, 422)

    def test_ativa_atleta_e_devolve_token_com_os_dois_papeis(self):
        self.conta(["atleta", "moderador"])
        resposta = self.client.post(
            "/api/usuarios/me/papeis", json={"papel": "atleta"},
            headers=self.headers(["moderador"], "moderador"),
        )
        self.assertEqual(resposta.status_code, 200, resposta.text)
        dados = resposta.json()["data"]
        self.assertEqual(dados["usuario"]["papeis"], ["atleta", "moderador"])
        self.assertEqual(dados["usuario"]["papel"], "moderador")
        claims = jwt.decode(dados["access_token"], options={"verify_signature": False})
        self.assertEqual(claims["roles"], ["atleta", "moderador"])
        self.assertEqual(claims["papel"], "moderador")
        sqls = " ".join(call.args[0] for call in self.cursor.execute.call_args_list)
        self.assertIn("INSERT INTO papeis_usuario", sqls)
        self.assertIn("INSERT INTO atletas", sqls)

    def test_ativa_profissional_e_cria_perfil_vazio(self):
        self.conta(["moderador", "profissional"])
        with patch.object(main.clients, "call", side_effect=[None, {"usuario_id": self.uid}]) as call:
            resposta = self.client.post(
                "/api/usuarios/me/papeis", json={"papel": "profissional"},
                headers=self.headers(["moderador"], "moderador"),
            )
        self.assertEqual(resposta.status_code, 200, resposta.text)
        metodos = [(c.args[0], c.args[1], c.args[2]) for c in call.call_args_list]
        self.assertEqual(metodos, [
            ("profissionais", "GET", "/api/profissionais/me"),
            ("profissionais", "PUT", "/api/profissionais/me"),
        ])
        token_repassado = call.call_args_list[1].kwargs["user_token"]
        self.assertIn("profissional", jwt.decode(token_repassado, options={"verify_signature": False})["roles"])

    def test_perfil_profissional_existente_nao_e_sobrescrito(self):
        self.conta(["moderador", "profissional"])
        with patch.object(main.clients, "call", return_value={"id": self.uid}) as call:
            resposta = self.client.post(
                "/api/usuarios/me/papeis", json={"papel": "profissional"},
                headers=self.headers(["moderador", "profissional"], "moderador"),
            )
        self.assertEqual(resposta.status_code, 200, resposta.text)
        self.assertEqual([c.args[1] for c in call.call_args_list], ["GET"])


if __name__ == "__main__":
    unittest.main()
