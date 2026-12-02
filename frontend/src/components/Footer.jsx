import { CirclePlay } from "lucide-react";

const athleteColumns = [
  ["Plataforma", [["home", "Início"], ["explorar", "Explorar"], ["planos", "Planos"], ["trilhas", "Minhas trilhas"]]],
  ["Sua conta", [["perfil", "Meu perfil"], ["configuracoes", "Configurações"], ["login", "Entrar"], ["cadastro", "Criar conta"]]],
];
const moderatorColumns = [
  ["Plataforma", [["home", "Início"], ["explorar", "Explorar"]]],
  ["Moderação", [["moderador", "Painel Moderador"], ["consumo", "Consumo dos clientes"]]],
  ["Sua conta", [["configuracoes", "Configurações"]]],
];

export default function Footer({ role, go }) {
  const columns = role === "moderador" ? moderatorColumns : athleteColumns;
  return (
    <footer className="site-footer">
      <div className="footer-brand">
        <strong><span><CirclePlay size={16} /></span> WellFlix</strong>
        <p>Treinos, nutrição e recuperação com profissionais verificados.</p>
      </div>
      {columns.map(([title, links]) => (
        <div className="footer-col" key={title}>
          <span>{title}</span>
          {links.map(([page, label]) => (
            <button type="button" key={page} onClick={() => go(page)}>{label}</button>
          ))}
        </div>
      ))}
      <small>
        © 2026 WellFlix{role === "moderador" && " · Painel do Moderador"}
      </small>
    </footer>
  );
}
