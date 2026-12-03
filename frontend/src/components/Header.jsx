import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CirclePlay,
  ChevronDown,
  Menu,
  Plus,
  Moon,
  Settings,
  Sun,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { professionalImage } from "../services/wellflix.js";
import { preferencesChangedEvent, readPreferences, savePreferences } from "../services/preferences.js";

export default function Header({ page, professionalId, role, go, switchRole, activateRole, menu, setMenu, user, logout }) {
  const availableRoles = user?.roles || [];
  const isModerator = availableRoles.includes("moderador");
  const [activating, setActivating] = useState("");
  const [activationError, setActivationError] = useState("");
  const activate = async (nextRole) => {
    if (activating) return;
    setActivating(nextRole);
    setActivationError("");
    try {
      await activateRole(nextRole);
    } catch (error) {
      setActivationError(error.message);
    } finally {
      setActivating("");
    }
  };
  const [theme, setTheme] = useState(() => readPreferences().tema);
  useEffect(() => {
    const sync = (event) => setTheme(event.detail.tema);
    window.addEventListener(preferencesChangedEvent, sync);
    return () => window.removeEventListener(preferencesChangedEvent, sync);
  }, []);
  const toggleTheme = () => {
    savePreferences({ ...readPreferences(), tema: theme === "escuro" ? "claro" : "escuro" });
  };
  const roleName =
    role === "moderador"
      ? "Moderador"
      : role === "profissional"
        ? "Profissional"
        : "Atleta";
  const navItems =
    role === "moderador"
      ? [
          ["home", "Início"],
          ["explorar", "Explorar"],
          ["moderador", "Painel Moderador"],
          ["consumo", "Consumo dos clientes"],
        ]
      : role === "profissional"
        ? [
            ["home", "Início"],
            ["explorar", "Explorar"],
            ["planos", "Planos"],
            ["trilhas", "Minhas trilhas"],
            ["estudio", "Estúdio do criador"],
            ["profissionais", "Meu perfil"],
          ]
        : [
            ["home", "Início"],
            ["explorar", "Explorar"],
            ["planos", "Planos"],
            ["trilhas", "Minhas trilhas"],
          ];
  if (role === "atleta" && availableRoles.includes("atleta")) navItems.push(["perfil", "Meu perfil"]);
  const initials = (user?.name || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
  const firstName = (user?.name || "").split(/\s+/)[0];
  const handleSessionAction = () => user ? logout() : go("login");
  return (
    <header className={`header header-${role}`}>
      <button
        className="mobile-menu"
        type="button"
        aria-label="Menu de navegação"
        aria-expanded={menu}
        aria-controls="header-navigation"
        onClick={() => setMenu(!menu)}
      >
        {menu ? <X /> : <Menu />}
      </button>
      <button
        className="logo"
        onClick={() =>
          go(
            role === "moderador"
              ? "moderador"
              : role === "profissional"
                ? "estudio"
                : "home",
          )
        }
      >
        <span>
          <CirclePlay size={16} />
        </span>
        WellFlix
      </button>
      <nav id="header-navigation" aria-label="Navegação principal" className={menu ? "nav open" : "nav"}>
        {navItems.map(([target, label]) => (
          <button
            className={page === target && (target !== "profissionais" || !professionalId) ? "active" : ""}
            onClick={() => go(target)}
            key={target}
          >
            {label}
          </button>
        ))}
        <button className="nav-session" type="button" onClick={handleSessionAction}>
          {user ? "Sair" : "Entrar"}
        </button>
      </nav>
      <div className="header-actions">
        <button
          className="icon-button"
          aria-label={theme === "escuro" ? "Usar tema claro" : "Usar tema escuro"}
          title={theme === "escuro" ? "Tema claro" : "Tema escuro"}
          onClick={toggleTheme}
        >
          {theme === "escuro" ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <button
          className={`icon-button${page === "configuracoes" ? " active" : ""}`}
          aria-label="Configurações"
          title="Configurações"
          onClick={() => go("configuracoes")}
        >
          <Settings size={17} />
        </button>
        {user && (
          <button
            className="user-chip"
            title={user.name}
            onClick={() => go(role === "atleta" && availableRoles.includes("atleta") ? "perfil" : "configuracoes")}
          >
            <span className="avatar" aria-hidden="true">{initials || <UserRound size={14} />}</span>
            <span className="user-chip-name">{firstName}</span>
          </button>
        )}
        {(availableRoles.length > 1 || isModerator) && <div className="role-switcher">
          <button
            className={`role-trigger${role === "moderador" ? " moderator-trigger" : ""}`}
            aria-label="Selecionar tipo de usuário"
          >
            {role === "moderador" ? (
              <img src={professionalImage(user?.id || user?.name, user?.name)} alt="" />
            ) : (
              <UserRound size={14} />
            )}
            <span className="role-trigger-label">{role === "moderador" ? firstName : roleName}</span>
            <ChevronDown size={13} />
          </button>
          <div className="role-menu">
            <span>Visualizar como</span>
            {availableRoles.includes("atleta") && (
              <button className={role === "atleta" ? "selected" : ""} onClick={() => switchRole("atleta")}>
                <UserRound size={14} /> Atleta comum
              </button>
            )}
            {availableRoles.includes("profissional") && (
              <button className={role === "profissional" ? "selected" : ""} onClick={() => switchRole("profissional")}>
                <BriefcaseBusiness size={14} /> Profissional
              </button>
            )}
            {availableRoles.includes("moderador") && (
              <button className={role === "moderador" ? "selected" : ""} onClick={() => switchRole("moderador")}>
                <ShieldCheck size={14} /> Moderador
              </button>
            )}
            {isModerator && !availableRoles.includes("atleta") && (
              <button disabled={Boolean(activating)} onClick={() => activate("atleta")}>
                <Plus size={14} /> {activating === "atleta" ? "Ativando…" : "Ativar conta de atleta"}
              </button>
            )}
            {isModerator && !availableRoles.includes("profissional") && (
              <button disabled={Boolean(activating)} onClick={() => activate("profissional")}>
                <Plus size={14} /> {activating === "profissional" ? "Ativando…" : "Ativar conta profissional"}
              </button>
            )}
            {activationError && <small role="alert">{activationError}</small>}
          </div>
        </div>}
        <button
          className="login"
          data-testid="header-login"
          onClick={handleSessionAction}
        >
          {user ? "Sair" : "Entrar"}
        </button>
        {role === "atleta" && !user && (
          <button className="green small" onClick={() => go("cadastro")}>
            Começar grátis <ArrowUpRight size={13} />
          </button>
        )}
      </div>
    </header>
  );
}
