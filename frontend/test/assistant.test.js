import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

let server, assistant;
before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    server: { middlewareMode: true }, appType: "custom",
  });
  assistant = await server.ssrLoadModule("/src/services/assistant.js");
});
after(async () => { await server?.close(); });

const video = (title, category, minutes, rating = 4, extra = {}) =>
  Object.assign([title, category, `${minutes} min`, "/img.png"], { rating, categories: [category], ...extra });
const catalog = [
  video("Prevenção de lesões no joelho", "Lesões", 27, 4.8),
  video("Mobilidade de tornozelo", "Lesões", 12, 4.9),
  video("Hipertrofia inteligente: peito e tríceps", "Musculação", 32, 5),
  video("Core forte em 15 minutos", "Musculação", 15, 5),
  video("Yoga para mobilidade do quadril", "Yoga", 24, 4.3),
  video("Alongamento noturno para dormir melhor", "Recuperação", 10, 3.3),
];
const search = (query) => {
  const parsed = assistant.parseSearch(query);
  return catalog.filter((item) => assistant.matchesVideo(item, parsed)).map((item) => item[0]);
};

test("entende categoria por sinônimo e duração curta", () => {
  const parsed = assistant.parseSearch("Treino curto pra dor no joelho");
  assert.equal(parsed.category, "Lesões");
  assert.equal(parsed.maxMinutes, 15);
  assert.deepEqual(search("Treino curto pra dor no joelho"), ["Mobilidade de tornozelo"]);
});

test("palavra-gatilho não casa com parte de outra palavra", () => {
  assert.ok(!search("dor no joelho").includes("Alongamento noturno para dormir melhor"));
});

test("aceita minutos explícitos e acentos", () => {
  assert.deepEqual(search("musculação até 20 minutos"), ["Core forte em 15 minutos"]);
  assert.deepEqual(search("MUSCULACAO 20 min"), ["Core forte em 15 minutos"]);
});

test("busca por título continua funcionando", () => {
  assert.deepEqual(search("Hipertrofia inteligente"), ["Hipertrofia inteligente: peito e tríceps"]);
  assert.deepEqual(search("quadril"), ["Yoga para mobilidade do quadril"]);
  assert.equal(assistant.hasSmartFilters(assistant.parseSearch("quadril")), false);
});

test("chat local responde planos com atalho", () => {
  const answer = assistant.localAnswer("Quanto custa o plano Pro?");
  assert.match(answer.text, /R\$ 59/);
  assert.equal(answer.actions[0].page, "planos");
});

test("chat local indica vídeos reais do catálogo", () => {
  const answer = assistant.localAnswer("me recomenda um treino de yoga", catalog);
  assert.deepEqual(answer.videos.map((item) => item[0]), ["Yoga para mobilidade do quadril"]);
  assert.equal(answer.actions[0].page, "explorar");
});

test("chat orienta iniciantes e leva para treinos curtos", () => {
  const answer = assistant.localAnswer("Sou iniciante, por onde começo?");
  assert.match(answer.text, /até 15 min/);
  assert.deepEqual(answer.actions[0].payload, { query: "treino curto" });
  assert.equal(assistant.parseSearch("treino curto").maxMinutes, 15);
});

test("chat local admite quando não sabe", () => {
  assert.match(assistant.localAnswer("qual a capital da França?").text, /suporte@wellflix\.com\.br/);
});
