import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronRight, Compass, Dumbbell, Lock, Play, Route, TrendingUp } from "lucide-react";
import { usePlanAccess } from "../services/planAccess.js";
import { cats, img } from "../data/content.js";
import Expert from "../components/Expert.jsx";
import SectionTitle from "../components/SectionTitle.jsx";
import VideoCard from "../components/VideoCard.jsx";
import { getCategories, getPreferences, getProfessionals, getVideos } from "../services/wellflix.js";

export default function Home({ go, user }) {
  const [content, setContent] = useState({ categories: [], videos: [], professionals: [] });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [preferences, setPreferences] = useState(null);
  const { access, includes } = usePlanAccess();
  const resume = preferences?.resume;
  const leadVideo = resume || content.videos[0] || null;
  const suggestions = preferences?.recommendations || content.videos.slice(0, 4);

  useEffect(() => {
    if (!user?.accessToken) return;
    let active = true;
    getPreferences(user.accessToken).then((data) => {
      if (active) setPreferences(data);
    }).catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [user?.accessToken]);

  useEffect(() => {
    let active = true;
    Promise.all([getCategories(), getVideos(), getProfessionals()])
      .then(([categories, videos, professionals]) => {
        if (active) setContent({ categories, videos, professionals });
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const stats = [
    [content.videos.length, "vídeos publicados"],
    [content.professionals.length, "profissionais verificados"],
    [content.categories.length, "categorias"],
  ];

  return (
    <main className="home">
      <section className="home-hero">
        <img className="home-hero-bg" src={resume?.[3] || img.athlete} alt="" />
        <div className="home-hero-inner wrap">
          <div className="hero-copy">
            <span className="pill">◉ CONTEÚDO 100% CERTIFICADO</span>
            <h1>
              Seu próximo nível
              <br />
              começa com
              <br />
              <span className="highlight">orientação certa.</span>
            </h1>
            <p>
              Do primeiro treino ao avançado: vídeos passo a passo de
              profissionais verificados, no seu ritmo e sem pressão.
            </p>
            <div className="actions">
              <button className="green" onClick={() => go("explorar", { query: "treino curto" })}>
                Começar pelo básico <ArrowUpRight size={15} />
              </button>
              <button className="ghost-button" onClick={() => go("planos")}>
                Conhecer planos
              </button>
            </div>
            <dl className="hero-stats">
              {stats.map(([value, label]) => (
                <div key={label}>
                  <dt>{loading ? "—" : value}</dt>
                  <dd>{label}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div
            className="hero-feature"
            role={leadVideo ? "link" : undefined}
            tabIndex={leadVideo ? 0 : -1}
            aria-label={leadVideo ? `Assistir vídeo: ${leadVideo[0]}` : "Conteúdo em destaque indisponível"}
            onClick={() => leadVideo && go("detalhe", leadVideo)}
            onKeyDown={(event) => {
              if (leadVideo && event.key === "Enter") {
                event.preventDefault();
                go("detalhe", leadVideo);
              }
            }}
          >
            {leadVideo ? <>
              <img src={leadVideo[3] || img.athlete} alt="" />
              <div className="featured">
                <span>{resume ? "CONTINUAR ASSISTINDO" : "EM DESTAQUE"} · {leadVideo[2]}</span>
                <strong>{leadVideo[0]}</strong>
                <small>{resume
                  ? `Retomar em ${Math.floor(resume.resumeAt / 60)}:${String(Math.floor(resume.resumeAt % 60)).padStart(2, "0")}`
                  : `Com ${leadVideo.professional || "Profissional WellFlix"}`} <ChevronRight size={12} /></small>
              </div>
              <span className="hero-feature-play" aria-hidden="true"><Play size={22} fill="currentColor" /></span>
            </> : <div className="featured">
              <span>{loading ? "CARREGANDO DO CATÁLOGO" : "CATÁLOGO WELLFLIX"}</span>
              <strong>{loading ? "Buscando conteúdo publicado…" : "Nenhum vídeo publicado disponível"}</strong>
            </div>}
          </div>
        </div>
      </section>

      <section className="section wrap">
        <SectionTitle
          eyebrow="ENCONTRE SEU FOCO"
          title="Treine do seu jeito"
          action="Ver todas as categorias →"
          onAction={() => go("explorar")}
        />
        <div className="category-chips">
          {content.categories.map((name) => {
            const Icon = cats.find(([categoryName]) => categoryName === name)?.[1] || Dumbbell;
            return (
              <button
                className="category-chip"
                key={name}
                onClick={() => go("explorar", { category: name })}
              >
                <Icon size={16} />
                {name}
                {includes(name) === false && <Lock size={13} aria-label="fora do seu plano" className="chip-lock" />}
              </button>
            );
          })}
          {!loading && content.categories.length === 0 && <p role="status">Nenhuma categoria disponível no momento.</p>}
        </div>
      </section>

      <section className="section wrap">
        <SectionTitle
          eyebrow={preferences ? "PARA VOCÊ" : "EM ALTA"}
          title={preferences ? "Vídeos recomendados" : "Conteúdos que movem atletas"}
          action="Explorar conteúdos →"
          onAction={() => go("explorar")}
        />
        {access && <p className="plan-hint">Seu plano {access.planName}{access.categories ? ` inclui ${access.categories.join(", ")}` : " inclui todas as categorias"}.</p>}
        <div
          className="video-rail"
          onKeyDown={(event) => {
            // Setas percorrem o carrossel (ideia do protótipo de streaming).
            if (!["ArrowRight", "ArrowLeft"].includes(event.key)) return;
            const cards = [...event.currentTarget.querySelectorAll(".video-card")];
            const index = cards.indexOf(document.activeElement);
            if (index < 0) return;
            event.preventDefault();
            cards[Math.max(0, Math.min(cards.length - 1, index + (event.key === "ArrowRight" ? 1 : -1)))]
              .focus({ preventScroll: false });
          }}
        >
          {suggestions.map((video) => (
            <VideoCard key={video.id} video={video} go={go} variant="poster" />
          ))}
          {!loading && suggestions.length === 0 && <p role="status">Nenhum vídeo publicado disponível.</p>}
        </div>
      </section>

      <section className="section wrap how-it-works" aria-labelledby="how-title">
        <span className="eyebrow">COMO FUNCIONA</span>
        <h2 id="how-title">Do primeiro treino ao hábito, em três passos</h2>
        <ol>
          <li>
            <span className="step-icon"><Compass size={22} /></span>
            <strong>Escolha seu foco</strong>
            <p>Diga o que procura com suas palavras, como “treino curto pra iniciante”, e a busca encontra os vídeos certos.</p>
          </li>
          <li>
            <span className="step-icon"><Route size={22} /></span>
            <strong>Monte suas trilhas</strong>
            <p>Organize os vídeos em sequências próprias e acompanhe o progresso de cada etapa.</p>
          </li>
          <li>
            <span className="step-icon"><TrendingUp size={22} /></span>
            <strong>Continue de onde parou</strong>
            <p>Seu histórico guarda onde você parou e as recomendações aprendem com o que você assiste.</p>
          </li>
        </ol>
      </section>

      <section className="trust wrap">
        <div>
          <span className="eyebrow blue">PROFISSIONAIS VERIFICADOS</span>
          <h2>
            Experiência real.
            <br />
            Resultados confiáveis.
          </h2>
          <p>
            Cada especialista passa por uma análise rigorosa de formação e
            experiência antes de entrar na plataforma.
          </p>
          <button
            className="green"
            onClick={() => go("explorar", { type: "professionals" })}
          >
            Conheça os especialistas <ArrowUpRight size={14} />
          </button>
        </div>
        <div className="expert-row">
          {content.professionals.slice(0, 3).map((professional) => (
            <Expert
              key={professional.name}
              name={professional.name}
              role={professional.specialty}
              image={professional.image}
            />
          ))}
          {!loading && content.professionals.length === 0 && <p role="status">Nenhum profissional cadastrado.</p>}
        </div>
      </section>

      <section className="cta-band wrap">
        <div>
          <h2>Pronto para o próximo treino?</h2>
          <p>Escolha o plano que combina com a sua rotina e tenha acesso às categorias que você quer.</p>
        </div>
        <button className="green" onClick={() => go("planos")}>
          Ver planos <ArrowUpRight size={15} />
        </button>
      </section>
      {error && <p className="wrap" role="alert">{error}</p>}
    </main>
  );
}
