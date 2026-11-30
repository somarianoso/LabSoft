import { Compass, House, Route, UserRound } from "lucide-react";

// Navegação inferior no celular (ideia do protótipo de streaming): os destinos
// principais ficam ao alcance do polegar. Só aparece em telas estreitas (CSS).
export default function MobileNav({ page, go, user }) {
  const isAthlete = user?.roles?.includes("atleta");
  const items = [
    ["home", "Início", House],
    ["explorar", "Explorar", Compass],
    ["trilhas", "Trilhas", Route],
    isAthlete ? ["perfil", "Perfil", UserRound] : ["login", "Entrar", UserRound],
  ];
  return (
    <nav className="mobile-nav" aria-label="Navegação principal no celular">
      {items.map(([target, label, Icon]) => (
        <button
          type="button"
          key={target}
          className={page === target ? "active" : ""}
          aria-current={page === target ? "page" : undefined}
          onClick={() => go(target)}
        >
          <Icon size={20} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
