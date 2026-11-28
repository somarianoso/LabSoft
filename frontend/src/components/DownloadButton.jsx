import { useState } from "react";

export default function DownloadButton({ video }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (video.downloadUrl || video.mediaUrl.startsWith("/media/")) {
    return <a className="dark-button" href={video.downloadUrl || video.mediaUrl} download>Baixar vídeo</a>;
  }

  async function downloadLegacy() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(video.mediaUrl);
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (!blob.size || blob.type.startsWith("text/")) throw new Error();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const extension = new URL(response.url).pathname.match(/\.(mp4|webm|mov|m4v|ogv)$/i)?.[0] || "";
      link.download = video[0] + extension;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setError("O arquivo não pôde ser baixado do endereço de origem.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="dark-button" disabled={busy} onClick={downloadLegacy}>
      {busy ? "Preparando arquivo…" : "Baixar vídeo"}
    </button>
    {error && <p role="alert">{error}</p>}
  </>;
}
