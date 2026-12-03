import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ChevronDown, Search, ShieldCheck, Sparkles, Star, X } from "lucide-react";
import ExploreFilters from "../components/ExploreFilters.jsx";
import VideoCard from "../components/VideoCard.jsx";
import { professionalProfilePath } from "../routes/professionalProfile.js";
import { getCategories, getProfessionals, getVideos } from "../services/wellflix.js";
import { describeSearch, hasSmartFilters, matchesVideo, parseSearch } from "../services/assistant.js";

// Nenhuma nota marcada = mostra todos, inclusive vídeos recém-publicados (ainda sem avaliação).

export default function Explore({
  go,
  initialCategory = "Todos",
  initialType = "videos",
  initialQuery = "",
}) {
  const savedSearch = globalThis.history?.state?.professionalSearch;
  const [query, setQuery] = useState(savedSearch?.query ?? initialQuery);
  const [searchType, setSearchType] = useState(savedSearch ? "professionals" : initialType);
  const [selectedCategories, setSelectedCategories] = useState(() =>
    new Set(savedSearch?.categories ?? (initialCategory === "Todos" ? [] : [initialCategory])),
  );
  const [selectedRatings, setSelectedRatings] = useState(() => new Set(savedSearch?.ratings));
  const [videos, setVideos] = useState([]);
  const [professionals, setProfessionals] = useState([]);
  const [videoCategories, setVideoCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([getCategories(), getVideos(), getProfessionals()])
      .then(([categories, catalogVideos, creators]) => {
        if (!active) return;
        setVideoCategories(categories);
        setVideos(catalogVideos);
        setProfessionals(creators);
      })
      .catch((requestError) => active && setError(requestError.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);
  const isVideoSearch = searchType === "videos";
  const visibleCategories = new Set(videoCategories);
  const categories = isVideoSearch
    ? videoCategories
    : [...new Set(professionals.flatMap((professional) => professional.categories))]
        .filter((category) => visibleCategories.has(category));
  // Busca inteligente: "treino curto pra joelho" vira categoria + duração.
  const parsedQuery = useMemo(() => parseSearch(query, videoCategories), [query, videoCategories]);
  const smartSearch = isVideoSearch && hasSmartFilters(parsedQuery);
  const results = useMemo(() => isVideoSearch
    ? videos.filter(
        (video) =>
          (selectedCategories.size === 0 || selectedCategories.has(video[1])) &&
          (selectedRatings.size === 0 || [...selectedRatings].some((rating) => (video.rating ?? 0) >= rating)) &&
          (smartSearch
            ? matchesVideo(video, parsedQuery)
            : `${video[0]} ${video[1]}`
                .toLowerCase()
                .includes(query.trim().toLowerCase())),
      )
    : professionals.filter(
        (professional) =>
          (selectedCategories.size === 0 ||
            professional.categories.some((category) =>
              selectedCategories.has(category),
            )) &&
          (selectedRatings.size === 0 || [...selectedRatings].some((rating) => (professional.rating ?? 0) >= rating)) &&
          `${professional.name} ${professional.specialty} ${professional.categories.join(" ")}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      ), [isVideoSearch, videos, professionals, selectedCategories, selectedRatings, query, smartSearch, parsedQuery]);
  const resultNoun = isVideoSearch
    ? results.length === 1
      ? "vídeo"
      : "vídeos"
    : results.length === 1
      ? "profissional"
      : "profissionais";
  const resultText = `${results.length} ${resultNoun}`;
  const changeSearchType = (event) => {
    setSearchType(event.target.value);
    setSelectedCategories(new Set());
  };
  const toggleCategory = (category) => {
    if (category === "Todos") {
      setSelectedCategories(new Set());
      return;
    }
    setSelectedCategories((current) => {
      const next = new Set(current);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  };
  const toggleRating = (rating) => {
    setSelectedRatings((current) => {
      const next = new Set(current);
      if (next.has(rating)) next.delete(rating);
      else next.add(rating);
      return next;
    });
  };
  const clearFilters = () => {
    setSelectedCategories(new Set());
    setSelectedRatings(new Set());
    setQuery("");
  };
  const openProfessional = (event, id) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.history.replaceState({
      ...window.history.state,
      professionalSearch: { query, categories: [...selectedCategories], ratings: [...selectedRatings] },
    }, "");
    go("profissionais", { id });
  };

  return (
    <main className="wrap page">
      <span className="eyebrow">BIBLIOTECA WELLFLIX</span>
      <h1>{isVideoSearch ? "Conteúdo para a sua evolução" : "Conheça nossos profissionais"}</h1>
      <div className="search-large">
        <Search size={16} />
        <input
          id={isVideoSearch ? "video-search" : "professional-search"}
          type="search"
          aria-label={`Pesquisar ${isVideoSearch ? "vídeos" : "profissionais"}`}
          placeholder={
            isVideoSearch
              ? "Pesquise do seu jeito: “treino curto pra joelho”, “yoga 20 min”…"
              : "Pesquisar por profissional ou categoria"
          }
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span data-testid={isVideoSearch ? "video-result-count" : "explore-result-count"}>
          {resultText} encontrado{results.length === 1 ? "" : "s"}
        </span>
      </div>
      {isVideoSearch && (
        <div className="smart-search" aria-live="polite">
          {smartSearch ? <>
            <span className="smart-label"><Sparkles size={14} /> Entendi:</span>
            {describeSearch(parsedQuery).map((part) => <span className="smart-chip" key={part}>{part}</span>)}
            {parsedQuery.terms.length > 0 && <span className="smart-chip muted">“{parsedQuery.terms.join(" ")}”</span>}
            <button type="button" className="smart-clear" onClick={() => setQuery("")}>
              <X size={13} /> Limpar busca
            </button>
          </> : <>
            <span className="smart-label"><Sparkles size={14} /> Busca inteligente</span>
            {["Treino curto pra joelho", "Yoga até 20 min", "Musculação bem avaliada", "Algo para dormir melhor"].map((example) => (
              <button type="button" className="smart-chip" key={example} onClick={() => setQuery(example)}>{example}</button>
            ))}
          </>}
        </div>
      )}
      <div className="explore-layout">
        <ExploreFilters
          categories={categories}
          selectedCategories={selectedCategories}
          onCategoryChange={toggleCategory}
          selectedRatings={selectedRatings}
          onRatingChange={toggleRating}
          onClear={clearFilters}
        />
        <div className="results">
          <div className="result-head">
            <span>
              {resultText} encontrado{results.length === 1 ? "" : "s"}
            </span>
            <label className="result-type">
              <span>Buscar por</span>
              <span className="result-type-control">
                <select
                  aria-label="Buscar por"
                  data-testid="explore-result-type"
                  value={searchType}
                  onChange={changeSearchType}
                >
                  <option value="videos">Vídeos</option>
                  <option value="professionals">Profissionais</option>
                </select>
                <ChevronDown size={14} aria-hidden="true" />
              </span>
            </label>
          </div>
          {loading && <p role="status">Carregando vídeos…</p>}
          {error && <p role="alert">Não foi possível carregar os dados: {error}</p>}
          {isVideoSearch ? (
            <div className="video-grid" data-testid="video-results">
              {results.map((video) => (
                <VideoCard key={video[0]} video={video} go={go} />
              ))}
            </div>
          ) : (
            <div className="professional-grid" data-testid="professional-results">
              {results.map((professional) => (
                <a
                  className="professional-card"
                  href={professionalProfilePath(professional.id)}
                  aria-label={`Ver perfil de ${professional.name}`}
                  onClick={(event) => openProfessional(event, professional.id)}
                  key={professional.id}
                >
                  <img src={professional.image} alt="" />
                  <div className="professional-card-content">
                    <h2>
                      {professional.name} <ShieldCheck size={14} />
                    </h2>
                    <p>{professional.specialty}</p>
                    <strong>Publica conteúdo sobre</strong>
                    <div className="professional-categories">
                      {professional.categories.filter((category) => visibleCategories.has(category)).map((category) => (
                        <span key={category}>{category}</span>
                      ))}
                    </div>
                    <div className="professional-card-footer">
                      <span className="professional-rating">
                        <Star size={12} fill="currentColor" /> {(professional.rating ?? 0).toFixed(1)}
                      </span>
                      <span className="professional-profile-link">Ver perfil <ArrowUpRight size={13} aria-hidden="true" /></span>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )}
          {results.length === 0 && (
            <p role="status">
              Nenhum {isVideoSearch ? "vídeo" : "profissional"} encontrado para
              essa busca.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
