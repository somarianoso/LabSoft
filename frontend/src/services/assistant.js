// Assistente leve da WellFlix.
// - Busca inteligente: entende frases como "treino curto pra joelho" sem
//   chamar servidor nenhum (sinônimos, duração e avaliação).
// - Chat de dúvidas: respostas locais instantâneas; quando o serviço de
//   catálogo tem ANTHROPIC_API_KEY, as respostas vêm da IA (Claude).
import { apiRequest } from "./api.js";

export function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

// Palavras que levam a cada categoria do catálogo.
const categorySynonyms = {
  "Lesões": ["lesao", "lesoes", "joelho", "tornozelo", "ombro", "dor", "dores", "prevencao", "reabilitacao", "fisioterapia", "machucado"],
  "Musculação": ["musculacao", "hipertrofia", "forca", "academia", "peito", "triceps", "biceps", "costas", "perna", "pernas", "gluteo", "core", "abdomen", "abdominal", "massa"],
  "Yoga": ["yoga", "ioga", "alongamento", "alongar", "mobilidade", "flexibilidade", "respiracao", "meditacao", "ansiedade"],
  "Nutrição": ["nutricao", "dieta", "proteina", "alimentacao", "comer", "comida", "carboidrato", "suplemento", "hidratacao", "receita"],
  "Recuperação": ["recuperacao", "sono", "dormir", "descanso", "relaxar", "relaxamento", "miofascial", "rolo", "massagem"],
  "Basquete": ["basquete", "basket", "arremesso", "drible", "armador", "quadra", "enterrada"],
};

const stopwords = new Set([
  "de", "da", "do", "das", "dos", "pra", "para", "por", "com", "sem", "um", "uma", "uns", "umas", "o", "a", "os", "as",
  "e", "ou", "no", "na", "nos", "nas", "em", "que", "quero", "queria", "preciso", "me", "mim", "meu", "minha", "algo",
  "algum", "alguma", "video", "videos", "treino", "treinos", "treinar", "aula", "aulas", "conteudo", "conteudos", "sobre",
  "tem", "ter", "mais", "bem", "muito", "pouco", "ate", "min", "minuto", "minutos", "curto", "curta", "rapido", "rapida",
  "longo", "longa", "completo", "avaliado", "avaliados", "avaliacao", "melhor", "melhores", "top", "recomenda",
  "recomende", "indica", "indique", "sugere", "sugira", "qual", "quais", "busca", "buscar", "procuro", "ver", "assistir",
]);

/**
 * Interpreta uma busca em linguagem natural.
 * Devolve a categoria sugerida, limites de duração/avaliação e os termos que sobraram.
 */
export function parseSearch(query, knownCategories = []) {
  const text = normalize(query);
  const words = text.match(/[a-z0-9]+/g) || [];
  const result = { category: null, triggers: [], maxMinutes: null, minMinutes: null, minRating: null, terms: [] };

  const categoryNames = new Map(
    [...new Set([...Object.keys(categorySynonyms), ...knownCategories])].map((name) => [normalize(name), name]),
  );
  for (const word of words) {
    if (result.category) break;
    if (categoryNames.has(word)) {
      result.category = categoryNames.get(word);
      result.triggers = [word];
    }
  }
  if (!result.category) {
    for (const [category, synonyms] of Object.entries(categorySynonyms)) {
      const hits = words.filter((word) => synonyms.includes(word));
      if (hits.length) {
        result.category = category;
        result.triggers = hits;
        break;
      }
    }
  }

  const minutes = text.match(/(\d{1,3})\s*(?:min|minutos?)\b/);
  if (minutes) result.maxMinutes = Number(minutes[1]);
  else if (/\b(curt[oa]s?|rapid[oa]s?|express)\b/.test(text)) result.maxMinutes = 15;
  else if (/\b(long[oa]s?|complet[oa]s?)\b/.test(text)) result.minMinutes = 25;
  if (/\b(bem avaliad[oa]s?|melhor(es)?|top|mais curtid[oa]s?)\b/.test(text)) result.minRating = 4.5;

  result.terms = words.filter(
    (word) => word.length > 2 && !stopwords.has(word) && !result.triggers.includes(word) && !/^\d+$/.test(word),
  );
  return result;
}

