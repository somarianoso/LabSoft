import { useEffect, useState } from "react";
import Header from "./components/Header.jsx";
import Footer from "./components/Footer.jsx";
import AssistantLauncher from "./components/AssistantLauncher.jsx";
import MobileNav from "./components/MobileNav.jsx";
import AppRoutes from "./routes/AppRoutes.jsx";
import { professionalIdFromPath, professionalProfilePath } from "./routes/professionalProfile.js";
import { sessionExpiredEvent } from "./services/api.js";
import { addMyRole } from "./services/auth.js";
import { defaultPlan } from "./data/plans.js";
import { readPreferences } from "./services/preferences.js";
import {
  addTrailVideo,
  clearSession,
  createTrail,
  deleteTrail,
  getMyTrails,
  readSession,
  removeTrailVideo,
  saveSession,
  saveVideoRating,
} from "./services/wellflix.js";

const pathsByPage = {
  home: "/inicio",
  explorar: "/explorar",
  planos: "/planos",
  profissionais: "/profissionais",
  estudio: "/estudio",
  trilhas: "/trilhas",
  perfil: "/meu-perfil",
  detalhe: "/detalhe",
  moderador: "/moderador",
  consumo: "/moderador/consumo",
  cadastro: "/cadastro",
  login: "/entrar",
  checkout: "/checkout",
  configuracoes: "/configuracoes",
};
const pagesByPath = Object.fromEntries(
  Object.entries(pathsByPage).map(([page, path]) => [path, page]),
);

function pageFromLocation() {
  if (window.location.pathname === "/administrador") return "consumo";
  if (professionalIdFromPath(window.location.pathname)) return "profissionais";
  return pagesByPath[window.location.pathname] || "home";
}

function roleForPage(page, activeRole) {
  if (page === "moderador" || page === "consumo") return "moderador";
  if (activeRole && activeRole !== "administrador") return activeRole;
  if (page === "estudio") return "profissional";
  return "atleta";
}

