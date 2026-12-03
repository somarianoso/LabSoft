import { apiRequest, serviceUrl } from "./api.js";

export const demoSessionKey = "wellflix-session";

function tokenExpired(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return !payload.exp || payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

export function readSession() {
  try {
    const value = JSON.parse(window.localStorage.getItem(demoSessionKey) || "null");
    if (!value?.accessToken || !value?.user) return null;
    if (value.user.roles?.includes("administrador") || tokenExpired(value.accessToken)) {
      window.localStorage.removeItem(demoSessionKey);
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  window.localStorage.setItem(demoSessionKey, JSON.stringify(session));
}

export function clearSession() {
  window.localStorage.removeItem(demoSessionKey);
}

export function videoId(video) {
  return video?.id || video?.backendId || null;
}

function isUploadedVideo(video) {
  return video.url_conteudo === `/api/videos/${video.id}/midia`;
}

export function mapVideo(video) {
  if (Array.isArray(video)) return video;
  const categories = (video.categorias || []).map((category) => category.nome);
  const category = categories[0] || "Conteúdo";
  const minutes = Math.max(1, Math.round((video.duracao_segundos || 0) / 60));
  const image = categoryImage(category, video.id || video.titulo);
  const tuple = [video.titulo, category, `${minutes} min`, image];
  const uploaded = isUploadedVideo(video);
  const mediaUrl = uploaded ? serviceUrl("catalog", video.url_conteudo) : video.url_conteudo;
  Object.assign(tuple, {
    id: video.id,
    backendId: video.id,
    description: video.descricao || "",
    professionalId: video.profissional_id,
    professional: video.profissional || "Profissional WellFlix",
    mediaUrl,
    downloadUrl: uploaded ? `${mediaUrl}?download=1` : null,
    categories,
    recommendationCategory: video.categoria_recomendacao,
    rating: Number(video.avaliacao_media || 0) * 5,
    totalRatings: video.total_avaliacoes || 0,
    status: video.situacao,
    qualities: video.qualidades || [],
    createdAt: video.data_criacao,
    comments: (video.comentarios || []).map((comment) => ({
      id: comment.id,
      authorId: comment.usuario_id,
      liked: comment.gostou ?? null,
      name: comment.usuario || "Atleta",
      text: comment.conteudo,
      initials: (comment.usuario || "Atleta").split(/[.\s_-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase(),
    })),
  });
  return tuple;
}

export function mapProfessional(professional) {
  const publishedVideos = Array.isArray(professional.videos) ? professional.videos.map(mapVideo) : [];
  return {
    id: professional.id,
    name: professional.nome_completo,
    specialty: professional.especialidade || "Profissional WellFlix",
    description: professional.biografia || "",
    categories: (professional.categorias || []).map((category) => category.nome),
    image: professionalImage(professional.id || professional.nome_completo, professional.nome_completo),
    rating: Number(professional.avaliacao_media || 0) * 5,
    followers: professional.seguidores || 0,
    videoCount: professional.quantidade_videos ?? (Array.isArray(professional.videos) ? publishedVideos.length : professional.videos || 0),
    videos: publishedVideos,
  };
}

export function mapPlan(plan) {
  const price = (plan.preco_mensal_centavos / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const categoryLimit = plan.limite_categorias ?? null;
  const benefits = [
    categoryLimit === null
      ? "Todas as categorias de consumo"
      : `${categoryLimit} categorias de consumo`,
    "Engajamento na comunidade: avaliações e comentários",
  ];
  if (plan.codigo === "premium") benefits.push("Lembretes de novas postagens (WhatsApp)");
  return {
    ...plan,
    id: plan.codigo,
    name: plan.nome,
    price: `R$ ${price} /mês`,
    description: plan.descricao,
    categoryLimit,
    benefits,
  };
}

/** Categorias para o público: só as que têm vídeo publicado (esconde as vazias). */
export async function getCategories() {
  return (await getCategoryRecords())
    .filter((category) => category.total_videos === undefined || category.total_videos > 0)
    .map((category) => category.nome);
}

export function getCategoryRecords() {
  return apiRequest("catalog", "/api/categorias");
}

export async function getVideos({ query, category, minRating } = {}) {
  const params = new URLSearchParams();
  if (query?.trim()) params.set("q", query.trim());
  if (category && category !== "Todos") params.set("categoria", category);
  if (minRating) params.set("avaliacao_minima", String(minRating / 5));
  if (!params.has("limite")) params.set("limite", "100");
  const queryString = `?${params}`;
  return (await apiRequest("catalog", `/api/videos${queryString}`)).map(mapVideo);
}

/** Com `token`, abrir o vídeo entra no consumo (tarifação) do cliente. */
export async function getVideo(id, token) {
  return mapVideo(await apiRequest("catalog", `/api/videos/${id}`, token ? { token } : {}));
}

export async function getVideoPlayback(id, role, token) {
  const query = new URLSearchParams({ papel: role });
  const playback = await apiRequest("catalog", `/api/videos/${id}/reproducao?${query}`, { token });
  const resolve = (url) => url?.startsWith(`/api/videos/${id}/`) ? serviceUrl("catalog", url) : url;
  return { ...playback, url: resolve(playback.url), download: resolve(playback.download) };
}

export function getMyVideoRating(id, token) {
  return apiRequest("catalog", `/api/videos/${id}/avaliacao/me`, { token });
}

export function getVideoRatingSummary(id) {
  return apiRequest("catalog", `/api/videos/${id}/avaliacoes/resumo`);
}

export async function getNextVideos(id) {
  return (await apiRequest("catalog", `/api/videos/${id}/proximos`)).map(mapVideo);
}

// A tela inicial deve ler o progresso que o player acabou de enviar ao sair.
const pendingPlayback = new Map();

export function savePlayback(videoId, sessionId, progress, token, keepalive = false) {
  const pending = pendingPlayback.get(token) || new Set();
  pendingPlayback.set(token, pending);
  const request = apiRequest("catalog", `/api/videos/${videoId}/reproducoes/${sessionId}`, {
    method: "PUT", body: progress, token, keepalive,
  });
  pending.add(request);
  return request.finally(() => {
    pending.delete(request);
    if (pending.size === 0) pendingPlayback.delete(token);
  });
}

export async function getPreferences(token, currentVideoId) {
  await Promise.allSettled(pendingPlayback.get(token) || []);
  const query = currentVideoId ? `?video_atual=${encodeURIComponent(currentVideoId)}` : "";
  const data = await apiRequest("catalog", `/api/preferencias/me${query}`, { token });
  const resume = data.continuar ? mapVideo(data.continuar) : null;
  if (resume) resume.resumeAt = data.continuar.posicao_segundos;
  return { resume, recommendations: data.recomendacoes.map(mapVideo) };
}

export function getMyAthleteProfile(token, signal) {
  return apiRequest("auth", "/api/atletas/me", { token, signal });
}

export function updateMyAthleteName(name, token) {
  return apiRequest("auth", "/api/atletas/me/perfil", {
    method: "PUT", token, body: { nome_completo: name },
  });
}

export function getMyInvoice(token, month, signal) {
  return apiRequest("auth", `/api/consumo/me/fatura${month ? `?mes=${month}` : ""}`, { token, signal });
}

export function getCurrentSubscription(token, signal) {
  return apiRequest("account", "/api/assinaturas/atual", { token, signal });
}

export function sendMyInvoiceByEmail(token, month) {
  return apiRequest("auth", `/api/consumo/me/fatura/email${month ? `?mes=${month}` : ""}`, { method: "POST", token });
}

export function getMyRatingHistory(token, signal) {
  return apiRequest("catalog", "/api/atletas/me/avaliacoes", { token, signal });
}

export async function getMyPlaybackHistory(token, signal) {
  await Promise.allSettled(pendingPlayback.get(token) || []);
  return apiRequest("catalog", "/api/atletas/me/historico", { token, signal });
}

export async function getProfessionals({ query, category } = {}) {
  const professionals = assignPortraits((await apiRequest("creator", "/api/profissionais")).map(mapProfessional));
  return professionals.filter((professional) =>
    (!category || category === "Todos" || professional.categories.includes(category)) &&
    (!query?.trim() || `${professional.name} ${professional.specialty} ${professional.categories.join(" ")}`
      .toLocaleLowerCase("pt-BR")
      .includes(query.trim().toLocaleLowerCase("pt-BR"))),
  );
}

export async function getPlans() {
  return (await apiRequest("account", "/api/planos")).map(mapPlan);
}

export async function getMyProfessional(token) {
  return mapProfessional(await apiRequest("creator", "/api/profissionais/me", { token }));
}

export function getMyProfessionalRecord(token) {
  return apiRequest("creator", "/api/profissionais/me", { token });
}

export async function getProfessional(id) {
  const [professional] = await Promise.all([
    apiRequest("creator", `/api/profissionais/${id}`).then(mapProfessional),
    ensurePortraits(),
  ]);
  return assignPortraits([professional])[0];
}

export async function followProfessional(id, token) {
  return apiRequest("creator", `/api/profissionais/${id}/seguir`, { method: "POST", token });
}

export async function getProfessionalFollowStatus(id, token) {
  return apiRequest("creator", `/api/profissionais/${id}/seguir`, { token });
}

export async function unfollowProfessional(id, token) {
  return apiRequest("creator", `/api/profissionais/${id}/seguir`, { method: "DELETE", token });
}

export async function getMySubmissions(token) {
  return (await apiRequest("catalog", "/api/videos/me", { token })).map(mapVideo);
}

export async function submitVideo(form, token) {
  return apiRequest("catalog", "/api/videos/upload", { method: "POST", body: form, token });
}

export async function getMyTrails(token) {
  const trails = await apiRequest("account", "/api/trilhas", { token });
  return Promise.all(trails.map(async (trail) => {
    const detail = await apiRequest("account", `/api/trilhas/${trail.id}`, { token });
    const videos = await Promise.all(detail.videos.map(async (entry) => {
      try {
        return await getVideo(entry.video_id);
      } catch {
        return null;
      }
    }));
    return { ...trail, name: trail.nome, videos: videos.filter(Boolean) };
  }));
}

export async function createTrail(name, video, token) {
  const id = videoId(video);
  const trail = await apiRequest("account", "/api/trilhas", {
    method: "POST",
    body: { nome: name, privacidade: "privada", video_id: id || undefined },
    token,
  });
  // O frontend e a Conta podem terminar o deploy em momentos diferentes.
  if (id && !trail.video_id) await addTrailVideo(trail.id, video, token);
  return { ...trail, name: trail.nome, videos: id ? [video] : [] };
}

export function addTrailVideo(trailId, video, token) {
  return apiRequest("account", `/api/trilhas/${trailId}/videos`, {
    method: "POST",
    body: { video_id: videoId(video) },
    token,
  });
}

export function deleteTrail(trailId, token) {
  return apiRequest("account", `/api/trilhas/${trailId}`, { method: "DELETE", token });
}

export function removeTrailVideo(trailId, videoId, token) {
  return apiRequest("account", `/api/trilhas/${trailId}/videos/${videoId}`, { method: "DELETE", token });
}

export async function getModerationVideos(status, token) {
  const query = new URLSearchParams({ situacao: status });
  const rows = await apiRequest("creator", `/api/moderacao/videos?${query}`, { token });
  return rows.map((video) => ({
    id: video.id,
    title: video.titulo,
    professional: video.profissional,
    category: video.categorias?.[0] || "Sem categoria",
    categories: video.categorias || [],
    date: new Date(video.data_criacao).toLocaleString("pt-BR"),
    duration: `${Math.floor(video.duracao_segundos / 60)}:${String(video.duracao_segundos % 60).padStart(2, "0")}`,
    image: categoryImage(video.categorias?.[0], video.id),
    status: video.situacao,
    previewUrl: isUploadedVideo(video) ? null : video.url_conteudo,
  }));
}

export function getUploadedPreview(id, token, signal) {
  return apiRequest("catalog", `/api/videos/${id}/previa`, { token, signal, responseType: "blob" });
}

export function decideModeration(videoId, decision, token) {
  return apiRequest("creator", `/api/moderacao/videos/${videoId}/decisao`, {
    method: "POST",
    body: { situacao: decision },
    token,
  });
}

export function archiveModeratedVideo(videoId, token) {
  return apiRequest("creator", `/api/moderacao/videos/${videoId}`, {
    method: "DELETE",
    token,
  });
}

// Fotos tratadas com as cores da marca por scripts/gerar_fotos.py (frontend/public/assets/).
const coverSlugs = {
  "musculação": "musculacao",
  yoga: "yoga",
  "nutrição": "nutricao",
  "recuperação": "recuperacao",
  basquete: "basquete",
  "lesões": "lesoes",
};
const coversPerCategory = 3;
const professionalPortraits = 12;

function stableHash(text) {
  let hash = 0;
  for (const char of String(text ?? "")) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

/** Capa da categoria; o `seed` (id do vídeo) escolhe uma das variações. */
export function categoryImage(category, seed = category) {
  const slug = coverSlugs[String(category || "").toLocaleLowerCase("pt-BR")] || "geral";
  return `/assets/capas/${slug}-${(stableHash(seed) % coversPerCategory) + 1}.webp`;
}

// Retratos de demonstração: 12 pessoas diferentes (scripts/gerar_fotos.py), em dois
// grupos para combinar com o primeiro nome (aproximação: nome terminado em "a").
// O ideal no futuro é o próprio profissional escolher a foto.
const portraitGroups = { a: [1, 2, 3, 4, 5, 6], o: [7, 8, 9, 10, 11, 12] };
const allPortraits = [...portraitGroups.a, ...portraitGroups.o];
const portraitRegistry = new Map(); // id do profissional -> retrato (sem repetição)
let portraitsReady = null;

function portraitUrl(index) {
  return `/assets/profissionais/profissional-${index}.webp`;
}

function portraitGroup(name) {
  const first = String(name || "").trim().split(/\s+/)[0]?.toLocaleLowerCase("pt-BR") || "";
  return first ? portraitGroups[first.endsWith("a") ? "a" : "o"] : allPortraits;
}

/** Dá a cada profissional da lista completa uma pessoa diferente, sempre a mesma. */
function assignPortraits(professionals) {
  const used = new Set(portraitRegistry.values());
  const sorted = [...professionals].filter((item) => item.id).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  for (const professional of sorted) {
    if (portraitRegistry.has(professional.id)) continue;
    const group = portraitGroup(professional.name);
    const start = stableHash(professional.id) % group.length;
    const order = [...group.slice(start), ...group.slice(0, start), ...allPortraits];
    const index = order.find((candidate) => !used.has(candidate)) ?? order[0];
    portraitRegistry.set(professional.id, index);
    used.add(index);
  }
  for (const professional of professionals) {
    if (portraitRegistry.has(professional.id)) professional.image = portraitUrl(portraitRegistry.get(professional.id));
  }
  return professionals;
}

/** Garante que os retratos foram distribuídos (uma chamada à lista de profissionais). */
export function ensurePortraits() {
  portraitsReady ||= apiRequest("creator", "/api/profissionais")
    .then((rows) => assignPortraits(rows.map(mapProfessional)))
    .catch(() => { portraitsReady = null; return []; });
  return portraitsReady;
}

/** Retrato do profissional; antes da lista carregar, usa um retrato do grupo pelo id. */
export function professionalImage(seed, name = "") {
  if (portraitRegistry.has(seed)) return portraitUrl(portraitRegistry.get(seed));
  const group = portraitGroup(name);
  return portraitUrl(group[stableHash(seed) % group.length]);
}

export async function addVideoComment(video, text, token) {
  return apiRequest("catalog", `/api/videos/${videoId(video)}/comentarios`, {
    method: "POST",
    body: { conteudo: text },
    token,
  });
}

export async function saveVideoRating(video, liked, token) {
  return apiRequest("catalog", `/api/videos/${videoId(video)}/avaliacao`, {
    method: "PUT",
    body: { gostou: liked },
    token,
  });
}