export function hasSmartFilters(parsed) {
  return Boolean(parsed.category || parsed.maxMinutes || parsed.minMinutes || parsed.minRating);
}

function minutesOf(video) {
  return Number.parseInt(video[2], 10) || 0;
}

export function matchesVideo(video, parsed) {
  const haystack = normalize(
    `${video[0]} ${video[1]} ${(video.categories || []).join(" ")} ${video.description || ""} ${video.professional || ""}`,
  );
  if (parsed.category) {
    const inCategory = video[1] === parsed.category || (video.categories || []).includes(parsed.category);
    // Gatilhos valem como palavra inteira ("dor" não casa com "dormir").
    const words = haystack.match(/[a-z0-9]+/g) || [];
    const mentions = parsed.triggers.some((trigger) =>
      words.some((word) => word === trigger || (trigger.length >= 5 && word.startsWith(trigger))));
    if (!inCategory && !mentions) return false;
  }
  if (parsed.maxMinutes && minutesOf(video) > parsed.maxMinutes) return false;
  if (parsed.minMinutes && minutesOf(video) < parsed.minMinutes) return false;
  if (parsed.minRating && (video.rating ?? 0) < parsed.minRating) return false;
  return parsed.terms.every((term) => haystack.includes(term));
}

export function describeSearch(parsed) {
  const parts = [];
  if (parsed.category) parts.push(parsed.category);
  if (parsed.maxMinutes) parts.push(`até ${parsed.maxMinutes} min`);
  if (parsed.minMinutes) parts.push(`${parsed.minMinutes} min ou mais`);
  if (parsed.minRating) parts.push("bem avaliados");
  return parts;
}

// ---------------------------------------------------------------- chat local
const supportEmail = "suporte@wellflix.com.br";
const intents = [
  {
    keys: ["oi", "ola", "bom dia", "boa tarde", "boa noite", "eai", "hey"],
    answer: "Oi! Sou o assistente da WellFlix. Posso explicar os planos, ajudar com sua conta ou indicar vídeos. Experimente: “treino curto para joelho”.",
  },
  {
    keys: ["iniciante", "comecar", "comecando", "nunca treinei", "sedentari", "primeira vez", "voltando a treinar", "por onde"],
    answer: "Que bom ter você aqui! Para começar, escolha vídeos curtos (até 15 min) de Yoga ou Recuperação, faça 2 ou 3 vezes por semana e aumente aos poucos. Se sentir dor, pare e procure um profissional de saúde.",
    action: { label: "Ver treinos curtos", page: "explorar", payload: { query: "treino curto" } },
  },
  {
    keys: ["cancel"],
    answer: "Você pode cancelar quando quiser, sem multa. Basta ir em Planos com a sua conta conectada e escolher cancelar a assinatura atual.",
    action: { label: "Abrir planos", page: "planos" },
  },
  {
    keys: ["pagamento", "pagar", "pix", "boleto", "cartao", "cobranca"],
    answer: "Aceitamos cartão de crédito, Pix e boleto. A cobrança é mensal e você pode trocar de plano a qualquer momento.",
    action: { label: "Ver planos", page: "planos" },
  },
  {
    keys: ["plano", "planos", "preco", "precos", "valor", "quanto custa", "assinatura", "assinar", "mensalidade"],
    answer: "Temos três planos mensais: Básico (R$ 29, 2 categorias), Pro (R$ 59, 6 categorias, o mais escolhido) e Premium (R$ 89, todas as categorias e lembretes por WhatsApp). Todos incluem avaliações e comentários.",
    action: { label: "Comparar planos", page: "planos" },
  },
  {
    keys: ["trilha", "trilhas", "sequencia", "playlist", "progresso"],
    answer: "Em Minhas trilhas você monta sequências de vídeos, públicas ou privadas, e acompanha o progresso. Para adicionar um vídeo, abra-o e toque em “Adicionar à minha trilha”.",
    action: { label: "Minhas trilhas", page: "trilhas" },
  },
  {
    keys: ["senha", "login", "entrar", "acessar", "conta", "cadastro", "cadastrar", "criar conta", "registrar"],
    answer: "Para criar sua conta, toque em “Começar grátis”; para acessar, use “Entrar” no topo. Se tiver problemas com a senha, escreva para " + supportEmail + ".",
    action: { label: "Criar conta", page: "cadastro" },
  },
  {
    keys: ["tema", "escuro", "claro", "configur", "fonte", "texto grande", "velocidade", "acessibilidade", "animac"],
    answer: "Em Configurações (ícone de engrenagem) você troca o tema claro/escuro, aumenta o texto, escolhe a densidade das listas e a velocidade padrão do player. O botão de sol/lua no topo troca o tema na hora.",
    action: { label: "Abrir configurações", page: "configuracoes" },
  },
  {
    keys: ["publicar", "criador", "estudio", "sou profissional", "enviar video", "personal", "nutricionista"],
    answer: "Profissionais publicam pelo Estúdio do criador. Cada vídeo passa por moderação antes de aparecer no catálogo, para garantir conteúdo confiável.",
  },
  {
    keys: ["historico", "continuar", "parei", "retomar", "perfil"],
    answer: "Seu histórico e o “continuar assistindo” ficam em Meu perfil. O player retoma do ponto onde você parou (dá para desligar isso em Configurações).",
    action: { label: "Meu perfil", page: "perfil" },
  },
  {
    keys: ["suporte", "contato", "atendente", "humano", "email", "reclamacao", "problema", "ajuda"],
    answer: `Fale com a equipe pelo e-mail ${supportEmail}. Respondemos em até 1 dia útil.`,
  },
  {
    keys: ["certificad", "verificad", "confiavel", "seguro"],
    answer: "Todo profissional passa por uma análise de formação e experiência antes de publicar, e cada vídeo é revisado pela moderação.",
    action: { label: "Conhecer profissionais", page: "explorar", payload: { type: "professionals" } },
  },
];

