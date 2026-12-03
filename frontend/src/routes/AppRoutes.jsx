import Home from "../pages/Home.jsx";
import AdminDashboard from "../pages/AdminDashboard.jsx";
import AthleteProfile from "../pages/AthleteProfile.jsx";
import Explore from "../pages/Explore.jsx";
import Plans from "../pages/Plans.jsx";
import Professional from "../pages/Professional.jsx";
import CreatorStudio from "../pages/CreatorStudio.jsx";
import Trails from "../pages/Trails.jsx";
import Detail from "../pages/Detail.jsx";
import Moderator from "../pages/Moderator.jsx";
import Signup from "../pages/Signup.jsx";
import Checkout from "../pages/Checkout.jsx";
import Settings from "../pages/Settings.jsx";

const routes = {
  home: Home,
  explorar: Explore,
  planos: Plans,
  estudio: CreatorStudio,
  trilhas: Trails,
  detalhe: Detail,
  moderador: Moderator,
  cadastro: Signup,
};
const routesWithNavigation = new Set([
  "home",
  "explorar",
  "planos",
  "trilhas",
  "detalhe",
  "moderador",
]);

export default function AppRoutes({
  page,
  role,
  go,
  login,
  user,
  selectedVideo,
  professionalId,
  trailSearch,
  exploreCategory,
  exploreType,
  exploreQuery,
  selectedPlan,
  customTrails,
  trailsLoading,
  trailsError,
  createCustomTrail,
  addVideoToCustomTrail,
  deleteCustomTrail,
  removeVideoFromCustomTrail,
  rateVideo,
  updateSessionName,
}) {
  if (page === "login") {
    return <Signup mode="login" go={go} onSuccess={login} />;
  }
  if (page === "cadastro") {
    return <Signup go={go} />;
  }
  if (page === "checkout") {
    return <Checkout plan={selectedPlan} go={go} user={user} />;
  }
  if (page === "configuracoes") {
    return <Settings user={user} go={go} />;
  }
  if (page === "profissionais") {
    return <Professional
      key={[professionalId, role, user?.id].join(":")}
      professionalId={professionalId}
      isOwnProfile={!professionalId && role === "profissional"}
      user={user}
      go={go}
    />;
  }
  if (page === "consumo") {
    if (!user?.roles?.includes("moderador")) {
      return <main className="wrap page">
        <h1>Consumo dos clientes</h1>
        <p role="alert">Entre com uma conta de moderador para acessar o painel.</p>
        {!user && <button className="green" onClick={() => go("login")}>Entrar</button>}
      </main>;
    }
    return <AdminDashboard key={user.id} token={user.accessToken} />;
  }
  if (page === "perfil") {
    if (role !== "atleta" || !user?.accessToken || !user.roles?.includes("atleta")) {
      return <main className="wrap page">
        <h1>Meu perfil</h1>
        <p role="alert">Entre como atleta para acessar seu perfil.</p>
        {!user && <button className="green" onClick={() => go("login")}>Entrar</button>}
      </main>;
    }
    return <AthleteProfile key={user.id} token={user.accessToken} go={go} updateSessionName={updateSessionName} />;
  }
  if (page === "detalhe") {
    return (
      <Detail
        key={`${selectedVideo?.id}-${user?.id}-${role}`}
        go={go}
        video={selectedVideo}
        user={user}
        role={role}
        customTrails={customTrails}
        createCustomTrail={createCustomTrail}
        addVideoToCustomTrail={addVideoToCustomTrail}
        rateVideo={rateVideo}
      />
    );
  }
  const Page = routes[page] || Home;
  return (
    <Page
      key={page === "home"
        ? `${user?.id}-${role}`
        : page === "explorar"
          ? `explorar-${exploreType}-${exploreCategory}-${exploreQuery}`
          : page === "trilhas"
            ? `trilhas${trailSearch ?? ""}`
            : page}
      {...(page === "home" && role === "atleta" ? { user } : {})}
      {...(routesWithNavigation.has(page) ? { go } : {})}
      {...(page === "trilhas" ? { user, customTrails, trailsLoading, trailsError, deleteCustomTrail, removeVideoFromCustomTrail } : {})}
      {...(page === "estudio" || page === "moderador" ? { user } : {})}
      {...(page === "explorar"
        ? { initialCategory: exploreCategory, initialType: exploreType, initialQuery: exploreQuery }
        : {})}
    />
  );
}
