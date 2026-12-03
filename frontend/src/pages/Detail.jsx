import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ListPlus,
  Plus,
  Share2,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { img } from "../data/content.js";
import VideoCard from "../components/VideoCard.jsx";
import DownloadButton from "../components/DownloadButton.jsx";
import PlaybackSample from "../components/PlaybackSample.jsx";
import PlaybackPlayer from "../components/PlaybackPlayer.jsx";
import { usePlanAccess } from "../services/planAccess.js";
import { addVideoComment, getMyVideoRating, getNextVideos, getPreferences, getVideo, getVideoPlayback, getVideoRatingSummary, ensurePortraits, professionalImage } from "../services/wellflix.js";

const percentFormat = new Intl.NumberFormat("pt-BR", { style: "percent" });
const countFormat = new Intl.NumberFormat("pt-BR");

export default function Detail({
  go,
  video,
  user,
  role,
  customTrails,
  createCustomTrail,
  addVideoToCustomTrail,
  rateVideo,
}) {
  const [, setPortraitsReady] = useState(false);
  const { access } = usePlanAccess();
  useEffect(() => {
    let active = true;
    ensurePortraits().then(() => active && setPortraitsReady(true));
    return () => { active = false; };
  }, []);
  const [selectedVideo, setSelectedVideo] = useState(video || null);
  const [relatedVideos, setRelatedVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [playback, setPlayback] = useState(null);
  const [playbackError, setPlaybackError] = useState("");
  const [actionError, setActionError] = useState("");
  const [commentText, setCommentText] = useState("");
  const [showTrailDialog, setShowTrailDialog] = useState(false);
  const [newTrailName, setNewTrailName] = useState("");
  const [trailNotice, setTrailNotice] = useState("");
  const [trailError, setTrailError] = useState("");
  const [trailBusy, setTrailBusy] = useState(false);
  const [comments, setComments] = useState([]);
  const [myBackendRating, setMyBackendRating] = useState(undefined);
  const [ratingSummary, setRatingSummary] = useState(null);
  const [ratingBusy, setRatingBusy] = useState(false);
  const isAthlete = role === "atleta";
  const token = isAthlete ? user?.accessToken : null;
  const [resumeAt, setResumeAt] = useState(0);
  const refreshSuggestions = useCallback(() => {
    getPreferences(token, video.id).then((prefs) => setRelatedVideos(prefs.recommendations))
      .catch((error) => setActionError(error.message));
  }, [token, video?.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    setPlayback(null);
    setPlaybackError("");
    const load = async () => {
      const [detail, permission] = video?.id ? await Promise.all([
        getVideo(video.id, token),
        getVideoPlayback(video.id, role, user?.accessToken).catch((error) => {
          if (active) setPlaybackError(error.message);
          return null;
        }),
      ]) : [video, null];
      if (!detail) throw new Error("Escolha um vídeo publicado no catálogo.");
      if (active) {
        setSelectedVideo(detail);
        setPlayback(permission);
        setComments(detail.comments || []);
      }
      if (token && detail.id) {
        try {
          const prefs = await getPreferences(token, detail.id);
          if (active) {
            setRelatedVideos(prefs.recommendations);
            setResumeAt(prefs.resume?.id === detail.id ? prefs.resume.resumeAt : 0);
          }
        } catch (error) {
          if (active) setActionError(error.message);
        }
      } else if (detail.id) {
        const next = await getNextVideos(detail.id).catch(() => []);
        if (active) setRelatedVideos(next);
      }
    };
    load().catch((error) => active && setLoadError(error.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [video?.id, token, user?.accessToken, role]);

  useEffect(() => {
    if (!selectedVideo?.id || !user?.accessToken || role !== "atleta") return;
    let active = true;
    setRatingBusy(true);
    getMyVideoRating(selectedVideo.id, user.accessToken)
      .then((rating) => active && setMyBackendRating(rating?.gostou ?? null))
      .catch(() => {})
      .finally(() => { if (active) setRatingBusy(false); });
    return () => { active = false; };
  }, [selectedVideo?.id, user?.accessToken, role]);

  const submitComment = async (event) => {
    event.preventDefault();
    const text = commentText.trim();
    if (!text) return;

    try {
      const comment = await addVideoComment(selectedVideo, text, user.accessToken);
      const name = user.name;
      const initials = name.split(/[.\s_-]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "U";
      setComments((current) => [{
        id: comment.id, authorId: user.id, initials, name, text: comment.conteudo, liked: comment.gostou ?? null,
      }, ...current]);
      setCommentText("");
      setActionError("");
    } catch (error) { setActionError(error.message); }
  };

  const submitNewTrail = async (event) => {
    event.preventDefault();
    const name = newTrailName.trim();
    if (!name || trailBusy) return;

    setTrailBusy(true);
    setTrailError("");
    try {
      await createCustomTrail(name, selectedVideo);
      setTrailNotice(`"${name}" criada com este vídeo.`);
      setNewTrailName("");
      setShowTrailDialog(false);
    } catch (error) {
      setTrailError(error.message);
    } finally {
      setTrailBusy(false);
    }
  };

  const addVideoToTrail = async (trail) => {
    if (trailBusy) return;
    setTrailBusy(true);
    setTrailError("");
    try {
      await addVideoToCustomTrail(trail.id, selectedVideo);
      setTrailNotice(`Vídeo adicionado à trilha "${trail.name}".`);
      setShowTrailDialog(false);
    } catch (error) {
      setTrailError(error.message);
    } finally {
      setTrailBusy(false);
    }
  };

  const chooseRating = async (liked) => {
    if (ratingBusy) return;
    setRatingBusy(true);
    try {
      await rateVideo(selectedVideo, liked);
      setMyBackendRating(liked);
      setActionError("");
      try {
        setRatingSummary(await getVideoRatingSummary(selectedVideo.id));
      } catch {
        setActionError("Sua avaliação foi salva. Recarregue a página para atualizar o resumo.");
      }
    } catch (error) { setActionError(error.message); }
    finally { setRatingBusy(false); }
  };

  if (loading) return <main className="wrap page"><p role="status">Carregando vídeo…</p></main>;
  if (!selectedVideo) return <main className="wrap page"><p role="alert">{loadError || "Vídeo indisponível."}</p></main>;

  const totalRatings = ratingSummary?.total_avaliacoes ?? selectedVideo.totalRatings ?? 0;
  const likedRatio = ratingSummary?.avaliacao_media ?? (selectedVideo.rating || 0) / 5;
  const poster = selectedVideo[3] || img.athlete;
  const fullVideo = playback?.url && !playback.motivo
    ? { ...selectedVideo, mediaUrl: playback.url }
    : null;

  return (
    <main className="wrap page detail">
      <div className="detail-main">
        <div className="player" data-testid="video-player">
          {playback?.motivo ? <PlaybackSample key={selectedVideo.id} playback={playback} poster={poster} go={go} upgrade={access?.upgrade} />
            : fullVideo ? <PlaybackPlayer key={selectedVideo.id} video={fullVideo} poster={poster}
              token={token} resumeAt={resumeAt} onFirstSaved={refreshSuggestions} onSaveError={setActionError} />
              : <img src={poster} alt={selectedVideo[0]} />}
        </div>
        {playbackError && <p role="alert">{playbackError}</p>}
        <span className="video-meta">{selectedVideo[1].toUpperCase()} · CONTEÚDO CERTIFICADO</span>
        <h1 data-testid="video-title">{selectedVideo[0]}</h1>
        {fullVideo && <DownloadButton key={selectedVideo.id} video={selectedVideo} role={role} token={user?.accessToken} />}
        <p>{selectedVideo.description || "Conteúdo publicado por um profissional WellFlix."}</p>
        <div className="coach-line">
          <img src={professionalImage(selectedVideo.professionalId || selectedVideo.professional, selectedVideo.professional)} alt="" />
          <div>
            <strong>{selectedVideo.professional || "Profissional WellFlix"}</strong>
            <small>Profissional verificado</small>
          </div>
          <button
            className="dark-button"
            type="button"
            onClick={() => go("profissionais", { id: selectedVideo.professionalId })}
          >
            Ver perfil
          </button>
        </div>
        {isAthlete && (
          <section
            className="video-rating"
            aria-labelledby="video-rating-title"
          >
            <div>
              <h2 id="video-rating-title">Avalie este vídeo</h2>
              <p>Marque se gostou deste conteúdo. Sua avaliação fica salva na sua conta.</p>
            </div>
            <div
              className="video-rating-stars"
              role="group"
              aria-label="Sua avaliação"
            >
              <button type="button" disabled={ratingBusy} className={myBackendRating === false ? "selected" : ""} aria-label="Não gostei" aria-pressed={myBackendRating === false} onClick={() => chooseRating(false)}><ThumbsDown size={22} /></button>
              <button type="button" disabled={ratingBusy} className={myBackendRating === true ? "selected" : ""} aria-label="Gostei" aria-pressed={myBackendRating === true} onClick={() => chooseRating(true)}><ThumbsUp size={22} /></button>
            </div>
            <span className="video-rating-status" role="status">
              {myBackendRating == null ? "Ainda não avaliado" : myBackendRating ? "Você gostou deste conteúdo" : "Você não gostou deste conteúdo"}
            </span>
          </section>
        )}
        {isAthlete && (
          <section
            className="video-trail-actions"
            aria-label="Adicionar vídeo a uma trilha"
          >
            <button
              className="dark-button"
              type="button"
              onClick={() => {
                setTrailNotice("");
                setTrailError("");
                setShowTrailDialog(true);
              }}
            >
              <ListPlus size={16} />
              Adicionar à minha trilha
            </button>
            {trailNotice && (
              <span role="status">
                <Check size={14} />
                {trailNotice}
              </span>
            )}
          </section>
        )}
        <p className="community-rating" role="status">
          {totalRatings > 0
            ? `${percentFormat.format(likedRatio)} gostaram · ${countFormat.format(totalRatings)} ${totalRatings === 1 ? "avaliação" : "avaliações"}`
            : "Este vídeo ainda não tem avaliações."}
        </p>
        <h2>Comentários {comments.length}</h2>
        {user?.accessToken && role === "atleta" && (
          <form className="comment-form" onSubmit={submitComment}>
            <label htmlFor="video-comment">Deixe seu comentário</label>
            <textarea
              id="video-comment"
              data-testid="video-comment"
              aria-describedby="comment-rating-note"
              value={commentText}
              onChange={(event) => setCommentText(event.target.value)}
              placeholder="O que achou deste vídeo?"
              rows={3}
              required
            />
            <small id="comment-rating-note">Se você avaliar este vídeo, sua avaliação aparecerá junto ao comentário.</small>
            <button
              className="green"
              type="submit"
              data-testid="submit-video-comment"
            >
              Enviar comentário
            </button>
          </form>
        )}
        {actionError && <p role="alert">{actionError}</p>}
        {loadError && <p role="alert">{loadError}</p>}
        {comments.map(({ id, authorId, initials, name, text, liked }, index) => {
          const rating = isAthlete && user?.id && authorId === user.id && myBackendRating !== undefined
            ? myBackendRating : liked;
          return (
            <div className="comment" key={id || `${name}-${index}`}>
              <b>{initials}</b>
              <div className="comment-content">
                <div className="comment-byline">
                  <strong>{name}</strong>
                  {typeof rating === "boolean" && <small className="comment-rating">
                    {rating ? <ThumbsUp size={14} aria-hidden="true" /> : <ThumbsDown size={14} aria-hidden="true" />}
                    {rating ? "Gostou do vídeo" : "Não gostou do vídeo"}
                  </small>}
                </div>
                {text}
                <a
                  className="comment-share"
                  href={`https://wa.me/?text=${encodeURIComponent(`“${text}” — ${name}, sobre o vídeo “${selectedVideo[0]}” na WellFlix: ${window.location.origin}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Compartilhar no WhatsApp o comentário de ${name}`}
                >
                  <Share2 size={13} aria-hidden="true" /> Compartilhar no WhatsApp
                </a>
              </div>
            </div>
          );
        })}
      </div>
      <aside className="side-videos">
        <h2>Continue evoluindo</h2>
        {relatedVideos.slice(0, 3).map((v) => (
          <VideoCard key={v.id} video={v} go={go} />
        ))}
      </aside>
      {showTrailDialog && (
        <div
          className="trail-dialog-backdrop"
          onMouseDown={(event) => {
            if (!trailBusy && event.target === event.currentTarget) {
              setShowTrailDialog(false);
            }
          }}
        >
          <section
            className="trail-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="trail-dialog-title"
          >
            <header>
              <div>
                <span className="eyebrow">SUAS PLAYLISTS</span>
                <h2 id="trail-dialog-title">Adicionar à trilha</h2>
              </div>
              <button
                className="trail-dialog-close"
                type="button"
                aria-label="Fechar"
                disabled={trailBusy}
                onClick={() => setShowTrailDialog(false)}
              >
                <X size={18} />
              </button>
            </header>
            <p className="trail-dialog-video">{selectedVideo[0]}</p>
            {customTrails.length > 0 ? (
              <div className="trail-dialog-list">
                {customTrails.map((trail) => {
                  const alreadyAdded = trail.videos.some(
                    (savedVideo) => savedVideo.id === selectedVideo.id,
                  );
                  return (
                    <button
                      key={trail.id}
                      type="button"
                      disabled={alreadyAdded || trailBusy}
                      onClick={() => addVideoToTrail(trail)}
                    >
                      <span>
                        <strong>{trail.name}</strong>
                        <small>
                          {trail.videos.length}{" "}
                          {trail.videos.length === 1 ? "vídeo" : "vídeos"}
                        </small>
                      </span>
                      {alreadyAdded ? <Check size={16} /> : <Plus size={16} />}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="trail-dialog-empty">
                Você ainda não tem trilhas. Crie uma para organizar seus vídeos.
              </p>
            )}
            <form className="trail-create-form" onSubmit={submitNewTrail}>
              {trailError && <p role="alert">{trailError}</p>}
              <label htmlFor="new-trail-name">Criar uma nova trilha</label>
              <input
                id="new-trail-name"
                value={newTrailName}
                onChange={(event) => setNewTrailName(event.target.value)}
                placeholder="Ex.: Treinos da semana"
                maxLength={60}
                disabled={trailBusy}
                required
              />
              <button className="green" type="submit" disabled={trailBusy}>
                <Plus size={15} />
                {trailBusy ? "Salvando…" : "Criar trilha"}
              </button>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
