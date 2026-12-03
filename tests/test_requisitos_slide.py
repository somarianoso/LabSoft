import csv
import io
import os
import unittest
from contextlib import nullcontext
from datetime import date
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import psycopg
import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

from backend.services.catalogo import gestao, main, preferencias
from backend.services.identidade import cobranca
from backend.services.shared.auth import current_user
from backend.services.shared.errors import install_error_handlers


class BoletoPixTest(unittest.TestCase):
    """Requisito 6: boleto com consumo e QR code, no padrão oficial."""

    def test_digitos_do_boleto_conferem_com_exemplo_febraban(self):
        barras = "00193373700000001000500940144816060680935031"
        self.assertEqual(str(cobranca._mod11_barras(barras[:4] + barras[5:])), barras[4])
        campos = (barras[0:4] + barras[19:24], barras[24:34], barras[34:44])
        self.assertEqual([cobranca._mod10(c) for c in campos], [5, 9, 4])

    def test_boleto_gerado_tem_valor_e_linha_valida(self):
        boleto = cobranca.gerar_boleto(1234, date(2026, 12, 10), "123")
        barras = boleto["codigo_barras"]
        self.assertEqual(len(barras), 44)
        self.assertEqual(barras[9:19], "0000001234")
        self.assertEqual(barras[5:9], cobranca.fator_vencimento(date(2026, 12, 10)))
        self.assertEqual(str(cobranca._mod11_barras(barras[:4] + barras[5:])), barras[4])
        self.assertEqual(len(boleto["linha_digitavel"].replace(".", "").replace(" ", "")), 47)
        self.assertIn("<svg", boleto["barras_svg"])

    def test_crc_do_pix_confere_com_exemplo_do_banco_central(self):
        exemplo = ("00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR"
                   "5913Fulano de Tal6008BRASILIA62070503***6304")
        self.assertEqual(cobranca._crc16(exemplo), "1D3D")

    def test_pix_leva_valor_e_qr(self):
        pix = cobranca.gerar_pix(83, "WF202612ABC")
        self.assertIn("54040.83", pix["copia_e_cola"])
        self.assertEqual(pix["copia_e_cola"][-4:], cobranca._crc16(pix["copia_e_cola"][:-4]))
        self.assertTrue(pix["qr_svg"].startswith("<svg"))


