"""Baixa fotos gratuitas (Pexels) e aplica a identidade visual da WellFlix.

    pip install pillow
    python scripts/gerar_fotos.py

Saída em frontend/public/assets/:
  capas/<categoria>-<n>.webp            1280x800 (16:10), usadas nos cards de vídeo
  profissionais/profissional-<n>.webp   640x640, retratos dos profissionais

Tratamento (split-tone): cores naturais, com o verde da marca entrando nas
sombras, leve banho de verde, vinheta escura e brilho verde no canto.
As fotos originais ficam em cache fora do repositório (--cache) e os créditos
em docs/produto/Créditos das fotos.md. Licença Pexels: uso livre, inclusive
comercial, com edição permitida e sem exigir atribuição (https://www.pexels.com/license/).
"""

import argparse
import tempfile
import urllib.request
from pathlib import Path

from PIL import Image, ImageChops, ImageEnhance, ImageOps

RAIZ = Path(__file__).resolve().parent.parent
ASSETS = RAIZ / "frontend" / "public" / "assets"

# id da foto no Pexels -> foco vertical do recorte (0 = topo, 0.5 = centro)
CAPAS = {
    "musculacao": [(863926, 0.3), (6285246, 0.4), (6551078, 0.45)],
    "yoga": [(6922186, 0.55), (5262299, 0.5), (4057839, 0.55)],
    "basquete": [(8084840, 0.45), (10951853, 0.4), (13820499, 0.6)],
    "recuperacao": [(6815686, 0.5), (5485460, 0.55), (6922119, 0.55)],
    "lesoes": [(7339492, 0.5), (7339493, 0.5), (4587359, 0.55)],
    "nutricao": [(1860208, 0.5), (15913488, 0.5), (17597421, 0.5)],
    "geral": [(4662354, 0.45), (4853325, 0.5), (11674389, 0.4)],
}

# Comida fica com as cores naturais (verde demais tira o apetite).
CATEGORIAS_NATURAIS = {"nutricao"}

# Retratos: 12 pessoas diferentes (nenhum modelo se repete), de várias idades e
# origens, em tom acolhedor. Ordem: 6 mulheres (1-6) e 6 homens (7-12); o
# frontend usa esses dois grupos em frontend/src/services/wellflix.js.
RETRATOS = [
    (6454159, 0.15), (3757941, 0.2), (6283374, 0.25), (6311269, 0.1), (6787215, 0.35), (4171762, 0.25),
    (3838941, 0.25), (5496594, 0.2), (7207546, 0.2), (6740141, 0.12), (12455720, 0.2), (6550852, 0.2),
]

PRETO, VERDE_ESCURO, VERDE_CLARO = "#040705", "#17502c", "#dcffd2"
BRILHO = (112, 240, 78)


def baixar(foto_id: int, cache: Path) -> Path:
    destino = cache / f"{foto_id}.jpg"
    if not destino.exists():
        url = f"https://images.pexels.com/photos/{foto_id}/pexels-photo-{foto_id}.jpeg?auto=compress&cs=tinysrgb&w=1600"
        pedido = urllib.request.Request(url, headers={"User-Agent": "wellflix-assets/1.0"})
        with urllib.request.urlopen(pedido, timeout=60) as resposta:
            destino.write_bytes(resposta.read())
    return destino


def recortar(imagem: Image.Image, largura: int, altura: int, foco_y: float) -> Image.Image:
    escala = max(largura / imagem.width, altura / imagem.height)
    imagem = imagem.resize((round(imagem.width * escala), round(imagem.height * escala)), Image.LANCZOS)
    x = (imagem.width - largura) // 2
    y = round((imagem.height - altura) * foco_y)
    return imagem.crop((x, y, x + largura, y + altura))


def mascara_radial(tamanho, centro, raio) -> Image.Image:
    """Máscara L cobrindo a imagem toda: 255 no centro, caindo suave até 0 no raio."""
    w, h = tamanho
    pw, ph = 160, max(1, round(160 * h / w))  # calcula pequeno e amplia (suave e rápido)
    cx, cy, r = centro[0] * pw / w, centro[1] * ph / h, raio * pw / w
    pixels = []
    for y in range(ph):
        for x in range(pw):
            d = min(1.0, (((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) ** 0.5) / r)
            pixels.append(round(255 * (1 - d * d * (3 - 2 * d))))  # smoothstep
    pequena = Image.new("L", (pw, ph))
    pequena.putdata(pixels)
    return pequena.resize((w, h), Image.BICUBIC)


def tratar(imagem: Image.Image, natural: bool = False) -> Image.Image:
    """Cores naturais puxadas para a marca (split-tone): o verde entra nas sombras.

    natural=True (comida) quase não tinge; o padrão tinge mais as sombras e leve
    o conjunto, mantendo pele, roupas e cenário reconhecíveis.
    """
    imagem = imagem.convert("RGB")
    cinza = ImageOps.autocontrast(imagem.convert("L"), cutoff=1)
    tritom = ImageOps.colorize(cinza, black=PRETO, white=VERDE_CLARO, mid=VERDE_ESCURO)
    base = ImageEnhance.Color(imagem).enhance(1.15 if natural else 0.92)
    base = ImageEnhance.Brightness(base).enhance(0.92 if natural else 0.9)
    # quanto mais escura a área, mais verde ela recebe
    forca_sombra = 0.12 if natural else 0.62
    sombras = ImageOps.invert(cinza).point(lambda v: round((v / 255) ** 1.4 * 255 * forca_sombra))
    resultado = Image.composite(tritom, base, sombras)
    # leve banho de verde no conjunto
    resultado = Image.blend(resultado, tritom, 0.05 if natural else 0.16)
    resultado = ImageEnhance.Contrast(resultado).enhance(1.08)

    w, h = resultado.size
    # vinheta: escurece as bordas
    vinheta = mascara_radial((w, h), (w / 2, h / 2), max(w, h) * 0.78)
    escuro = Image.new("RGB", (w, h), PRETO)
    resultado = Image.composite(resultado, escuro, vinheta.point(lambda v: 90 + v * 165 // 255))
    # brilho verde no canto inferior esquerdo (modo tela)
    brilho = Image.new("RGB", (w, h), BRILHO)
    mascara = mascara_radial((w, h), (w * 0.1, h * 0.95), max(w, h) * 0.55).point(lambda v: v * 70 // 255)
    resultado = Image.composite(ImageChops.screen(resultado, brilho), resultado, mascara)
    return resultado


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--cache", type=Path, default=Path(tempfile.gettempdir()) / "wellflix-fotos")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    (ASSETS / "capas").mkdir(parents=True, exist_ok=True)
    (ASSETS / "profissionais").mkdir(parents=True, exist_ok=True)

    for categoria, fotos in CAPAS.items():
        for n, (foto_id, foco) in enumerate(fotos, start=1):
            imagem = recortar(Image.open(baixar(foto_id, args.cache)), 1280, 800, foco)
            tratada = tratar(imagem, natural=categoria in CATEGORIAS_NATURAIS)
            tratada.save(ASSETS / "capas" / f"{categoria}-{n}.webp", "WEBP", quality=74, method=6)
    for n, (foto_id, foco) in enumerate(RETRATOS, start=1):
        imagem = recortar(Image.open(baixar(foto_id, args.cache)), 640, 640, foco)
        tratar(imagem).save(ASSETS / "profissionais" / f"profissional-{n}.webp", "WEBP", quality=76, method=6)
    total = sum(len(f) for f in CAPAS.values())
    print(f"{total} capas e {len(RETRATOS)} retratos em {ASSETS}")


if __name__ == "__main__":
    main()
