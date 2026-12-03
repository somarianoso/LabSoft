import { useState } from "react";
import { getVideoPlayback } from "../services/wellflix.js";

const accessMessage = "O download está disponível com um plano que inclua este vídeo.";

export default function DownloadButton({ video, role, token }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    try {
      const playback = await getVideoPlayback(video.id, role, token);
      if (playback.motivo || !playback.url) {
        setError(accessMessage);
        return;
      }
      const source = playback.download || playback.url;
      const response = await fetch(source);
      if (response.status === 401 || response.status === 403) {
        setError(accessMessage);
        return;
      }
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (!blob.size || blob.type.startsWith("text/") || blob.type.includes("json")) throw new Error();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const pathname = new URL(response.url || source, window.location.href).pathname;
      const extension = pathname.match(/\.(mp4|webm|mov|m4v|ogv)$/i)?.[0]
        || (playback.download || blob.type === "video/mp4" ? ".mp4" : "");
      link.download = video[0] + extension;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setError("Não foi possível baixar o vídeo agora. Tente novamente em instantes.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="dark-button" disabled={busy} onClick={download}>
      {busy ? "Preparando arquivo…" : "Baixar vídeo"}
    </button>
    {error && <p role="alert">{error}</p>}
  </>;
}
