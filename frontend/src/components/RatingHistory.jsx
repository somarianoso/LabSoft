import { useEffect, useState } from "react";
import { MessageSquare, ThumbsDown, ThumbsUp } from "lucide-react";
import { getMyRatingHistory } from "../services/wellflix.js";

const when = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Sao_Paulo" });

// Requisito 5 (avaliação do vídeo): histórico do que o atleta avaliou e comentou.
export default function RatingHistory({ token, go }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getMyRatingHistory(token, controller.signal)
      .then((value) => !controller.signal.aborted && setData(value))
      .catch((err) => !controller.signal.aborted && setError(err.message));
    return () => controller.abort();
  }, [token]);

  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Carregando suas avaliações…</p>;

  const open = (videoId) => go("detalhe", { id: videoId });
  return (
    <div className="rating-history">
      <h3>Vídeos avaliados <span>{data.avaliacoes.length}</span></h3>
      {data.avaliacoes.length === 0 ? <p>Você ainda não avaliou nenhum vídeo.</p> : <ul>
        {data.avaliacoes.map((item) => <li key={item.video_id}>
          <span className={`rating-pill ${item.gostou ? "up" : "down"}`}>
            {item.gostou ? <ThumbsUp size={14} /> : <ThumbsDown size={14} />}
            {item.gostou ? "Gostei" : "Não gostei"}
          </span>
          <button type="button" className="link-button" onClick={() => open(item.video_id)}>{item.titulo}</button>
          <time dateTime={item.quando}>{when.format(new Date(item.quando))}</time>
        </li>)}
      </ul>}
      <h3>Comentários <span>{data.comentarios.length}</span></h3>
      {data.comentarios.length === 0 ? <p>Você ainda não comentou nenhum vídeo.</p> : <ul>
        {data.comentarios.map((item) => <li key={item.id} className="rating-comment">
          <MessageSquare size={16} aria-hidden="true" />
          <div>
            <button type="button" className="link-button" onClick={() => open(item.video_id)}>{item.titulo}</button>
            <p>{item.conteudo}</p>
          </div>
          <time dateTime={item.quando}>{when.format(new Date(item.quando))}</time>
        </li>)}
      </ul>}
    </div>
  );
}
