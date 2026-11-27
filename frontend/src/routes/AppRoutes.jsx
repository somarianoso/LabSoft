import Profile from "../pages/Profile.jsx";
import Home from "../pages/Home.jsx";
import Explore from "../pages/Explore.jsx";
import Plans from "../pages/Plans.jsx";
import Professional from "../pages/Professional.jsx";
import CreatorStudio from "../pages/CreatorStudio.jsx";
import Trails from "../pages/Trails.jsx";
import Detail from "../pages/Detail.jsx";
import Moderator from "../pages/Moderator.jsx";
import Signup from "../pages/Signup.jsx";
import Checkout from "../pages/Checkout.jsx";

const routes = {
  home: Home,
  explorar: Explore,
  planos: Plans,
  profissionais: Professional,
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
  "profissionais",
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
  exploreCategory,
  exploreType,
  selectedPlan,
  customTrails,
  trailsLoading,
  trailsError,
  createCustomTrail,
  addVideoToCustomTrail,
  deleteCustomTrail,
  removeVideoFromCustomTrail,
  rateVideo,
}) {
  if (page === "perfil" && user) return <Profile key={user.id} user={user} go={go} />;
  if (page === "login" || page === "perfil") {
    return <Signup key="login" mode="login" go={go} onSuccess={login} />;
  }
  if (page === "cadastro") {
    return <Signup go={go} />;
  }
  if (page === "checkout") {
    return <Checkout plan={selectedPlan} go={go} user={user} />;
  }
  if (page === "detalhe") {
    return (
      <Detail
        key={selectedVideo?.id}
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
      {...(routesWithNavigation.has(page) ? { go } : {})}
      {...(page === "trilhas" ? { user, customTrails, trailsLoading, trailsError, deleteCustomTrail, removeVideoFromCustomTrail } : {})}
      {...(page === "profissionais"
        ? { isOwnProfile: role === "profissional", user }
        : {})}
      {...(page === "estudio" || page === "moderador" ? { user } : {})}
      {...(page === "explorar"
        ? { initialCategory: exploreCategory, initialType: exploreType }
        : {})}
    />
  );
}
