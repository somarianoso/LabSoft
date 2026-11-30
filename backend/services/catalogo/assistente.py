"""Assistente de dúvidas da WellFlix (chat de contato).

Modo híbrido: o frontend sempre tem respostas locais. Esta rota só usa a
Claude quando ``ANTHROPIC_API_KEY`` está configurada no serviço de catálogo;
sem a chave ela responde 503 e o navegador continua no modo local.

Não cria tabelas: lê apenas vídeos publicados e categorias que o catálogo já
guarda, para que o assistente indique conteúdos reais.

Variáveis de ambiente:
    ANTHROPIC_API_KEY        chave da API (sem ela, o assistente fica desligado)
    ASSISTENTE_MODELO        modelo usado (padrão: claude-opus-5-5)
    ASSISTENTE_LIMITE_MINUTO mensagens por IP a cada minuto (padrão: 8)
"""

import logging
import os
import threading
import time
from collections import defaultdict, deque
from typing import Literal

import anthropic
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from backend.services.shared.config import success
from backend.services.shared.database import connection_factory

router = APIRouter()
connection = connection_factory("catalogo")
log = logging.getLogger("wellflix.assistente")

MODEL = os.getenv("ASSISTENTE_MODELO", "claude-opus-5-5")
RATE_PER_MINUTE = int(os.getenv("ASSISTENTE_LIMITE_MINUTO", "8"))
CATALOG_TTL_SECONDS = 600

SYSTEM_PROMPT = """Você é o assistente da WellFlix, uma plataforma brasileira de vídeos de \
treino, nutrição e recuperação publicados por profissionais verificados.

Responda em português do Brasil, em no máximo 4 frases curtas, com tom simpático e direto. \
Use só as informações abaixo e o catálogo enviado. Se não souber, diga que não tem essa \
informação e sugira falar com o suporte pelo e-mail suporte@wellflix.com.br. Nunca invente \
preços, vídeos, profissionais ou funcionalidades. Você não dá diagnóstico médico: para dor ou \
lesão, recomende procurar um profissional de saúde.

Como a plataforma funciona:
- Planos mensais: Básico R$ 29 (2 categorias), Pro R$ 59 (6 categorias, o mais escolhido) e \
Premium R$ 89 (todas as categorias e lembretes de novas postagens por WhatsApp). Todos incluem \
avaliações e comentários. Pagamento por cartão, Pix ou boleto; dá para cancelar quando quiser \
em Planos.
- Explorar: busca por vídeo, categoria, avaliação ou profissional.
- Minhas trilhas: o atleta monta sequências de vídeos, públicas ou privadas, e acompanha o progresso.
- Meu perfil: histórico, “continuar assistindo” e alteração do nome.
- Configurações (ícone de engrenagem): tema claro/escuro, tamanho do texto, densidade das \
listas, velocidade padrão do player e retomar de onde parou.
- Profissionais publicam pelo Estúdio do criador; cada vídeo passa por moderação antes de aparecer.
- Para entrar ou criar conta, use os botões Entrar e Começar grátis no topo.

Ao indicar vídeos, cite o título exato do catálogo."""


class ChatMessage(BaseModel):
    papel: Literal["usuario", "assistente"]
    texto: str = Field(min_length=1, max_length=600)


class ChatRequest(BaseModel):
    mensagens: list[ChatMessage] = Field(min_length=1, max_length=12)


_client: anthropic.Anthropic | None = None
_catalog_cache: tuple[float, str] = (0.0, "")
_hits: dict[str, deque] = defaultdict(deque)
_lock = threading.Lock()


def _enabled() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY"))


def _get_client() -> anthropic.Anthropic:
    global _client
    if _client is None:
        _client = anthropic.Anthropic(timeout=30.0, max_retries=1)
    return _client


def _allow(ip: str) -> bool:
    now = time.monotonic()
    with _lock:
        hits = _hits[ip]
        while hits and now - hits[0] > 60:
            hits.popleft()
        if len(hits) >= RATE_PER_MINUTE:
            return False
        hits.append(now)
        return True


def _catalog_text() -> str:
    """Resumo dos vídeos publicados, guardado por alguns minutos (e no cache de prompt)."""
    global _catalog_cache
    cached_at, text = _catalog_cache
    if text and time.monotonic() - cached_at < CATALOG_TTL_SECONDS:
        return text
    with connection() as conn:
        rows = conn.execute("""
            SELECT v.titulo, v.duracao_segundos,
                   COALESCE(string_agg(c.nome, ', ' ORDER BY c.nome), 'Sem categoria') AS categorias
            FROM videos v
            LEFT JOIN categorias_video cv ON cv.video_id = v.id
            LEFT JOIN categorias c ON c.id = cv.categoria_id
            WHERE v.situacao = 'publicado'
            GROUP BY v.id
            ORDER BY v.titulo
            LIMIT 150
        """).fetchall()
    lines = [f"- {r['titulo']} ({r['categorias']}, {max(1, round(r['duracao_segundos'] / 60))} min)" for r in rows]
    text = "Catálogo publicado agora:\n" + ("\n".join(lines) or "- (nenhum vídeo publicado)")
    _catalog_cache = (time.monotonic(), text)
    return text


@router.get("/api/assistente/status", summary="O assistente com IA está ativo?")
def status_assistente():
    return success({"ia": _enabled()})


@router.post("/api/assistente/chat", summary="Conversar com o assistente de dúvidas")
def conversar(body: ChatRequest, request: Request):
    if not _enabled():
        raise HTTPException(503, detail={"code": "ASSISTANT_DISABLED", "message": "Assistente com IA desativado."})
    if body.mensagens[-1].papel != "usuario":
        raise HTTPException(422, detail={"code": "INVALID_CHAT", "message": "A última mensagem deve ser do usuário."})
    ip = request.client.host if request.client else "desconhecido"
    if not _allow(ip):
        raise HTTPException(429, detail={"code": "TOO_MANY_MESSAGES", "message": "Muitas mensagens seguidas. Aguarde um minuto."})

    # A API exige alternância usuário/assistente começando pelo usuário.
    messages: list[dict] = []
    for item in body.mensagens:
        role = "user" if item.papel == "usuario" else "assistant"
        if not messages and role == "assistant":
            continue
        if messages and messages[-1]["role"] == role:
            messages[-1]["content"] += "\n" + item.texto
        else:
            messages.append({"role": role, "content": item.texto})

    try:
        response = _get_client().beta.messages.create(
            model=MODEL,
            max_tokens=2000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "low"},
            cache_control={"type": "ephemeral"},
            system=[
                {"type": "text", "text": SYSTEM_PROMPT},
                {"type": "text", "text": _catalog_text()},
            ],
            messages=messages,
        )
    except anthropic.RateLimitError:
        raise HTTPException(429, detail={"code": "ASSISTANT_BUSY", "message": "O assistente está ocupado. Tente de novo em instantes."})
    except (anthropic.APIStatusError, anthropic.APIConnectionError):
        log.exception("Falha ao consultar o assistente")
        raise HTTPException(502, detail={"code": "ASSISTANT_ERROR", "message": "Não foi possível responder agora."})

    if response.stop_reason == "refusal":
        answer = "Não consigo ajudar com isso por aqui. Para outras dúvidas, escreva para suporte@wellflix.com.br."
    else:
        answer = "".join(block.text for block in response.content if block.type == "text").strip()
    if not answer:
        raise HTTPException(502, detail={"code": "ASSISTANT_EMPTY", "message": "Não foi possível responder agora."})
    return success({"resposta": answer, "origem": "ia"})
