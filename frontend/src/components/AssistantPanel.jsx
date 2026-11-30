import { useEffect, useRef, useState } from "react";
import { ArrowUp, Bot, Play, Sparkles } from "lucide-react";
import { actionsFor, askAssistant, assistantStatus, localAnswer } from "../services/assistant.js";
import { getCategories, getVideos } from "../services/wellflix.js";

const suggestions = [
  "Sou iniciante, por onde começo?",
  "Quais são os planos?",
  "Me indica um treino curto",
  "Como monto uma trilha?",
  "Falar com o suporte",
];
const welcome = {
  from: "bot",
  text: "Oi! Sou o assistente da WellFlix. Tire dúvidas sobre planos, conta e trilhas, ou peça uma indicação de vídeo.",
};

export default function AssistantPanel({ open, onClose, go }) {
  const [messages, setMessages] = useState([welcome]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const catalog = useRef({ videos: [], categories: [] });
  const list = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    assistantStatus().then(setAiEnabled);
    Promise.all([getVideos(), getCategories()])
      .then(([videos, categories]) => { catalog.current = { videos, categories }; })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);
  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, onClose]);

  async function send(text) {
    const question = text.trim();
    if (!question || busy) return;
    const history = [...messages, { from: "user", text: question }];
    setMessages(history);
    setDraft("");
    const { videos, categories } = catalog.current;
    const local = localAnswer(question, videos, categories);
    // Pedidos de vídeo usam o catálogo carregado; o resto vai para a IA quando ativa.
    if (!aiEnabled || local.videos) {
      setMessages([...history, { from: "bot", ...local }]);
      return;
    }
    setBusy(true);
    try {
      const reply = await askAssistant(history.filter((message) => message !== welcome));
      setMessages([...history, { from: "bot", text: reply, actions: actionsFor(question), ai: true }]);
    } catch {
      setMessages([...history, { from: "bot", ...local }]);
    } finally {
      setBusy(false);
    }
  }

  const navigate = (page, payload) => {
    go(page, payload);
    onClose();
  };

  return (
    <section className="assistant-panel" hidden={!open} aria-label="Assistente de dúvidas">
      <header>
        <span className="assistant-avatar" aria-hidden="true"><Bot size={18} /></span>
        <div>
          <strong>Assistente WellFlix</strong>
          <small>{aiEnabled ? <><Sparkles size={11} /> Respostas com IA</> : "Respostas rápidas"}</small>
        </div>
      </header>
      <div className="assistant-messages" ref={list} aria-live="polite">
        {messages.map((message, index) => (
          <div className={`assistant-message ${message.from}`} key={index}>
            <p>{message.text}</p>
            {message.videos && (
              <ul className="assistant-videos">
                {message.videos.map((video) => (
                  <li key={video.id || video[0]}>
                    <button type="button" onClick={() => navigate("detalhe", video)}>
                      <img src={video[3]} alt="" />
                      <span>
                        <strong>{video[0]}</strong>
                        <small>{video[1]} · {video[2]}</small>
                      </span>
                      <Play size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {message.actions?.length > 0 && (
              <div className="assistant-actions">
                {message.actions.map((action) => (
                  <button type="button" key={action.label} onClick={() => navigate(action.page, action.payload)}>
                    {action.label} →
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {busy && <div className="assistant-message bot typing" role="status"><span /><span /><span /></div>}
      </div>
      {messages.length === 1 && (
        <div className="assistant-suggestions">
          {suggestions.map((suggestion) => (
            <button type="button" key={suggestion} onClick={() => send(suggestion)}>{suggestion}</button>
          ))}
        </div>
      )}
      <form className="assistant-input" onSubmit={(event) => { event.preventDefault(); send(draft); }}>
        <input
          ref={input}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Escreva sua dúvida…"
          maxLength={600}
          aria-label="Sua dúvida"
        />
        <button type="submit" className="green" disabled={!draft.trim() || busy} aria-label="Enviar">
          <ArrowUp size={16} />
        </button>
      </form>
    </section>
  );
}
