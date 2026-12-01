// Preferências de interface e reprodução.
// Ficam só no navegador (localStorage): não exigem migration nem mudança nos
// microsserviços, e valem para qualquer visitante, com ou sem login.

const storageKey = "wellflix-preferencias";
export const preferencesChangedEvent = "wellflix:preferencias";

export const defaultPreferences = Object.freeze({
  tema: "escuro", // escuro (identidade WellFlix: preto + degradê verde) | claro
  tamanhoTexto: "normal", // normal | grande
  densidade: "confortavel", // confortavel | compacta
  reduzirAnimacoes: false,
  velocidadePadrao: 1, // 0.75 | 1 | 1.25 | 1.5 | 2
  economiaDados: "auto", // auto (pela conexão) | sempre | nunca
  qualidadeVideo: "auto", // auto | maxima | padrao | minima
  retomarAutomaticamente: true,
  mostrarMotivoRecomendacao: true,
  paginaInicial: "home", // home | explorar | trilhas
});

const allowed = {
  tema: ["claro", "escuro"],
  tamanhoTexto: ["normal", "grande"],
  densidade: ["confortavel", "compacta"],
  velocidadePadrao: [0.75, 1, 1.25, 1.5, 2],
  paginaInicial: ["home", "explorar", "trilhas"],
  economiaDados: ["auto", "sempre", "nunca"],
  qualidadeVideo: ["auto", "maxima", "padrao", "minima"],
};

/** Velocidade estimada da conexão em Mbit/s (Network Information API), ou null. */
export function connectionMbps() {
  const connection = typeof navigator !== "undefined" ? navigator.connection : null;
  return connection && typeof connection.downlink === "number" && connection.downlink > 0 ? connection.downlink : null;
}

/** Conexão lenta ou modo de economia do aparelho (Network Information API, quando existe). */
export function slowConnection() {
  const connection = typeof navigator !== "undefined" ? navigator.connection : null;
  if (!connection) return false;
  // O vídeo padrão usa ~0,45 Mbit/s: só é "lenta" de verdade abaixo de 1 Mbit/s ou em 2G.
  return Boolean(connection.saveData) || ["slow-2g", "2g"].includes(connection.effectiveType)
    || (typeof connection.downlink === "number" && connection.downlink > 0 && connection.downlink < 1);
}

export function dataSaverActive(prefs = readPreferences()) {
  return prefs.economiaDados === "sempre" || (prefs.economiaDados === "auto" && slowConnection());
}

function sanitize(raw) {
  const prefs = { ...defaultPreferences };
  if (!raw || typeof raw !== "object") return prefs;
  for (const key of Object.keys(defaultPreferences)) {
    const value = raw[key];
    if (allowed[key]) {
      if (allowed[key].includes(value)) prefs[key] = value;
    } else if (typeof value === typeof defaultPreferences[key]) {
      prefs[key] = value;
    }
  }
  return prefs;
}

export function readPreferences() {
  try {
    return sanitize(JSON.parse(window.localStorage.getItem(storageKey) || "null"));
  } catch {
    return { ...defaultPreferences };
  }
}

export function applyPreferences(prefs = readPreferences()) {
  const root = document.documentElement;
  root.dataset.tema = prefs.tema;
  root.dataset.texto = prefs.tamanhoTexto;
  root.dataset.densidade = prefs.densidade;
  root.dataset.movimento = prefs.reduzirAnimacoes ? "reduzido" : "normal";
}

export function savePreferences(next) {
  const prefs = sanitize(next);
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(prefs));
  } catch {
    // Navegação privada sem storage: a preferência vale só até recarregar.
  }
  applyPreferences(prefs);
  window.dispatchEvent(new CustomEvent(preferencesChangedEvent, { detail: prefs }));
  return prefs;
}

export function resetPreferences() {
  return savePreferences(defaultPreferences);
}
