"""Teste de aceitação em uma base de demonstração com os quatro serviços locais.
Execute depois dos seeds: python scripts/testar_atividade.py
"""
import os
from collections import Counter
from urllib.parse import urljoin
from urllib.request import urlopen
from uuid import uuid4

from demo_integracao import SENHA_DEMO, chamar, esperar, login


def request(service, method, path, token=None, **kwargs):
    status, result = chamar(service, method, path, token, **kwargs)
    assert 200 <= status < 300, (method, path, status, result)
    return result["data"]


def main():
    videos = request("catalogo", "GET", "/api/videos?q=Temporizador")
    assert len(videos) >= 10
    videos = [v for v in videos if v["duracao_segundos"] == 300][:10]
    assert len(videos) == 10
    for i in range(2):
        email = f"atividade.{uuid4().hex}@wellflix.test"
        request("identidade", "POST", "/api/atletas", json={
            "nome_completo": f"Teste de atividade {i}", "email": email,
            "cpf": f"{uuid4().int % 10**11:011}", "senha": SENHA_DEMO, "profissional": i == 1,
        })
        token = login(email, "atleta")
        if i == 1:
            professional_token = login(email, "profissional")
            esperar("perfil profissional criado", lambda: chamar("profissionais", "GET", "/api/profissionais/me", professional_token))
        assert not request("catalogo", "GET", "/api/avaliacoes/me", token)
        assert request("identidade", "GET", "/api/usuarios/me", token)["email"] == email
        assert not request("catalogo", "GET", "/api/atividade/me", token)["videos"]
        plans = request("conta", "GET", "/api/planos")
        plan = next(p for p in plans if p["limite_categorias"] is None)
        subscription = esperar("assinatura do atleta", lambda: chamar("conta", "POST", "/api/assinaturas", token,
            json={"codigo_plano": plan["codigo"], "metodo_pagamento": "pix"}))
        history = request("conta", "GET", "/api/assinaturas", token)
        assert [s["id"] for s in history] == [subscription["id"]]
        first = videos[0]["id"]
        trail = request("conta", "POST", "/api/trilhas", token, json={"nome": "Sessões de teste"})
        esperar("vídeo disponível na trilha", lambda: chamar("conta", "POST", f"/api/trilhas/{trail['id']}/videos",
            token, json={"video_id": first}))
        comment = request("catalogo", "POST", f"/api/videos/{first}/comentarios", token, json={"conteudo": "Sessão concluída."})
        request("catalogo", "DELETE", f"/api/videos/{first}/comentarios/{comment['id']}", token)
        professional = videos[0]["profissional_id"]
        request("profissionais", "POST", f"/api/profissionais/{professional}/seguir", token)
        request("profissionais", "DELETE", f"/api/profissionais/{professional}/seguir", token)
        for item in videos:
            url = urljoin(os.getenv("WELLFLIX_URL", "http://localhost:5173"), item["url_conteudo"])
            with urlopen(url, timeout=30) as response:
                assert response.read().startswith(bytes.fromhex("1a45dfa3"))
        counts = Counter()
        for sequence in range(5):
            for index in [2 * sequence, 2 * sequence + 1, i]:
                video = videos[index]["id"]
                request("catalogo", "GET", f"/api/videos/{video}")
                path = f"/api/videos/{video}/reproducoes"
                event = {"id": str(uuid4())}
                for _ in range(2):
                    request("catalogo", "POST", path, token, json=event)
                counts[video] += 1
            request("catalogo", "PUT", f"/api/videos/{video}/avaliacao", token, json={"gostou": sequence % 2 == 0})
            activity = request("catalogo", "GET", "/api/atividade/me", token)
            assert activity["ultimo"]["id"] == video
            assert activity["videos"][0]["id"] == videos[i]["id"]
            assert {v["id"]: v["vezes"] for v in activity["videos"]} == counts
            assert activity["sugestoes"]
            assert all(v["id"] not in counts for v in activity["sugestoes"])
            ratings = request("catalogo", "GET", "/api/avaliacoes/me", token)
            assert ratings == activity["avaliacoes"]
            assert [item["gostou"] for item in ratings] == [n % 2 == 0 for n in range(sequence, -1, -1)]
            assert float(activity["consumo"]["custo"]) > 0
    print("Dois atletas, dez vídeos e cinco sequências por atleta verificados.")


if __name__ == "__main__":
    main()
