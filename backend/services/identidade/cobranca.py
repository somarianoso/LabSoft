"""Cobrança do consumo (requisito 6 do slide: "Boleto com consumo", "QR code",
"Enviar o boleto ou QR code por e-mail").

Gera, com o valor do consumo do mês, um boleto no padrão FEBRABAN (código de
barras de 44 posições, linha digitável e dígitos verificadores) e um Pix
"copia e cola" no padrão BR Code do Banco Central, com o QR code. Tudo é
DEMONSTRATIVO: o banco "999" e a chave Pix não existem, então nada é pago
de verdade. Todo e-mail enviado avisa, no assunto e no topo, que é um trabalho
acadêmico da disciplina de LabSoft e que NÃO deve ser pago.

Envio do e-mail (o primeiro que estiver configurado):
    Google Apps Script                implantação do WellFlix em produção
    BREVO_API_KEY + EMAIL_REMETENTE   API HTTPS da Brevo (funciona no plano
                                      gratuito do Render, que bloqueia SMTP)
    SMTP_HOST, SMTP_PORT (587), SMTP_USUARIO, SMTP_SENHA, SMTP_REMETENTE
                                      SMTP comum (para rodar localmente)
Outras (opcionais):
    PIX_CHAVE        chave Pix exibida (padrão: pagamentos@wellflix.example)
"""

import base64
import html
import io
import logging
import os
import secrets
import smtplib
import ssl
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from hashlib import sha256
from typing import Annotated
from urllib.parse import urlparse
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
import segno
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from backend.services.identidade.administracao import apurar_consumo
from backend.services.shared.auth import require_role
from backend.services.shared.config import success
from backend.services.shared.database import connection_factory

router = APIRouter()
log = logging.getLogger("wellflix.email")
connection = connection_factory("identidade")
Atleta = Annotated[dict, Depends(require_role("atleta"))]
BRASIL = ZoneInfo("America/Sao_Paulo")
BANCO_DEMONSTRATIVO = "999"
BENEFICIARIO = "WELLFLIX"
CIDADE = "SAO PAULO"
HOST_IDENTIDADE_PRODUCAO = "wellflix-identidade-sophia.onrender.com"
URL_APPS_SCRIPT_EMAIL = (
    "https://script.google.com/macros/s/"
    "AKfycbzX8Wkr-1OpuxQsD6d6sz-VQdEbddxCuWfDZxKjwRKoFX75TjdrUYmhuG1fosiEUxk2gg/exec"
)


class ResgateDeFatura(BaseModel):
    solicitacao: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


# --------------------------------------------------------------------- boleto
def _mod10(numero: str) -> int:
    soma = 0
    for i, digito in enumerate(reversed(numero)):
        produto = int(digito) * (2 if i % 2 == 0 else 1)
        soma += produto // 10 + produto % 10
    return (10 - soma % 10) % 10


def _mod11_barras(numero: str) -> int:
    soma = sum(int(d) * (2 + i % 8) for i, d in enumerate(reversed(numero)))
    dv = 11 - soma % 11
    return 1 if dv in (0, 10, 11) else dv


def fator_vencimento(vencimento: date) -> str:
    """Dias desde a data-base; a partir de 22/02/2025 o fator recomeça em 1000."""
    if vencimento >= date(2025, 2, 22):
        return str(1000 + (vencimento - date(2025, 2, 22)).days).zfill(4)
    return str((vencimento - date(1997, 10, 7)).days).zfill(4)


def gerar_boleto(valor_centavos: int, vencimento: date, nosso_numero: str) -> dict:
    campo_livre = nosso_numero.zfill(25)[-25:]
    sem_dv = f"{BANCO_DEMONSTRATIVO}9{fator_vencimento(vencimento)}{str(valor_centavos).zfill(10)}{campo_livre}"
    dv = _mod11_barras(sem_dv)
    barras = sem_dv[:4] + str(dv) + sem_dv[4:]
    c1 = barras[0:4] + barras[19:24]
    c2 = barras[24:34]
    c3 = barras[34:44]
    c1, c2, c3 = c1 + str(_mod10(c1)), c2 + str(_mod10(c2)), c3 + str(_mod10(c3))
    linha = (f"{c1[:5]}.{c1[5:]} {c2[:5]}.{c2[5:]} {c3[:5]}.{c3[5:]} {barras[4]} {barras[5:19]}")
    return {"codigo_barras": barras, "linha_digitavel": linha, "vencimento": vencimento.isoformat(),
            "barras_svg": barras_itf_svg(barras)}


