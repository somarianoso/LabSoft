import { useState } from "react";
import { Lock } from "lucide-react";

export default function PlaybackSample({ playback, poster, go, upgrade }) {
  const [ended, setEnded] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const seconds = playback.limite_segundos;
  const visitor = playback.motivo === "visitante";
  const athlete = ["sem_plano", "fora_do_plano"].includes(playback.motivo);
  const title = unavailable ? "Prévia indisponível" : ended ? "Sua prévia terminou" : `Prévia de até ${seconds} segundos`;

  const limit = ({ currentTarget: video }) => {
    if (video.currentTime < seconds) return;
    video.pause();
    if (video.currentTime > seconds) video.currentTime = seconds;
    setEnded(true);
  };

  return <>
    {unavailable ? <img src={poster} alt="" /> : <video
      src={playback.url} poster={poster} controls playsInline preload="none"
      controlsList="nodownload noremoteplayback" disablePictureInPicture disableRemotePlayback
      onTimeUpdate={limit} onSeeking={limit} onPlay={limit}
      onEnded={() => setEnded(true)} onError={() => setUnavailable(true)}
    />}
    <aside className="upsell" aria-label="Acesso ao vídeo completo">
      <span className="upsell-icon" aria-hidden="true"><Lock size={18} /></span>
      <div role="status">
        <strong>{title}</strong>
        <p>{visitor ? "Crie uma conta de atleta e escolha um plano que inclua esta categoria."
          : playback.motivo === "fora_do_plano" ? "Seu plano atual não inclui este vídeo. Escolha um plano com uma das categorias do conteúdo."
          : athlete ? "Escolha um plano que inclua este vídeo. O acesso é imediato e o pagamento é demonstrativo."
          : "Entre como atleta e escolha um plano que inclua este conteúdo."}</p>
        {playback.motivo === "fora_do_plano" && upgrade && <p>O plano {upgrade.name} oferece mais categorias por {upgrade.difference} a mais por mês.</p>}
      </div>
      {visitor && <button type="button" className="green small" onClick={() => go("cadastro")}>Criar conta</button>}
      {!athlete && <button type="button" className="dark-button" onClick={() => go("login")}>Entrar</button>}
      {athlete && <button type="button" className="green small" onClick={() => go("planos")}>Ver planos</button>}
    </aside>
  </>;
}
