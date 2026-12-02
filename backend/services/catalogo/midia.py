import os
import re
import threading
from collections import OrderedDict
from pathlib import PureWindowsPath
from urllib.parse import quote

import av
from av.stream import Disposition
from fastapi import HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from backend.services.shared.database import connection_factory

connection = connection_factory("catalogo")
BLOCK_SIZE = 1024 * 1024
MAX_FILE_SIZE = 100 * BLOCK_SIZE


def validate_mp4(upload: UploadFile):
    source = upload.file
    size = source.seek(0, 2)
    source.seek(0)
    if size > MAX_FILE_SIZE:
        raise HTTPException(413, detail={"code": "FILE_TOO_LARGE", "message": "O limite por vídeo é 100 MiB."})
    name = PureWindowsPath(upload.filename or "").name
    invalid = HTTPException(422, detail={"code": "INVALID_MP4", "message": "Selecione um arquivo MP4 com uma faixa de vídeo válida."})
    header = source.read(12)
    if not name.lower().endswith(".mp4") or header[4:8] != b"ftyp" or header[8:12] == b"qt  ":
        raise invalid
    source.seek(0)
    try:
        with av.open(source, mode="r", format="mov") as media:
            tracks = [s for s in media.streams.video if not (s.disposition & Disposition.attached_pic)
                      and s.codec_context.width > 0 and s.codec_context.height > 0]
            if not tracks or not any(packet.size for packet in media.demux(tracks[0])):
                raise invalid
    except (av.FFmpegError, ValueError) as error:
        raise invalid from error
    source.seek(0)
    name = re.sub(r'[^\w.() -]', "_", name[:-4]).strip(". ")[:160] or "video"
    return name + ".mp4", size


def store_file(cur, video_id, upload, name, size):
    cur.execute("INSERT INTO video_arquivos (video_id, nome, tamanho) VALUES (%s, %s, %s)", (video_id, name, size))
    for number, block in enumerate(iter(lambda: upload.file.read(BLOCK_SIZE), b"")):
        cur.execute("INSERT INTO video_blocos (video_id, numero, conteudo) VALUES (%s, %s, %s)", (video_id, number, block))


def byte_range(header, size):
    if header is None:
        return 0, size - 1
    match = re.fullmatch(r"bytes=([0-9]{0,18})-([0-9]{0,18})", header.strip(), re.IGNORECASE)
    if match:
        first, last = match.groups()
        if first:
            start = int(first)
            end = min(int(last), size - 1) if last else size - 1
            if start <= end:
                return start, end
        elif last and int(last):
            return max(size - int(last), 0), size - 1
    raise HTTPException(416, headers={"Content-Range": f"bytes */{size}"},
                        detail={"code": "INVALID_RANGE", "message": "Intervalo de bytes indisponível."})


BLOCOS_POR_LOTE = 3
QUALIDADES = ("240p", "360p", "480p", "720p", "1080p")


class _CacheBlocos:
    """Cache em memória (LRU) dos blocos de vídeo mais assistidos.

    Os blocos de um vídeo publicado não mudam, então podem ser reaproveitados
    entre requisições. Limite em MIDIA_CACHE_MB (padrão 128 MB; 0 desliga).
    """

    def __init__(self, limite_bytes):
        self.limite, self.total = limite_bytes, 0
        self.itens: "OrderedDict[tuple, bytes]" = OrderedDict()
        self.trava = threading.Lock()

    def obter(self, chave):
        with self.trava:
            valor = self.itens.get(chave)
            if valor is not None:
                self.itens.move_to_end(chave)
            return valor

    def guardar(self, chave, valor):
        if self.limite <= 0 or len(valor) > self.limite:
            return
        with self.trava:
            if chave in self.itens:
                return
            self.itens[chave] = valor
            self.total += len(valor)
            while self.total > self.limite:
                _, antigo = self.itens.popitem(last=False)
                self.total -= len(antigo)


cache_blocos = _CacheBlocos(int(os.getenv("MIDIA_CACHE_MB", "128")) * 1024 * 1024)


