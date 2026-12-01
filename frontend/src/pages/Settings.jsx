import { useState } from "react";
import { Gauge, LayoutGrid, MonitorPlay, Palette, RotateCcw, Type } from "lucide-react";
import {
  defaultPreferences,
  readPreferences,
  resetPreferences,
  savePreferences,
} from "../services/preferences.js";

const speeds = [0.75, 1, 1.25, 1.5, 2];
const startPages = [
  ["home", "Início"],
  ["explorar", "Explorar"],
  ["trilhas", "Minhas trilhas"],
];

function Segmented({ name, value, options, onChange }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={name}>
      {options.map(([optionValue, label]) => (
        <button
          type="button"
          role="radio"
          aria-checked={value === optionValue}
          className={value === optionValue ? "selected" : ""}
          key={String(optionValue)}
          onClick={() => onChange(optionValue)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ id, label, hint, checked, onChange }) {
  return (
    <div className="setting-row">
      <span>
        <label htmlFor={id}>{label}</label>
        {hint && <small>{hint}</small>}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </div>
  );
}

export default function Settings({ user, go }) {
  const [prefs, setPrefs] = useState(readPreferences);
  const [notice, setNotice] = useState("");
  const update = (key, value) => {
    setPrefs(savePreferences({ ...prefs, [key]: value }));
    setNotice("Preferência salva neste navegador.");
  };
  const isDefault = Object.keys(defaultPreferences).every(
    (key) => prefs[key] === defaultPreferences[key],
  );

  return (
    <main className="wrap page settings-page">
      <header className="page-heading">
        <span className="eyebrow">PREFERÊNCIAS</span>
        <h1>Configurações</h1>
        <p>
          Ajuste a WellFlix ao seu jeito. As escolhas ficam salvas neste navegador e valem
          {user ? " para qualquer perfil desta conta" : " mesmo sem entrar na conta"}.
        </p>
      </header>

      <div className="settings-grid">
        <section className="settings-card" aria-labelledby="settings-theme">
          <h2 id="settings-theme"><Palette size={18} /> Aparência</h2>
          <div className="setting-row">
            <span>
              <span className="setting-label">Tema</span>
              <small>O claro é mais legível de dia; o escuro é o visual original da WellFlix.</small>
            </span>
            <Segmented name="Tema" value={prefs.tema}
              options={[["claro", "Claro"], ["escuro", "Escuro"]]}
              onChange={(value) => update("tema", value)} />
          </div>
        </section>

        <section className="settings-card" aria-labelledby="settings-reading">
          <h2 id="settings-reading"><Type size={18} /> Leitura e acessibilidade</h2>
          <div className="setting-row">
            <span>
              <span className="setting-label">Tamanho do texto</span>
              <small>Aumenta textos e controles de todas as telas.</small>
            </span>
            <Segmented name="Tamanho do texto" value={prefs.tamanhoTexto}
              options={[["normal", "Normal"], ["grande", "Grande"]]}
              onChange={(value) => update("tamanhoTexto", value)} />
          </div>
          <Toggle id="pref-motion" label="Reduzir animações"
            hint="Desliga transições e efeitos de movimento."
            checked={prefs.reduzirAnimacoes}
            onChange={(value) => update("reduzirAnimacoes", value)} />
        </section>

        <section className="settings-card" aria-labelledby="settings-layout">
          <h2 id="settings-layout"><LayoutGrid size={18} /> Navegação</h2>
          <div className="setting-row">
            <span>
              <span className="setting-label">Densidade das listas</span>
              <small>Compacta mostra mais vídeos por linha.</small>
            </span>
            <Segmented name="Densidade das listas" value={prefs.densidade}
              options={[["confortavel", "Confortável"], ["compacta", "Compacta"]]}
              onChange={(value) => update("densidade", value)} />
          </div>
          <div className="setting-row">
            <span>
              <span className="setting-label">Abrir depois de entrar</span>
              <small>Página mostrada após o login de atleta.</small>
            </span>
            <Segmented name="Abrir depois de entrar" value={prefs.paginaInicial}
              options={startPages}
              onChange={(value) => update("paginaInicial", value)} />
          </div>
          <Toggle id="pref-reason" label="Explicar recomendações"
            hint="Mostra “Por que este vídeo?” nos cartões recomendados."
            checked={prefs.mostrarMotivoRecomendacao}
            onChange={(value) => update("mostrarMotivoRecomendacao", value)} />
        </section>

        <section className="settings-card" aria-labelledby="settings-player">
          <h2 id="settings-player"><MonitorPlay size={18} /> Reprodução</h2>
          <div className="setting-row">
            <span>
              <span className="setting-label"><Gauge size={14} /> Velocidade padrão</span>
              <small>Aplicada quando um vídeo começa.</small>
            </span>
            <Segmented name="Velocidade padrão" value={prefs.velocidadePadrao}
              options={speeds.map((speed) => [speed, `${String(speed).replace(".", ",")}×`])}
              onChange={(value) => update("velocidadePadrao", value)} />
          </div>
          <div className="setting-row">
            <span>
              <span className="setting-label">Qualidade do vídeo</span>
              <small>Automática escolhe pela sua conexão e baixa a qualidade se o vídeo travar.</small>
            </span>
            <Segmented name="Qualidade do vídeo" value={prefs.qualidadeVideo}
              options={[["auto", "Automática"], ["maxima", "Máxima"], ["padrao", "Padrão"], ["minima", "Econômica"]]}
              onChange={(value) => update("qualidadeVideo", value)} />
          </div>
          <div className="setting-row">
            <span>
              <span className="setting-label">Economia de dados</span>
              <small>Automático liga sozinho em conexão lenta: o vídeo só carrega quando você aperta play.</small>
            </span>
            <Segmented name="Economia de dados" value={prefs.economiaDados}
              options={[["auto", "Automático"], ["sempre", "Sempre"], ["nunca", "Nunca"]]}
              onChange={(value) => update("economiaDados", value)} />
          </div>
          <Toggle id="pref-resume" label="Retomar de onde parei"
            hint="Continua o vídeo no ponto salvo no seu histórico."
            checked={prefs.retomarAutomaticamente}
            onChange={(value) => update("retomarAutomaticamente", value)} />
        </section>
      </div>

      <div className="settings-footer">
        <button type="button" className="dark-button" disabled={isDefault}
          onClick={() => { setPrefs(resetPreferences()); setNotice("Preferências restauradas."); }}>
          <RotateCcw size={14} /> Restaurar padrão
        </button>
        {user?.roles?.includes("atleta") && (
          <button type="button" className="dark-button" onClick={() => go("perfil")}>Voltar ao perfil</button>
        )}
        <p role="status">{notice}</p>
      </div>
    </main>
  );
}
