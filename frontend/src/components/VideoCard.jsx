import { useId } from "react";
import { CirclePlay, ShieldCheck, Star } from "lucide-react";

export default function VideoCard({ video, go }) {
  const reasonId = useId();
  return (
    <article
      className="video-card"
      role="link"
      tabIndex={0}
      aria-label={`Assistir vídeo: ${video[0]}`}
      aria-describedby={video.recommendationCategory ? reasonId : undefined}
      onClick={() => go("detalhe", video)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          go("detalhe", video);
        }
      }}
    >
      <div className="video-image">
        <img src={video[3]} alt="" />
        <span className="play" aria-hidden="true">
          <CirclePlay size={19} />
        </span>
        <b>{video[2]}</b>
      </div>
      <span className="video-meta">
        {video[1]} <Star size={11} fill="currentColor" /> {(video.rating ?? 0).toFixed(1)}
      </span>
      <h3>{video[0]}</h3>
      <small>
        {video.professional || "Profissional WellFlix"} <ShieldCheck size={11} />
      </small>
      {video.recommendationCategory && <p className="video-recommendation" id={reasonId}>
        <strong>Por que este vídeo?</strong> Seu histórico recente inclui a categoria {video.recommendationCategory}.
      </p>}
    </article>
  );
}