_ITF = {"0": "nnwwn", "1": "wnnnw", "2": "nwnnw", "3": "wwnnn", "4": "nnwnw",
        "5": "wnwnn", "6": "nwwnn", "7": "nnnww", "8": "wnnwn", "9": "nwnwn"}


def barras_itf_svg(codigo: str, estreita: int = 2, larga: int = 5, altura: int = 60) -> str:
    """Código de barras Intercalado 2 de 5 (o do boleto), em SVG."""
    elementos = ["n", "n", "n", "n"]  # início: barra, espaço, barra, espaço estreitos
    for i in range(0, len(codigo), 2):
        barras, espacos = _ITF[codigo[i]], _ITF[codigo[i + 1]]
        for b, e in zip(barras, espacos):
            elementos += [b, e]
    elementos += ["w", "n", "n"]  # fim: barra larga, espaço, barra estreita
    x, retangulos = 10, []
    for indice, tipo in enumerate(elementos):
        largura = larga if tipo == "w" else estreita
        if indice % 2 == 0:
            retangulos.append(f'<rect x="{x}" y="0" width="{largura}" height="{altura}"/>')
        x += largura
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {x + 10} {altura}" role="img" '
            f'aria-label="Código de barras do boleto"><rect width="100%" height="100%" fill="#fff"/>'
            f'<g fill="#000">{"".join(retangulos)}</g></svg>')


# ------------------------------------------------------------------------ pix
def _campo(identificador: str, valor: str) -> str:
    return f"{identificador}{len(valor):02d}{valor}"


def _crc16(dados: str) -> str:
    crc = 0xFFFF
    for byte in dados.encode("utf-8"):
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) if crc & 0x8000 else crc << 1
            crc &= 0xFFFF
    return f"{crc:04X}"


def gerar_pix(valor_centavos: int, txid: str) -> dict:
    chave = os.getenv("PIX_CHAVE", "pagamentos@wellflix.example")
    conta = _campo("00", "br.gov.bcb.pix") + _campo("01", chave)
    payload = (_campo("00", "01") + _campo("26", conta) + _campo("52", "0000") + _campo("53", "986")
               + (_campo("54", f"{valor_centavos / 100:.2f}") if valor_centavos > 0 else "")
               + _campo("58", "BR") + _campo("59", BENEFICIARIO) + _campo("60", CIDADE)
               + _campo("62", _campo("05", txid[:25])) + "6304")
    payload += _crc16(payload)
    qr = segno.make(payload, error="m")
    svg = io.BytesIO()
    qr.save(svg, kind="svg", scale=6, border=2, dark="#050807", light="#ffffff", xmldecl=False, svgns=True)
    png = io.BytesIO()
    qr.save(png, kind="png", scale=8, border=2)
    return {"copia_e_cola": payload, "chave": chave, "qr_svg": svg.getvalue().decode("utf-8"), "_qr_png": png.getvalue()}


# --------------------------------------------------------------------- fatura
def _periodo(mes: str | None):
    hoje = datetime.now(BRASIL).date()
    if mes:
        try:
            ano, numero = (int(parte) for parte in mes.split("-"))
            inicio_local = date(ano, numero, 1)
        except ValueError:
            raise HTTPException(422, detail={"code": "INVALID_MONTH", "message": "Use o mês no formato AAAA-MM."})
    else:
        inicio_local = hoje.replace(day=1)
    fim_local = (inicio_local.replace(day=28) + timedelta(days=4)).replace(day=1)
    para_utc = lambda d: datetime(d.year, d.month, d.day, tzinfo=BRASIL).astimezone(timezone.utc)
    return inicio_local, para_utc(inicio_local), para_utc(fim_local), fim_local


def _plural(quantidade: int, singular: str, plural: str) -> str:
    return f"{quantidade} {singular if quantidade == 1 else plural}"