def _buscar_blocos(video_id, qualidade, primeiro, ultimo):
    with connection() as conn:
        if qualidade:
            rows = conn.execute(
                "SELECT numero, conteudo FROM video_versao_blocos WHERE video_id = %s AND qualidade = %s "
                "AND numero BETWEEN %s AND %s ORDER BY numero", (video_id, qualidade, primeiro, ultimo)).fetchall()
        else:
            rows = conn.execute(
                "SELECT numero, conteudo FROM video_blocos WHERE video_id = %s AND numero BETWEEN %s AND %s ORDER BY numero",
                (video_id, primeiro, ultimo)).fetchall()
    return {row["numero"]: bytes(row["conteudo"]) for row in rows}


def read_blocks(video_id, start, end, qualidade=None):
    """Entrega os bytes pedidos, do cache ou do banco.

    O primeiro lote tem 1 bloco (o vídeo começa logo); os seguintes, até 3.
    A conexão volta ao pool entre um lote e outro.
    """
    numero, ultimo = start // BLOCK_SIZE, end // BLOCK_SIZE
    tamanho_lote, lote = 1, {}
    while numero <= ultimo:
        bloco = lote.pop(numero, None) or cache_blocos.obter((str(video_id), qualidade or "", numero))
        if bloco is None:
            fim_lote = min(numero + tamanho_lote - 1, ultimo)
            lote = _buscar_blocos(video_id, qualidade, numero, fim_lote)
            for n, conteudo in lote.items():
                cache_blocos.guardar((str(video_id), qualidade or "", n), conteudo)
            tamanho_lote = BLOCOS_POR_LOTE
            bloco = lote.pop(numero, None)
            if bloco is None:
                return
        offset = numero * BLOCK_SIZE
        yield bloco[max(0, start - offset):end - offset + 1]
        numero += 1


def media_response(video_id, range_header, *, preview=False, download=False, qualidade=None):
    states = ["aguardando_revisao", "rejeitado"] if preview else ["publicado"]
    with connection() as conn:
        row = None
        if qualidade:
            row = conn.execute(
                "SELECT a.nome, a.tamanho FROM video_versoes a JOIN videos v ON v.id = a.video_id "
                "WHERE a.video_id = %s AND a.qualidade = %s AND v.situacao = ANY(%s)", (video_id, qualidade, states),
            ).fetchone()
            if not row:
                qualidade = None  # sem essa versão: entrega a padrão
        if not row:
            row = conn.execute(
                "SELECT a.nome, a.tamanho FROM video_arquivos a JOIN videos v ON v.id = a.video_id "
                "WHERE a.video_id = %s AND v.situacao = ANY(%s)", (video_id, states),
            ).fetchone()
    if not row:
        raise HTTPException(404, detail={"code": "VIDEO_NOT_FOUND", "message": "Vídeo indisponível."})
    size = row["tamanho"]
    start, end = byte_range(range_header, size)
    disposition = "attachment" if download else "inline"
    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(end - start + 1),
        "Content-Disposition": f"{disposition}; filename*=UTF-8''{quote(row['nome'], safe='')}",
        "Cache-Control": "private, no-store",
    }
    if range_header is not None:
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    return StreamingResponse(read_blocks(video_id, start, end, qualidade), media_type="video/mp4",
                             headers=headers, status_code=206 if range_header is not None else 200)


def video_dimensions(upload: UploadFile):
    """Largura, altura e taxa (kbps) do MP4 enviado como nova versão."""
    source = upload.file
    source.seek(0)
    with av.open(source, mode="r", format="mov") as media:
        stream = next(s for s in media.streams.video if not (s.disposition & Disposition.attached_pic))
        width, height = stream.codec_context.width, stream.codec_context.height
        duration = float(media.duration / av.time_base) if media.duration else 0
    source.seek(0, 2)
    size = source.tell()
    source.seek(0)
    kbps = round(size * 8 / duration / 1000) if duration else None
    return width, height, kbps


def store_version(cur, video_id, qualidade, upload, name, size, width, height, kbps):
    cur.execute(
        "INSERT INTO video_versoes (video_id, qualidade, largura, altura, taxa_kbps, nome, tamanho) VALUES (%s, %s, %s, %s, %s, %s, %s)",
        (video_id, qualidade, width, height, kbps, name, size),
    )
    for number, block in enumerate(iter(lambda: upload.file.read(BLOCK_SIZE), b"")):
        cur.execute("INSERT INTO video_versao_blocos (video_id, qualidade, numero, conteudo) VALUES (%s, %s, %s, %s)",
                    (video_id, qualidade, number, block))
