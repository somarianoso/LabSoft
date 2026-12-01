import { useEffect, useRef, useState } from "react";
import { savePlayback } from "../services/wellflix.js";
import { dataSaverActive, readPreferences } from "../services/preferences.js";

export default function PlaybackPlayer({ video, poster, token, resumeAt, onFirstSaved, onSaveError }) {
  const player = useRef(null);
  // Adaptação à banda sem outras versões do vídeo: em conexão lenta (ou economia
  // de dados) o arquivo só começa a baixar no play, e avisamos quando ele trava.
  const [saver] = useState(() => dataSaverActive());
  const [stalls, setStalls] = useState(0);
  useEffect(() => {
    const el = player.current;
    const waiting = () => setStalls((count) => count + 1);
    el.addEventListener("waiting", waiting);
    return () => el.removeEventListener("waiting", waiting);
  }, [video.id]);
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
    <video ref={player} src={video.mediaUrl} poster={poster} controls playsInline preload={saver ? "none" : "metadata"} />
    {(saver || stalls >= 2) && <p className="bandwidth-note" role="status">
      {saver
        ? "Economia de dados ativa: o vídeo só começa a carregar quando você aperta play."
        : "Sua conexão está lenta e o vídeo está parando para carregar. Pause alguns segundos para ele acumular, ou ative a Economia de dados em Configurações."}
    </p>}
  </>;
}
