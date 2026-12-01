import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.services.catalogo import assistente
from backend.services.shared.errors import install_error_handlers


def fake_response(text="Olá! O plano Pro custa R$ 59.", stop_reason="end_turn"):
    return SimpleNamespace(stop_reason=stop_reason, content=[SimpleNamespace(type="text", text=text)])


class AssistenteTest(unittest.TestCase):
    def enter(self, context):
        value = context.__enter__()
        self.addCleanup(context.__exit__, None, None, None)
        return value

    def setUp(self):
        app = FastAPI()
        app.include_router(assistente.router)
        install_error_handlers(app)
        self.client = self.enter(TestClient(app))
        assistente._hits.clear()
        self.enter(patch.object(assistente, "_catalog_text", lambda: "Catálogo publicado agora:\n- Core forte"))
        self.api = MagicMock()
        self.api.beta.messages.create.return_value = fake_response()
        self.enter(patch.object(assistente, "_get_client", lambda: self.api))

    def ask(self, *messages):
        return self.client.post("/api/assistente/chat", json={"mensagens": list(messages)})

    def test_sem_chave_fica_desligado(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertFalse(self.client.get("/api/assistente/status").json()["data"]["ia"])
            response = self.ask({"papel": "usuario", "texto": "oi"})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["error"]["code"], "ASSISTANT_DISABLED")
        self.api.beta.messages.create.assert_not_called()

    def test_responde_com_ia_e_normaliza_historico(self):
        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "teste"}):
            response = self.ask(
                {"papel": "assistente", "texto": "Oi! Como posso ajudar?"},
                {"papel": "usuario", "texto": "Quanto custa"},
                {"papel": "usuario", "texto": "o plano Pro?"},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"], {"resposta": "Olá! O plano Pro custa R$ 59.", "origem": "ia"})
        kwargs = self.api.beta.messages.create.call_args.kwargs
        # A saudação inicial do assistente sai e mensagens seguidas do usuário se juntam.
        self.assertEqual(kwargs["messages"], [{"role": "user", "content": "Quanto custa\no plano Pro?"}])
        self.assertEqual(kwargs["model"], assistente.MODEL)
        self.assertEqual(kwargs["fallbacks"], "default")
        self.assertIn("Core forte", kwargs["system"][1]["text"])

    def test_recusa_vira_mensagem_de_suporte(self):
        self.api.beta.messages.create.return_value = fake_response("", stop_reason="refusal")
        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "teste"}):
            response = self.ask({"papel": "usuario", "texto": "algo fora do escopo"})
        self.assertIn("suporte@wellflix.com.br", response.json()["data"]["resposta"])

    def test_limita_mensagens_por_minuto(self):
        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "teste"}):
            codes = [self.ask({"papel": "usuario", "texto": "oi"}).status_code for _ in range(assistente.RATE_PER_MINUTE + 1)]
        self.assertEqual(codes[-1], 429)
        self.assertEqual(codes.count(200), assistente.RATE_PER_MINUTE)

    def test_ultima_mensagem_precisa_ser_do_usuario(self):
        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "teste"}):
            response = self.ask({"papel": "usuario", "texto": "oi"}, {"papel": "assistente", "texto": "olá"})
        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()


class EnderecosDosServicosTest(unittest.TestCase):
    def test_no_render_sem_variavel_usa_url_publica(self):
        from backend.services.shared import clients
        with patch.dict(os.environ, {"RENDER": "true"}, clear=True):
            self.assertEqual(clients.base_url("catalogo"), clients.RENDER_URLS["catalogo"])
        with patch.dict(os.environ, {"RENDER": "true", "CATALOGO_API_URL": "https://outro.exemplo"}, clear=True):
            self.assertEqual(clients.base_url("catalogo"), "https://outro.exemplo")
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(clients.base_url("catalogo"), "http://localhost:8004")
