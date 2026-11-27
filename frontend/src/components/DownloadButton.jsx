import { useState } from "react";

export default function DownloadButton({ video }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(video.mediaUrl);
      if (!response.ok) throw new Error();
      const file = await response.blob();
      if (!file.size || file.type.startsWith("text/")) throw new Error();
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      const extension = new URL(response.url).pathname.match(/\.(mp4|webm|mov|ogv|m4v)$/i)?.[1];
      link.download = video[0] + (extension ? "." + extension : "");
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setError("O arquivo não pôde ser baixado. Verifique a conexão e a disponibilidade da mídia.");
    } finally {
      setBusy(false);
    }
  }
  if (video.mediaUrl.startsWith("/media/")) {
    return <a className="dark-button" href={video.mediaUrl} download>Baixar vídeo</a>;
  }
  return <div><button type="button" className="dark-button" disabled={busy} onClick={download}>
    {busy ? "Preparando arquivo…" : "Baixar vídeo"}
  </button>{error && <p role="alert">{error}</p>}</div>;
}