export default function App() {
  const initialPage = pageFromLocation();
  const initialHistoryState = window.history.state || {};
  const savedSession = readSession();
  const [page, setPage] = useState(initialPage);
  const [role, setRole] = useState(
    roleForPage(initialPage, savedSession?.role || initialHistoryState.role),
  );
  const [menu, setMenu] = useState(false);
  const [authSession, setAuthSession] = useState(savedSession);
  const user = authSession?.user
    ? { ...authSession.user, accessToken: authSession.accessToken }
    : null;
  const [selectedVideo, setSelectedVideo] = useState(
    initialHistoryState.selectedVideo || null,
  );
  const [professionalId, setProfessionalId] = useState(() => professionalIdFromPath(window.location.pathname));
  const [trailSearch, setTrailSearch] = useState(() => window.location.search);
  const [exploreCategory, setExploreCategory] = useState(
    initialHistoryState.exploreCategory || "Todos",
  );
  const [exploreType, setExploreType] = useState(
    initialHistoryState.exploreType || "videos",
  );
  const [exploreQuery, setExploreQuery] = useState(
    initialHistoryState.exploreQuery || "",
  );
  const [selectedPlan, setSelectedPlan] = useState(
    initialHistoryState.selectedPlan || defaultPlan,
  );
  const [customTrails, setCustomTrails] = useState([]);
  const [trailsLoading, setTrailsLoading] = useState(false);
  const [trailsError, setTrailsError] = useState("");

  useEffect(() => {
    const restoreNavigation = (navigationState) => {
      const restoredPage = pageFromLocation();
      const state = navigationState || {};

      setPage(restoredPage);
      setRole(roleForPage(restoredPage, state.role));
      setSelectedVideo(state.selectedVideo || null);
      setProfessionalId(professionalIdFromPath(window.location.pathname));
      setTrailSearch(window.location.search);
      setExploreCategory(state.exploreCategory || "Todos");
      setExploreType(state.exploreType || "videos");
      setExploreQuery(state.exploreQuery || "");
      setSelectedPlan(state.selectedPlan || defaultPlan);
      setMenu(false);
      window.scrollTo(0, 0);
    };

    const basePath = professionalId ? professionalProfilePath(professionalId) : pathsByPage[page] || pathsByPage.home;
    const path = `${basePath}${
      page === "trilhas" ? window.location.search : ""
    }`;
    window.history.replaceState(
      {
        ...initialHistoryState,
        page,
        role,
        selectedVideo,
        exploreCategory,
        exploreType,
        exploreQuery,
        selectedPlan,
      },
      "",
      path,
    );
    const handlePopState = (event) => restoreNavigation(event.state);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const isAthlete = Boolean(user?.roles?.includes("atleta"));

  useEffect(() => {
    const expire = () => {
      clearSession();
      setAuthSession(null);
    };
    window.addEventListener(sessionExpiredEvent, expire);
    return () => window.removeEventListener(sessionExpiredEvent, expire);
  }, []);

  useEffect(() => {
    if (!user?.accessToken || !isAthlete) {
      setCustomTrails([]);
      setTrailsLoading(false);
      setTrailsError("");
      return;
    }
    let active = true;
    setCustomTrails([]);
    setTrailsLoading(true);
    setTrailsError("");
    getMyTrails(user.accessToken)
      .then((trails) => active && setCustomTrails(trails))
      .catch((error) => active && setTrailsError(error.message))
      .finally(() => active && setTrailsLoading(false));
    return () => { active = false; };
  }, [user?.accessToken, isAthlete]);

  const go = (next, payload, nextRole = role) => {
    const nextProfessionalId = next === "profissionais" ? payload?.id || null : null;
    const navigationState = {
      page: next,
      role: nextRole,
      selectedVideo:
        next === "detalhe" && payload ? payload : selectedVideo,
      exploreCategory:
        next === "explorar" ? payload?.category || "Todos" : exploreCategory,
      exploreType:
        next === "explorar" ? payload?.type || "videos" : exploreType,
      exploreQuery:
        next === "explorar" ? payload?.query || "" : exploreQuery,
      selectedPlan:
        next === "checkout" && payload ? payload : selectedPlan,
    };

    window.history.pushState(
      navigationState,
      "",
      nextProfessionalId ? professionalProfilePath(nextProfessionalId) : pathsByPage[next] || pathsByPage.home,
    );
    setRole(nextRole);
    setSelectedVideo(navigationState.selectedVideo);
    setProfessionalId(nextProfessionalId);
    setTrailSearch("");
    setExploreCategory(navigationState.exploreCategory);
    setExploreType(navigationState.exploreType);
    setExploreQuery(navigationState.exploreQuery);
    setSelectedPlan(navigationState.selectedPlan);
    setPage(next);
    setMenu(false);
    window.scrollTo(0, 0);
  };
  const createCustomTrail = async (name, video) => {
    if (!user?.accessToken) throw new Error("Entre na sua conta de atleta para criar uma trilha.");
    const newTrail = await createTrail(name, video, user.accessToken);
    setCustomTrails((current) => [newTrail, ...current]);
    return newTrail;
  };
  const addVideoToCustomTrail = async (trailId, video) => {
    if (!user?.accessToken) throw new Error("Entre na sua conta de atleta para editar uma trilha.");
    await addTrailVideo(trailId, video, user.accessToken);
    setCustomTrails((current) =>
      current.map((trail) =>
        trail.id === trailId &&
        !trail.videos.some((savedVideo) => savedVideo.id === video.id)
          ? { ...trail, videos: [...trail.videos, video] }
          : trail,
      ),
    );
  };
  const deleteCustomTrail = async (trailId) => {
    if (!user?.accessToken) throw new Error("Entre na sua conta de atleta para excluir uma trilha.");
    await deleteTrail(trailId, user.accessToken);
    setCustomTrails((current) => current.filter((trail) => trail.id !== trailId));
  };
  const removeVideoFromCustomTrail = async (trailId, videoId) => {
    if (!user?.accessToken) throw new Error("Entre na sua conta de atleta para editar uma trilha.");
    await removeTrailVideo(trailId, videoId, user.accessToken);
    setCustomTrails((current) => current.map((trail) => trail.id === trailId
      ? { ...trail, videos: trail.videos.filter((video) => video.id !== videoId) }
      : trail));
  };
  const rateVideo = async (video, liked) => {
    if (!user?.accessToken) throw new Error("Entre na sua conta de atleta para avaliar vídeos.");
    await saveVideoRating(video, liked, user.accessToken);
  };
  const login = (session) => {
    saveSession(session);
    setAuthSession(session);
    const startPage = session.role === "atleta" ? readPreferences().paginaInicial : "home";
    go(session.role === "moderador" ? "moderador" : startPage, undefined, session.role);
  };
  const switchRole = (nextRole) => {
    if (!user?.roles?.includes(nextRole)) return;
    go(
      nextRole === "moderador"
        ? "moderador"
        : nextRole === "profissional"
          ? "estudio"
          : "home",
      undefined,
      nextRole,
    );
  };
  const activateRole = async (nextRole) => {
    if (!user?.accessToken || !user.roles?.includes("moderador")) return;
    const response = await addMyRole(nextRole, user.accessToken);
    const session = {
      accessToken: response.access_token,
      role: response.usuario.papel,
      user: {
        id: response.usuario.id,
        name: response.usuario.nome_completo,
        email: response.usuario.email,
        roles: response.usuario.papeis,
      },
    };
    saveSession(session);
    setAuthSession(session);
    go(nextRole === "profissional" ? "estudio" : "home", undefined, nextRole);
  };
  const logout = () => {
    clearSession();
    setAuthSession(null);
    setRole("atleta");
    go("home", undefined, "atleta");
  };
  const updateSessionName = (name, token) => {
    const session = readSession();
    if (session?.accessToken !== token) return;
    const updated = { ...session, user: { ...session.user, name } };
    saveSession(updated);
    setAuthSession(updated);
  };
  return (
    <div className="site">
      <Header
        page={page}
        professionalId={professionalId}
        role={role}
        go={go}
        switchRole={switchRole}
        activateRole={activateRole}
        menu={menu}
        setMenu={setMenu}
        user={user}
        logout={logout}
      />
      <AppRoutes
        page={page}
        role={role}
        go={go}
        login={login}
        user={user}
        customTrails={customTrails}
        trailsLoading={trailsLoading}
        trailsError={trailsError}
        createCustomTrail={createCustomTrail}
        addVideoToCustomTrail={addVideoToCustomTrail}
        deleteCustomTrail={deleteCustomTrail}
        removeVideoFromCustomTrail={removeVideoFromCustomTrail}
        rateVideo={rateVideo}
        updateSessionName={updateSessionName}
        selectedVideo={selectedVideo}
        professionalId={professionalId}
        trailSearch={trailSearch}
        exploreCategory={exploreCategory}
        exploreType={exploreType}
        exploreQuery={exploreQuery}
        selectedPlan={selectedPlan}
      />
      {!['cadastro', 'login', 'checkout'].includes(page) && <Footer role={role} go={go} />}
      {role !== "moderador" && <AssistantLauncher go={go} />}
      {(role === "atleta" || !user) && !["login", "cadastro", "checkout"].includes(page) && <MobileNav page={page} go={go} user={user} />}
    </div>
  );
}
