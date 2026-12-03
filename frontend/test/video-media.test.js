import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

let server, services, VideoCard, DownloadButton;
before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    server: { middlewareMode: true }, appType: "custom",
  });
  services = await server.ssrLoadModule("/src/services/wellflix.js");
  VideoCard = (await server.ssrLoadModule("/src/components/VideoCard.jsx")).default;
  DownloadButton = (await server.ssrLoadModule("/src/components/DownloadButton.jsx")).default;
});
after(async () => { await server?.close(); });

test("card explica apenas recomendações com categoria informada pelo Catálogo", () => {
  const renderCard = (category) => renderToStaticMarkup(React.createElement(VideoCard, {
    video: services.mapVideo({ titulo: "Alongamento", categoria_recomendacao: category }),
  }));
  const personalized = renderCard("Yoga");
  assert.match(personalized, /Por que este vídeo\?/);
  assert.match(personalized, /Seu histórico recente inclui a categoria Yoga/);
  assert.match(personalized, /aria-describedby=/);
  assert.doesNotMatch(renderCard(null), /Por que este vídeo\?/);
});

test("estúdio envia o arquivo e o token como multipart", async (t) => {
  const form = new FormData();
  form.append("arquivo", new Blob(["sample"], { type: "video/mp4" }), "aula.mp4");
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.ok(url.endsWith("/api/videos/upload"));
    assert.equal(options.body, form);
    assert.equal(options.headers.Authorization, "Bearer profissional");
    assert.equal(options.headers["Content-Type"], undefined);
    return { ok: true, json: async () => ({ data: { situacao: "aguardando_revisao" } }) };
  });
  assert.equal((await services.submitVideo(form, "profissional")).situacao, "aguardando_revisao");
});

test("player e download apontam para o Catálogo e preservam mídias legadas", () => {
  const id = "c1d9614e-8b38-4f26-9f4b-4944ea1b018d";
  const path = `/api/videos/${id}/midia`;
  const video = services.mapVideo({ id, url_conteudo: path });
  assert.equal(new URL(video.mediaUrl).pathname, path);
  assert.equal(video.downloadUrl, video.mediaUrl + "?download=1");
  for (const legacy of ["https://example.org/demo.mp4", "/media/demo.webm"]) {
    const mapped = services.mapVideo({ id, url_conteudo: legacy });
    assert.equal(mapped.mediaUrl, legacy);
    assert.equal(mapped.downloadUrl, null);
  }
});

test("download de mídia do Catálogo usa botão em vez de navegar para a API", () => {
  const id = "c1d9614e-8b38-4f26-9f4b-4944ea1b018d";
  const video = services.mapVideo({ id, url_conteudo: '/api/videos/' + id + '/midia' });
  const markup = renderToStaticMarkup(React.createElement(DownloadButton, { video }));
  assert.match(markup, /<button[^>]+type="button"[^>]*>Baixar vídeo<\/button>/);
  assert.doesNotMatch(markup, /<a\b|href=/);
});

test("prévia do upload usa credencial do moderador e entrega o arquivo ao player", async (t) => {
  const blob = new Blob(["mp4"], { type: "video/mp4" });
  const signal = new AbortController().signal;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.ok(url.endsWith("/api/videos/id/previa"));
    assert.equal(options.headers.Authorization, "Bearer moderador");
    assert.equal(options.signal, signal);
    return { ok: true, blob: async () => blob };
  });
  assert.equal(await services.getUploadedPreview("id", "moderador", signal), blob);
});

test("preferências esperam o progresso pendente da mesma conta", async (t) => {
  let confirmSave;
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(url);
    assert.equal(options.headers.Authorization, "Bearer atleta");
    if (options.method === "PUT") {
      assert.equal(options.keepalive, true);
      assert.equal(JSON.parse(options.body).posicao_segundos, 12.5);
      await new Promise((resolve) => { confirmSave = resolve; });
      return { ok: true, json: async () => ({ data: {} }) };
    }
    return { ok: true, json: async () => ({
      data: { continuar: { id: "vid", posicao_segundos: 12.5 }, recomendacoes: [] },
    }) };
  });
  const save = services.savePlayback("vid", "sessao", { posicao_segundos: 12.5 }, "atleta", true);
  const preferences = services.getPreferences("atleta", "vid");
  assert.equal(requests.length, 1);
  confirmSave();
  await save;
  assert.equal((await preferences).resume.resumeAt, 12.5);
  assert.ok(requests[1].endsWith("/api/preferencias/me?video_atual=vid"));
});
