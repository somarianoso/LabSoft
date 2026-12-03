from datetime import datetime, timedelta, timezone

import jwt
from fastapi import HTTPException

from backend.services.shared import clients
from backend.services.shared.auth import ISSUER, _secret

MEDIA_AUDIENCE = "wellflix-catalogo-midia"
PREVIEW_SECONDS = 45


def motivo_amostra(video, viewer, papel):
    if viewer is None:
        return "visitante"
    if papel == "moderador" and papel in viewer["roles"]:
        return None
    if papel == "profissional" and papel in viewer["roles"] and str(video["profissional_id"]) == viewer["id"]:
        return None
    if papel != "atleta" or papel not in viewer["roles"]:
        return "perfil"

    plan = clients.call("conta", "GET", "/api/assinaturas/atual", caller="catalogo", user_token=viewer["token"])
    if not plan or plan.get("situacao") not in {"ativa", "pendente_pagamento"}:
        return "sem_plano"
    if plan.get("codigo_plano") == "premium" or ("limite_categorias" in plan and plan["limite_categorias"] is None):
        return None
    selected = {str(category["id"]) for category in plan.get("categorias", [])}
    return None if selected.intersection(map(str, video["categorias"])) else "fora_do_plano"


def emitir_acesso_midia(video_id):
    # O player nativo faz requisições Range sem o cabeçalho de autorização do app.
    return jwt.encode({
        "iss": ISSUER,
        "aud": MEDIA_AUDIENCE,
        "sub": str(video_id),
        "exp": datetime.now(timezone.utc) + timedelta(hours=1),
    }, _secret(), algorithm="HS256")


def verificar_acesso_midia(video_id, acesso):
    if acesso:
        try:
            jwt.decode(acesso, _secret(), algorithms=["HS256"], issuer=ISSUER,
                       audience=MEDIA_AUDIENCE, subject=str(video_id), options={"require": ["exp", "sub"]})
            return
        except jwt.InvalidTokenError:
            pass
    raise HTTPException(403, detail={"code": "MEDIA_ACCESS_REQUIRED", "message": "Abra o vídeo com um plano que inclua este conteúdo."})
