import { useId } from "react";
import { CirclePlay, Lock, ShieldCheck, Star } from "lucide-react";
import { isNewVideo, usePlanAccess } from "../services/planAccess.js";
import { readPreferences } from "../services/preferences.js";

export default function VideoCard({ video, go, variant = "card" }) {
  const reasonId = useId();
  const { includes } = usePlanAccess();
  const outsidePlan = includes(video.categories || [video[1]]) === false;
  const showReason = Boolean(video.recommendationCategory) && readPreferences().mostrarMotivoRecomendacao;
  return (
    <article
      className={variant === "poster" ? "video-card poster" : "video-card"}
      role="link"
      tabIndex={0}
      aria-label={`Assistir vídeo: ${video[0]}`}
      aria-describedby={showReason ? reasonId : undefined}
      onClick={() => go("detalhe", video)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          go("detalhe", video);
        }
      }}
    >
      <div className="video-image">
        <img src={video[3]} alt="" loading="lazy" decoding="async" />
        <span className="play" aria-hidden="true">
          <CirclePlay size={19} />
        </span>
        <b>{video[2]}</b>
        <span className="card-badges">
          {isNewVideo(video) && <span className="badge-new">Novo</span>}
          {outsidePlan && <span className="badge-lock"><Lock size={11} /> Fora do seu plano</span>}
        </span>
      </div>
      <span className="video-meta">
        {video[1]} <Star size={11} fill="currentColor" /> {(video.rating ?? 0).toFixed(1)}
      </span>
      <h3>{video[0]}</h3>
      <small>
        {video.professional || "Profissional WellFlix"} <ShieldCheck size={11} />
      </small>
      {showReason && <p className="video-recommendation" id={reasonId}>
        <strong>Por que este vídeo?</strong> Seu histórico recente inclui a categoria {video.recommendationCategory}.
      </p>}
    </article>
  );
}