class FaturaTest(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(cobranca.router)
        install_error_handlers(app)
        self.user = {"id": str(uuid4()), "roles": ["atleta"]}
        app.dependency_overrides[current_user] = lambda: self.user
        self.client = TestClient(app)
        consumo = {"custo_total_microrreais": 830_840, "servicos_indisponiveis": [],
                   "resumo": [{"requisicoes": 69, "custo_microrreais": 62_840}],
                   "videos": {"totais": {"completos": 1, "parciais": 1, "custo_microrreais": 768_000}}}
        self.patcher = patch.object(cobranca, "apurar_consumo", return_value=consumo)
        self.patcher.start()
        self.addCleanup(self.patcher.stop)

    def test_fatura_cobra_o_consumo_arredondado_para_cima(self):
        dados = self.client.get("/api/consumo/me/fatura?mes=2026-12").json()["data"]
        self.assertEqual(dados["valor_centavos"], 84)  # R$ 0,83084 -> R$ 0,84
        self.assertEqual(dados["boleto"]["codigo_barras"][9:19], "0000000084")
        self.assertIn("54040.84", dados["pix"]["copia_e_cola"])
        self.assertNotIn("_qr_png", dados["pix"])
        self.assertTrue(dados["demonstrativo"])

    def test_email_sem_smtp_responde_503(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("SMTP_HOST", None)
            os.environ.pop("BREVO_API_KEY", None)
            fatura = self.client.get("/api/consumo/me/fatura?mes=2026-12").json()["data"]
            resposta = self.client.post("/api/consumo/me/fatura/email")
        self.assertFalse(fatura["envio_email_disponivel"])
        self.assertEqual(resposta.status_code, 503)
        self.assertEqual(resposta.json()["error"]["code"], "EMAIL_DISABLED")

    def test_email_com_smtp_envia_para_o_cliente(self):
        with patch.dict(os.environ, {"SMTP_HOST": "smtp.teste", "SMTP_USUARIO": "eu@teste", "SMTP_SENHA": "x"}), \
                patch.object(cobranca, "_dados_cliente", return_value={"nome_completo": "Bia", "email": "bia@teste"}), \
                patch.object(cobranca.smtplib, "SMTP") as smtp:
            resposta = self.client.post("/api/consumo/me/fatura/email?mes=2026-12").json()["data"]
        enviada = smtp.return_value.__enter__.return_value.send_message.call_args.args[0]
        self.assertEqual(resposta["enviado_para"], "bia@teste")
        self.assertEqual(enviada["To"], "bia@teste")
        self.assertIn("R$ 0,84", enviada["Subject"])
        self.assertIn("NÃO PAGAR", enviada["Subject"])
        self.assertIn("LabSoft", enviada.get_body(("plain",)).get_content())

    def test_email_pela_brevo_avisa_que_nao_deve_ser_pago(self):
        with patch.dict(os.environ, {"BREVO_API_KEY": "chave", "EMAIL_REMETENTE": "wellflix@teste"}), \
                patch.object(cobranca, "_dados_cliente", return_value={"nome_completo": "Bia", "email": "bia@teste"}), \
                patch.object(cobranca.httpx, "post") as post:
            post.return_value = httpx.Response(
                201, json={"messageId": "<fatura@teste>"}, request=httpx.Request("POST", "https://api.brevo.com/v3/smtp/email"),
            )
            fatura = self.client.get("/api/consumo/me/fatura?mes=2026-12").json()["data"]
            resposta = self.client.post("/api/consumo/me/fatura/email?mes=2026-12").json()["data"]
        self.assertTrue(fatura["envio_email_disponivel"])
        corpo = post.call_args.kwargs["json"]
        self.assertEqual(resposta["enviado_para"], "bia@teste")
        self.assertEqual(post.call_args.kwargs["headers"], {"api-key": "chave"})
        self.assertEqual(corpo["to"][0]["email"], "bia@teste")
        self.assertTrue(corpo["subject"].startswith("[NÃO PAGAR · trabalho acadêmico LabSoft]"))
        self.assertIn("NÃO PAGUE", corpo["htmlContent"])
        self.assertIn("LabSoft", corpo["textContent"])
        self.assertEqual(corpo["attachment"][0]["name"], "qrcode-pix-demonstrativo.png")

    def test_email_sem_confirmacao_do_provedor_retorna_falha(self):
        request = httpx.Request("POST", "https://api.brevo.com/v3/smtp/email")
        for response in (httpx.Response(401, request=request), httpx.Response(201, json={}, request=request),
                         httpx.ReadTimeout("tempo excedido", request=request)):
            with self.subTest(response=response), \
                    patch.dict(os.environ, {"BREVO_API_KEY": "chave", "EMAIL_REMETENTE": "wellflix@teste"}), \
                    patch.object(cobranca, "_dados_cliente", return_value={"nome_completo": "Bia", "email": "bia@teste"}), \
                    patch.object(cobranca.httpx, "post") as post:
                if isinstance(response, Exception):
                    post.side_effect = response
                else:
                    post.return_value = response
                result = self.client.post("/api/consumo/me/fatura/email?mes=2026-12")
                self.assertEqual(result.status_code, 502)
                self.assertEqual(result.json()["error"]["code"], "EMAIL_FAILED")


@unittest.skipUnless(os.getenv("WELLFLIX_TEST_DATABASE_URL"), "Requer banco de teste PostgreSQL")
class CatalogoRequisitosTest(unittest.TestCase):
    def setUp(self):
        conn = psycopg.connect(os.environ["WELLFLIX_TEST_DATABASE_URL"], row_factory=dict_row)
        self.addCleanup(conn.close)
        self.addCleanup(conn.rollback)
        schema = "teste_requisitos_" + uuid4().hex
        conn.execute(f"CREATE SCHEMA {schema}")
        conn.execute(f"SET LOCAL search_path TO {schema}")
        for migration in sorted((Path(main.__file__).parent / "migrations").glob("*.sql")):
            conn.execute(migration.read_text(encoding="utf-8"))
        self.conn = conn
        for modulo in (main, gestao, preferencias):
            patcher = patch.object(modulo, "connection", lambda: nullcontext(conn))
            patcher.start()
            self.addCleanup(patcher.stop)
        self.user = {"id": str(uuid4()), "roles": ["atleta", "moderador"]}
        main.app.dependency_overrides[current_user] = lambda: self.user
        self.addCleanup(main.app.dependency_overrides.clear)
        self.client = TestClient(main.app)
        self.video = uuid4()
        conn.execute("""INSERT INTO videos (id, profissional_id, titulo, url_conteudo, duracao_segundos, situacao)
                        VALUES (%s, %s, 'Aula, "especial"', 'https://exemplo/video.mp4', 300, 'publicado')""",
                     (self.video, uuid4()))

    def test_historico_de_avaliacoes_e_comentarios(self):
        path = f"/api/videos/{self.video}"
        self.client.put(path + "/avaliacao", json={"gostou": True}).raise_for_status()
        self.client.post(path + "/comentarios", json={"conteudo": "Muito bom"}).raise_for_status()
        dados = self.client.get("/api/atletas/me/avaliacoes").raise_for_status().json()["data"]
        self.assertEqual([(a["titulo"], a["gostou"]) for a in dados["avaliacoes"]], [('Aula, "especial"', True)])
        self.assertEqual([(c["conteudo"], c["gostou"]) for c in dados["comentarios"]], [("Muito bom", True)])

    def test_exporta_csv_e_importa_sem_apagar(self):
        self.conn.execute("INSERT INTO categorias (nome) VALUES ('Yoga') ON CONFLICT DO NOTHING")
        self.conn.execute("""INSERT INTO categorias_video (video_id, categoria_id)
                             SELECT %s, id FROM categorias WHERE nome = 'Yoga'""", (self.video,))
        resposta = self.client.get("/api/gestao/videos/exportar?formato=csv")
        self.assertEqual(resposta.status_code, 200)
        linhas = list(csv.DictReader(io.StringIO(resposta.text.lstrip("﻿"))))
        self.assertEqual(linhas[0]["titulo"], 'Aula, "especial"')
        self.assertEqual(linhas[0]["categorias"], "Yoga")

        profissional = str(uuid4())
        resultado = self.client.post("/api/gestao/videos/importar", json={"videos": [
            {"id": str(self.video), "titulo": "Aula renovada", "categorias": "Recuperação"},
            {"titulo": "Novo", "duracao_segundos": "300", "url_conteudo": "https://exemplo/novo.mp4",
             "profissional_id": profissional, "categorias": "Yoga; Mobilidade"},
            {"titulo": "Sem link", "duracao_segundos": "10"},
            {"id": str(uuid4()), "titulo": "Fantasma"},
        ]}).raise_for_status().json()["data"]
        self.assertEqual((resultado["criados"], resultado["atualizados"]), (1, 1))
        self.assertEqual([e["linha"] for e in resultado["erros"]], [4, 5])
        exportado = self.client.get("/api/gestao/videos/exportar?formato=json").json()["data"]
        por_titulo = {v["titulo"]: v for v in exportado}
        # A categoria antiga continua (só acrescenta) e o novo vídeo vai para revisão.
        self.assertEqual(por_titulo["Aula renovada"]["categorias"], "Recuperação; Yoga")
        self.assertEqual(por_titulo["Novo"]["situacao"], "aguardando_revisao")
        self.assertEqual(por_titulo["Novo"]["categorias"], "Mobilidade; Yoga")

    def test_so_moderador_exporta(self):
        self.user["roles"] = ["atleta"]
        self.assertEqual(self.client.get("/api/gestao/videos/exportar").status_code, 403)


if __name__ == "__main__":
    unittest.main()