def montar_fatura(cliente_id: UUID, mes: str | None) -> dict:
    inicio_local, inicio, fim, fim_local = _periodo(mes)
    consumo = apurar_consumo(cliente_id, inicio, min(fim, datetime.now(timezone.utc)))
    # microrreais -> centavos, arredondando para cima (cobrança nunca é menor que o consumo)
    valor_centavos = -(-consumo["custo_total_microrreais"] // 10_000)
    referencia = f"{inicio_local:%Y%m}"
    nosso_numero = f"{referencia}{cliente_id.int % 10**17:017d}"
    vencimento = max(fim_local + timedelta(days=9), datetime.now(BRASIL).date() + timedelta(days=3))
    pix = gerar_pix(valor_centavos, f"WF{referencia}{cliente_id.hex[:12]}".upper())
    videos = consumo["videos"]
    return {
        "mes": f"{inicio_local:%Y-%m}",
        "valor_centavos": valor_centavos,
        "itens": [
            {"descricao": "Consumo de vídeo (parcial e completo)",
             "detalhe": (_plural(videos['totais']['completos'], "completo", "completos") + ", "
                         + _plural(videos['totais']['parciais'], "parcial", "parciais")
                         if videos else "indisponível no momento"),
             "microrreais": videos["totais"]["custo_microrreais"] if videos else 0},
            {"descricao": "Uso do serviço computacional",
             "detalhe": _plural(sum(item['requisicoes'] for item in consumo['resumo']), "operação", "operações"),
             "microrreais": sum(item["custo_microrreais"] for item in consumo["resumo"])},
        ],
        "servicos_indisponiveis": consumo["servicos_indisponiveis"],
        "boleto": gerar_boleto(valor_centavos, vencimento, nosso_numero),
        "pix": pix,
        "demonstrativo": True,
    }


def _dados_cliente(cliente_id) -> dict:
    with connection() as conn:
        row = conn.execute("SELECT nome_completo, email FROM usuarios WHERE id = %s", (cliente_id,)).fetchone()
    if not row:
        raise HTTPException(404, detail={"code": "USER_NOT_FOUND", "message": "Conta não encontrada."})
    return row


def _publico(fatura: dict) -> dict:
    return {**fatura, "pix": {k: v for k, v in fatura["pix"].items() if not k.startswith("_")}}


def _configuracao_email() -> tuple[str, str, str] | None:
    if os.getenv("RENDER_EXTERNAL_HOSTNAME") == HOST_IDENTIDADE_PRODUCAO:
        return "apps_script", URL_APPS_SCRIPT_EMAIL, ""

    chave_brevo = os.getenv("BREVO_API_KEY", "").strip()
    remetente_smtp = os.getenv("SMTP_REMETENTE", "").strip()
    remetente_brevo = os.getenv("EMAIL_REMETENTE", "").strip() or remetente_smtp
    if chave_brevo and remetente_brevo:
        return "brevo", chave_brevo, remetente_brevo

    host_smtp = os.getenv("SMTP_HOST", "").strip()
    remetente_smtp = remetente_smtp or os.getenv("SMTP_USUARIO", "").strip()
    if host_smtp and remetente_smtp:
        return "smtp", host_smtp, remetente_smtp
    return None


@router.get("/api/consumo/me/fatura", summary="Minha fatura do mês (boleto e Pix com o consumo)")
def minha_fatura(user: Atleta, response: Response, mes: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}$")] = None):
    response.headers["Cache-Control"] = "no-store"
    dados = _publico(montar_fatura(UUID(user["id"]), mes))
    dados["envio_email_disponivel"] = _configuracao_email() is not None
    return success(dados)


def _reais(centavos: int) -> str:
    return f"R$ {centavos / 100:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


AVISO_ACADEMICO = ("NÃO PAGUE: esta fatura é apenas uma demonstração do WellFlix, um trabalho acadêmico da "
                   "disciplina de LabSoft. O boleto e o Pix não são reais e nenhum valor é cobrado.")
ASSUNTO_AVISO = "[NÃO PAGAR · trabalho acadêmico LabSoft]"


def _email_fatura(cliente: dict, fatura: dict) -> dict:
    """Assunto, texto e HTML do e-mail, sempre com o aviso de que não deve ser pago."""
    nome = html.escape(cliente["nome_completo"])
    valor = _reais(fatura["valor_centavos"])
    assunto = f"{ASSUNTO_AVISO} WellFlix · fatura de consumo {fatura['mes']} ({valor})"
    texto = (f"{AVISO_ACADEMICO}\n\n"
             f"Olá, {cliente['nome_completo']}!\n\nFatura de consumo de {fatura['mes']}: "
             f"{valor} (vencimento {fatura['boleto']['vencimento']}).\n\n"
             f"Boleto (linha digitável): {fatura['boleto']['linha_digitavel']}\n\n"
             f"Pix copia e cola: {fatura['pix']['copia_e_cola']}\n\n"
             f"{AVISO_ACADEMICO}\n")
    aviso_html = (f'<div style="border:2px solid #b45309;background:#fef3c7;color:#78350f;padding:14px 16px;'
                  f'border-radius:10px;font-size:15px;margin:0 0 18px"><strong>⚠️ {html.escape(AVISO_ACADEMICO)}</strong></div>')
    corpo = f"""<html><body style="font-family:Arial,sans-serif;color:#13201a">
{aviso_html}
<h2 style="color:#15803d">WellFlix · fatura de consumo {fatura['mes']}</h2>
<p>Olá, {nome}! Valor: <strong>{valor}</strong>, vencimento {fatura['boleto']['vencimento']}.</p>
<h3>Boleto (demonstrativo)</h3><p style="font-family:monospace;font-size:15px">{fatura['boleto']['linha_digitavel']}</p>
<h3>Pix (demonstrativo)</h3><p>{{qr}}</p>
<p style="font-family:monospace;font-size:12px;word-break:break-all">{fatura['pix']['copia_e_cola']}</p>
{aviso_html}
</body></html>"""
    return {"assunto": assunto, "texto": texto, "html": corpo}


def _falha_envio():
    return HTTPException(502, detail={"code": "EMAIL_FAILED", "message": "Não foi possível enviar a fatura por e-mail agora."})


def _enviar_apps_script(url: str, usuario_id: UUID, cliente: dict, fatura: dict, conteudo: dict):
    solicitacao = secrets.token_urlsafe(32)
    codigo_hash = sha256(solicitacao.encode("ascii")).digest()
    dados = {
        "email": cliente["email"],
        "assunto": conteudo["assunto"],
        "texto": conteudo["texto"],
        "qr_png_base64": base64.b64encode(fatura["pix"]["_qr_png"]).decode("ascii"),
    }
    with connection() as conn:
        conn.execute("DELETE FROM faturas_email WHERE expira_em <= clock_timestamp()")
        criado = conn.execute(
            """
            INSERT INTO faturas_email (usuario_id, codigo_hash, expira_em, dados)
            VALUES (%s, %s, clock_timestamp() + interval '90 seconds', %s)
            ON CONFLICT (usuario_id) DO UPDATE
            SET codigo_hash = EXCLUDED.codigo_hash, expira_em = EXCLUDED.expira_em, dados = EXCLUDED.dados
            WHERE faturas_email.expira_em <= clock_timestamp()
            RETURNING usuario_id
            """,
            (usuario_id, codigo_hash, Jsonb(dados)),
        ).fetchone()
    if not criado:
        raise HTTPException(429, detail={"code": "EMAIL_RECENT", "message": "Há um envio recente para esta conta. Aguarde um instante antes de tentar novamente."})

    # O script volta à Identidade para resgatar o pedido, então a transação
    # acima precisa estar confirmada antes da chamada de rede.
    try:
        resposta = httpx.post(url, json={"solicitacao": solicitacao}, timeout=45)
        if resposta.status_code in {302, 303}:
            destino = resposta.headers.get("location", "")
            endereco = urlparse(destino)
            if endereco.scheme != "https" or endereco.netloc != "script.googleusercontent.com":
                log.warning("Redirecionamento inesperado na resposta do Apps Script.")
                raise _falha_envio()
            resposta = httpx.get(destino, timeout=15)
        resposta.raise_for_status()
        confirmacao = resposta.json()
        if not isinstance(confirmacao, dict) or confirmacao.get("ok") is not True:
            log.warning("O Apps Script não confirmou o envio da fatura.")
            raise _falha_envio()
    except (httpx.HTTPError, ValueError) as error:
        log.warning("Falha na comunicação com o Apps Script (%s).", type(error).__name__)
        raise _falha_envio() from error
    finally:
        # Se o script já resgatou, a linha só retém o prazo contra cliques repetidos.
        with connection() as conn:
            pendente = conn.execute(
                "DELETE FROM faturas_email WHERE codigo_hash = %s AND dados IS NOT NULL RETURNING usuario_id",
                (codigo_hash,),
            ).fetchone()
    if pendente:
        log.warning("O Apps Script confirmou o envio sem resgatar a fatura.")
        raise _falha_envio()


@router.post("/api/consumo/fatura/email/resgatar", include_in_schema=False)
def resgatar_fatura_email(pedido: ResgateDeFatura, response: Response):
    codigo_hash = sha256(pedido.solicitacao.encode("ascii")).digest()
    with connection() as conn:
        row = conn.execute(
            """
            WITH pedido AS (
                SELECT usuario_id, dados
                FROM faturas_email
                WHERE codigo_hash = %s AND expira_em > clock_timestamp() AND dados IS NOT NULL
                FOR UPDATE
            )
            UPDATE faturas_email AS fatura
            SET dados = NULL
            FROM pedido
            WHERE fatura.usuario_id = pedido.usuario_id
            RETURNING pedido.dados
            """,
            (codigo_hash,),
        ).fetchone()
    if not row:
        raise HTTPException(404, detail={"code": "EMAIL_REQUEST_NOT_FOUND", "message": "Solicitação de envio indisponível."})
    response.headers["Cache-Control"] = "no-store"
    return success(row["dados"])


def _enviar_brevo(chave: str, remetente: str, cliente: dict, fatura: dict, conteudo: dict):
    corpo = {
        "sender": {"name": "WellFlix (trabalho acadêmico)", "email": remetente},
        "to": [{"email": cliente["email"], "name": cliente["nome_completo"]}],
        "subject": conteudo["assunto"],
        "textContent": conteudo["texto"],
        "htmlContent": conteudo["html"].replace("{qr}", "QR code do Pix em anexo (qrcode-pix-demonstrativo.png)."),
        "attachment": [{"name": "qrcode-pix-demonstrativo.png",
                        "content": base64.b64encode(fatura["pix"]["_qr_png"]).decode()}],
    }
    try:
        resposta = httpx.post("https://api.brevo.com/v3/smtp/email", timeout=20, headers={"api-key": chave}, json=corpo)
        resposta.raise_for_status()
        confirmacao = resposta.json()
    except httpx.HTTPStatusError as error:
        log.warning("Brevo recusou o envio da fatura (HTTP %s).", error.response.status_code)
        raise _falha_envio() from error
    except (httpx.RequestError, ValueError) as error:
        log.warning("Falha na comunicação com a Brevo (%s).", type(error).__name__)
        raise _falha_envio() from error
    if resposta.status_code != 201 or not isinstance(confirmacao, dict) or not confirmacao.get("messageId"):
        log.warning("Brevo respondeu sem confirmar o envio da fatura (HTTP %s).", resposta.status_code)
        raise _falha_envio()


def _enviar_smtp(host: str, remetente: str, cliente: dict, fatura: dict, conteudo: dict):
    mensagem = EmailMessage()
    mensagem["Subject"] = conteudo["assunto"]
    mensagem["From"] = remetente
    mensagem["To"] = cliente["email"]
    mensagem.set_content(conteudo["texto"])
    mensagem.add_alternative(conteudo["html"].replace(
        "{qr}", '<img src="cid:qrpix" alt="QR code Pix demonstrativo" width="220" height="220">'), subtype="html")
    mensagem.get_payload()[1].add_related(fatura["pix"]["_qr_png"], "image", "png", cid="<qrpix>")
    try:
        with smtplib.SMTP(host, int(os.getenv("SMTP_PORT", "587")), timeout=20) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            if os.getenv("SMTP_USUARIO"):
                smtp.login(os.getenv("SMTP_USUARIO"), os.getenv("SMTP_SENHA", ""))
            smtp.send_message(mensagem)
    except (smtplib.SMTPException, OSError, ValueError) as error:
        log.warning("Falha no envio da fatura por SMTP (%s).", type(error).__name__)
        raise _falha_envio() from error


@router.post("/api/consumo/me/fatura/email", summary="Enviar minha fatura por e-mail (demonstrativa, não pagar)")
def enviar_fatura(user: Atleta, mes: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}$")] = None):
    configuracao = _configuracao_email()
    if not configuracao:
        raise HTTPException(503, detail={"code": "EMAIL_DISABLED",
                                         "message": "O envio de e-mail não está configurado neste servidor."})
    usuario_id = UUID(user["id"])
    cliente = _dados_cliente(usuario_id)
    fatura = montar_fatura(usuario_id, mes)
    conteudo = _email_fatura(cliente, fatura)
    transporte, destino, remetente = configuracao
    if transporte == "apps_script":
        _enviar_apps_script(destino, usuario_id, cliente, fatura, conteudo)
    elif transporte == "brevo":
        _enviar_brevo(destino, remetente, cliente, fatura, conteudo)
    else:
        _enviar_smtp(destino, remetente, cliente, fatura, conteudo)
    return success({"enviado_para": cliente["email"], "mes": fatura["mes"]})
