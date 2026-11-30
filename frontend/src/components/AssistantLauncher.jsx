import { lazy, Suspense, useState } from "react";
import { MessageCircle, X } from "lucide-react";

// O painel só é baixado quando a pessoa abre o chat: o site continua leve.
const AssistantPanel = lazy(() => import("./AssistantPanel.jsx"));

export default function AssistantLauncher({ go }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const toggle = () => {
    setLoaded(true);
    setOpen((value) => !value);
  };
  return (
    <div className="assistant">
      {loaded && (
        <Suspense fallback={open ? <div className="assistant-panel loading" role="status">Abrindo assistente…</div> : null}>
          <AssistantPanel open={open} onClose={() => setOpen(false)} go={go} />
        </Suspense>
      )}
      <button
        type="button"
        className={`assistant-launcher${open ? " open" : ""}`}
        aria-expanded={open}
        aria-label={open ? "Fechar assistente" : "Abrir assistente de dúvidas"}
        onClick={toggle}
      >
        {open ? <X size={22} /> : <MessageCircle size={22} />}
        {!open && <span>Dúvidas?</span>}
      </button>
    </div>
  );
}
