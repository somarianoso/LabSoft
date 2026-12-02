import { useEffect, useRef, useState } from "react";
import { savePlayback } from "../services/wellflix.js";
import { connectionMbps, dataSaverActive, readPreferences, savePreferences } from "../services/preferences.js";

// Qualidades do vídeo: as versões enviadas (ex.: 720p, 240p) e o arquivo
// original ("padrão", 360p nas aulas da plataforma), da maior para a menor.
function qualityLevels(video) {
  const versions = (video.qualities || []).map((q) => ({ key: q.qualidade, label: q.qualidade, height: q.altura }));
  return [...versions, { key: "padrao", label: "Padrão", height: 360 }]
    .sort((a, b) => b.height - a.height || (a.key === "padrao" ? 1 : -1));
}

function autoLevel(levels, saver) {
  const mbps = connectionMbps();
  if (saver || (mbps !== null && mbps < 1)) return levels.length - 1;
  if (mbps !== null && mbps >= 3) return 0;
  return levels.findIndex((level) => level.key === "padrao");
}

function preferredChoice(levels) {
  const pref = readPreferences().qualidadeVideo;
  if (pref === "maxima") return levels[0].key;
  if (pref === "minima") return levels[levels.length - 1].key;
  if (pref === "padrao") return "padrao";
  return "auto";
}

export default function PlaybackPlayer({ video, poster, token, resumeAt, onFirstSaved, onSaveError }) {
  const player = useRef(null);
  const levels = qualityLevels(video);
  // Em conexão lenta (ou economia de dados) o arquivo só começa a baixar no play.
  const [saver] = useState(() => dataSaverActive());
  const [choice, setChoice] = useState(() => preferredChoice(levels));
  const [autoIndex, setAutoIndex] = useState(() => autoLevel(levels, saver));
  const [stalls, setStalls] = useState(0);
  const pendingSeek = useRef(null);
  const current = choice === "auto" ? levels[Math.min(autoIndex, levels.length - 1)] : levels.find((l) => l.key === choice) || levels[0];
  const src = current.key === "padrao"
    ? video.mediaUrl
    : `${video.mediaUrl}${video.mediaUrl.includes("?") ? "&" : "?"}qualidade=${current.key}`;

  const rememberPosition = () => {
    const el = player.current;
    if (el && el.currentTime > 0) pendingSeek.current = { time: el.currentTime, playing: !el.paused };
  };
  useEffect(() => {
    // Só conta travamentos de verdade: depois que o vídeo começou a tocar e fora de um salto.
    const el = player.current;
    let started = false;
    const playing = () => { started = true; };
    const waiting = () => { if (started && !el.seeking && !el.paused) setStalls((count) => count + 1); };
    el.addEventListener("playing", playing);
    el.addEventListener("waiting", waiting);
    return () => {
      el.removeEventListener("playing", playing);
      el.removeEventListener("waiting", waiting);
    };
  }, [video.id, src]);
  // Automática: se travar duas vezes, desce um nível de qualidade.
  useEffect(() => {
    if (choice === "auto" && stalls >= 2 && autoIndex < levels.length - 1) {
      rememberPosition();
      setAutoIndex((index) => index + 1);
      setStalls(0);
    }
  }, [stalls, choice, autoIndex, levels.length]);
  // Ao trocar de qualidade, volta ao mesmo ponto (e continua tocando, se tocava).
  useEffect(() => {
    const el = player.current;
    const resume = () => {
      const seek = pendingSeek.current;
      if (!seek) return;
      pendingSeek.current = null;
      el.currentTime = seek.time;
      if (seek.playing) el.play().catch(() => {});
    };
    el.addEventListener("loadedmetadata", resume);
    return () => el.removeEventListener("loadedmetadata", resume);
  }, [src]);
  const changeQuality = (event) => {
    rememberPosition();
    setStalls(0);
    const value = event.target.value;
    setChoice(value);
    const pref = value === "auto" ? "auto" : value === "padrao" ? "padrao"
      : value === levels[0].key ? "maxima" : value === levels[levels.length - 1].key ? "minima" : null;
    if (pref) savePreferences({ ...readPreferences(), qualidadeVideo: pref });
  };
  useEffect(() => {
    const el = player.current;
    const applySpeed = () => { el.playbackRate = readPreferences().velocidadePadrao; };
    el.addEventListener("loadedmetadata", applySpeed);
    if (el.readyState >= 1) applySpeed();
    return () => el.removeEventListener("loadedmetadata", applySpeed);
  }, [video.id]);
  useEffect(() => {
    if (!token) return;
    const el = player.current;
    let session, version = 0, lastPosition, lastAttempt = 0, lastSavedPosition;
    let active = true, notified = false, finished = false;

    function save(keepalive = false) {
      if (!session || !Number.isFinite(lastPosition)) return;
      if (!finished && lastPosition === lastSavedPosition) return;
      lastSavedPosition = lastPosition;
      lastAttempt = Date.now();
      const progress = { versao: ++version, posicao_segundos: lastPosition, concluido: finished };
      savePlayback(video.id, session, progress, token, keepalive).then(() => {
        if (active && !notified) {
          notified = true;
          onFirstSaved();
        }
      }).catch(() => {
        if (active && version === progress.versao) {
          lastSavedPosition = undefined;
          onSaveError("Não foi possível salvar seu progresso.");
        }
      });
    }
    function restore() {
      if (!readPreferences().retomarAutomaticamente) return;
      if (!session && resumeAt > 0 && resumeAt < el.duration) el.currentTime = resumeAt;
    }
    function playing() {
      if (!session || finished) {
        session = crypto.randomUUID();
        version = 0;
        finished = false;
        notified = false;
        lastSavedPosition = undefined;
      }
      lastPosition = el.currentTime;
      save();
    }
    function tick() {
      lastPosition = el.currentTime;
      if (!finished && Date.now() - lastAttempt >= 10000) save();
    }
    function flush() {
      if (!finished) {
        lastPosition = el.currentTime;
        save(true);
      }
    }
    function end() {
      lastPosition = el.currentTime;
      finished = true;
      save(true);
    }
    function visibility() { if (document.hidden) flush(); }
    const events = { loadedmetadata: restore, playing, timeupdate: tick, pause: flush, seeked: flush, ended: end };
    for (const [name, handler] of Object.entries(events)) el.addEventListener(name, handler);
    if (el.readyState >= 1) restore();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      for (const [name, handler] of Object.entries(events)) el.removeEventListener(name, handler);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", visibility);
      flush();
    };
  }, [video.id, token, resumeAt, onFirstSaved, onSaveError]);

  return <>
    <video ref={player} src={src} poster={poster} controls playsInline preload={saver ? "none" : "metadata"} />
    <div className="player-quality">
      <label htmlFor={`quality-${video.id}`}>Qualidade</label>
      <select id={`quality-${video.id}`} value={choice} onChange={changeQuality} data-testid="video-quality">
        <option value="auto">Automática ({current.label})</option>
        {levels.map((level) => <option key={level.key} value={level.key}>{level.label}{level.key === "padrao" ? " (original)" : ""}</option>)}
      </select>
      {levels.length === 1 && <small>Este vídeo só tem a qualidade padrão.</small>}
    </div>
    {(saver || stalls >= 2) && <p className="bandwidth-note" role="status">
      {saver
        ? "Economia de dados ativa: o vídeo só começa a carregar quando você aperta play."
        : "Sua conexão está lenta e o vídeo está parando para carregar. Escolha uma qualidade menor ou pause alguns segundos."}
    </p>}
  </>;
}
