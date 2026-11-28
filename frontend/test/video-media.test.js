import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

let server, services;
before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    server: { middlewareMode: true }, appType: "custom",
  });
  services = await server.ssrLoadModule("/src/services/wellflix.js");
});
after(async () => { await server?.close(); });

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
