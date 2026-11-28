import { useEffect, useRef, useState } from "react";
import { getUploadedPreview } from "../services/wellflix.js";

export default function ModerationPreview({ item, token, onClose }) {
  const dialog = useRef(null);
  const [url, setUrl] = useState(item.previewUrl);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    if (item.previewUrl) return;
    const controller = new AbortController();
    let objectUrl;
    getUploadedPreview(item.id, token, controller.signal).then((file) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(file);
      setUrl(objectUrl);
    }).catch((err) => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item.id, item.previewUrl, token]);

  return (
    <dialog className="trail-dialog moderation-preview" ref={dialog} aria-labelledby="preview-title" onCancel={onClose}>
      <header>
        <h2 id="preview-title" data-testid="video-title">{item.title}</h2>
        <button type="button" className="dark-button" onClick={onClose}>Fechar</button>
      </header>
      <p className="video-meta">{item.category.toLocaleUpperCase("pt-BR")}</p>
      {error ? <p role="alert">{error}</p> : url
        ? <video src={url} controls playsInline preload="metadata" onError={() => setError("Não foi possível reproduzir esta prévia.")} />
        : <p role="status">Carregando prévia…</p>}
    </dialog>
  );
}