function detectIntent(text) {
  const normalized = ` ${normalize(text)} `;
  return intents.find((intent) => intent.keys.some((key) => normalized.includes(key.includes(" ") ? key : key.length <= 3 ? ` ${key} ` : key)));
}

/** Resposta local, sem servidor. `videos` permite indicar conteúdos reais. */
export function localAnswer(text, videos = [], categories = []) {
  const parsed = parseSearch(text, categories);
  const wantsVideos = hasSmartFilters(parsed) || /\b(recomend|indic|sugir|sugest|video|treino)/.test(normalize(text));
  const intent = detectIntent(text);
  if (intent && !(wantsVideos && hasSmartFilters(parsed))) {
    return { text: intent.answer, actions: intent.action ? [intent.action] : [] };
  }
  if (wantsVideos && videos.length) {
    const found = videos.filter((video) => matchesVideo(video, parsed));
    const ranked = (found.length ? found : hasSmartFilters(parsed) ? [] : videos)
      .slice()
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
      .slice(0, 3);
    if (ranked.length) {
      const label = describeSearch(parsed).join(" · ");
      return {
        text: `${label ? `Para ${label}, ` : ""}separei estes vídeos bem avaliados:`,
        videos: ranked,
        actions: [{ label: "Ver todos na busca", page: "explorar", payload: { query: text } }],
      };
    }
    return {
      text: "Não encontrei vídeos com essa combinação. Tente outra categoria ou duração.",
      actions: [{ label: "Explorar catálogo", page: "explorar" }],
    };
  }
  return {
    text: `Não tenho certeza sobre isso. Posso ajudar com planos, pagamentos, trilhas, sua conta ou indicar vídeos. Para outras dúvidas: ${supportEmail}.`,
    actions: [],
  };
}

/** Ações de navegação que acompanham a resposta da IA. */
export function actionsFor(text) {
  const intent = detectIntent(text);
  return intent?.action ? [intent.action] : [];
}

let statusPromise = null;
export function assistantStatus() {
  statusPromise ||= apiRequest("catalog", "/api/assistente/status")
    .then((data) => Boolean(data?.ia))
    .catch(() => false);
  return statusPromise;
}

export async function askAssistant(history) {
  const mensagens = history.slice(-12).map((message) => ({
    papel: message.from === "user" ? "usuario" : "assistente",
    texto: String(message.text).slice(0, 600),
  }));
  const data = await apiRequest("catalog", "/api/assistente/chat", { method: "POST", body: { mensagens } });
  return data.resposta;
}
