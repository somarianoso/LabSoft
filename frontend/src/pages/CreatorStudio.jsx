import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { img } from "../data/content.js";
import { getCategoryRecords, getMyProfessionalRecord, getMySubmissions, submitVideo } from "../services/wellflix.js";

const statusLabels = {
  rascunho: "Rascunho",
  aguardando_revisao: "Aguardando revisão",
  publicado: "Publicado",
  rejeitado: "Rejeitado",
  arquivado: "Arquivado",
};

export default function CreatorStudio({ user }) {
  const [categories, setCategories] = useState([]);
  const [allowedCategories, setAllowedCategories] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [feedback, setFeedback] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [file, setFile] = useState(null);
  const picker = useRef(null);

  const selectFile = (event) => {
    const selected = event.target.files[0];
    if (!selected) return;
    event.target.value = "";
    if (!selected.name.toLowerCase().endsWith(".mp4") || !selected.size || selected.size > 100 * 1024 * 1024) {
      setFile(null);
      setFeedback({ type: "error", message: "Selecione um arquivo MP4 de até 100 MiB que não esteja vazio." });
      return;
    }
    setFile(selected);
    setFeedback(null);
  };

  useEffect(() => {
    if (!user?.accessToken) return;
    Promise.all([
      getCategoryRecords(),
      getMyProfessionalRecord(user.accessToken),
      getMySubmissions(user.accessToken),
    ]).then(([allCategories, profile, videos]) => {
      setCategories(allCategories);
      setAllowedCategories(profile.categorias || []);
      setSubmissions(videos);
    }).catch((error) => setFeedback({ type: "error", message: error.message }));
  }, [user?.accessToken]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    if (!file) {
      setFeedback({ type: "error", message: "Selecione o vídeo MP4 no computador." });
      return;
    }
    if (!user?.accessToken) {
      setFeedback({ type: "error", message: "Entre como profissional para enviar conteúdo." });
      return;
    }
    const form = new FormData(event.currentTarget);
    form.set("arquivo", file);
    const formElement = event.currentTarget;
    setIsSubmitting(true);
    try {
      const created = await submitVideo(form, user.accessToken);
      setSubmissions((current) => [{
        id: created.id,
        0: created.titulo,
        status: created.situacao,
        createdAt: created.data_criacao,
      }, ...current]);
      formElement.reset();
      setFile(null);
      setFeedback({ type: "success", message: `${created.titulo} enviado para aprovação.` });
    } catch (error) {
      setFeedback({ type: "error", message: error.message });
    } finally { setIsSubmitting(false); }
  };

  return (
    <main className="creator-page">
      <section className="creator-hero">
        <div>
          <span className="eyebrow blue">ÁREA DO PROFISSIONAL</span>
          <h1>Estúdio do criador</h1>
          <p>Envie seus vídeos e acompanhe a revisão da moderação.</p>
        </div>
        <div className="creator-profile">
          <img src={img.coach} alt={user?.name || "Profissional"} />
          <span><strong>{user?.name || "Profissional"}</strong><small>Conta autenticada</small></span>
          <ShieldCheck size={15} />
        </div>
      </section>
      <section className="creator-layout">
        <form className="upload-panel" onSubmit={handleSubmit}>
          <div className="creator-section-title">
            <div><span className="eyebrow">NOVO CONTEÚDO</span><h2>Enviar vídeo</h2></div>
            <span className="draft-status" data-testid="upload-state">{feedback?.type === "success" ? "Em análise" : "Rascunho"}</span>
          </div>
          <div className="creator-fields">
            <div className="field-wide">
              <input hidden id="video-file" ref={picker} type="file" accept=".mp4,video/mp4" onChange={selectFile} />
              <button type="button" className="dark-button" disabled={isSubmitting} onClick={() => picker.current.click()}>
                {file ? "Trocar arquivo" : "Selecionar vídeo MP4"}
              </button>
              <p aria-live="polite">{file ? `${file.name} · ${(file.size / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KiB` : "Arquivo MP4 de até 100 MiB"}</p>
            </div>
          </div>
          <div className="creator-fields">
            <label htmlFor="video-title">Título do vídeo<input id="video-title" name="titulo" maxLength={200} disabled={isSubmitting} placeholder="Ex.: Mobilidade para corredores" required /></label>
            <label htmlFor="video-category">Categoria
              <select id="video-category" name="categorias" defaultValue="" disabled={isSubmitting} required>
                <option value="" disabled>Selecione uma categoria</option>
                {categories.filter((category) => allowedCategories.some((allowed) => allowed.id === category.id)).map((category) => <option key={category.id} value={category.id}>{category.nome}</option>)}
              </select>
            </label>
            <label htmlFor="video-duration">Duração em segundos<input id="video-duration" name="duracao_segundos" type="number" min="1" defaultValue="600" disabled={isSubmitting} required /></label>
            <label className="field-wide" htmlFor="video-description">Descrição<textarea id="video-description" name="descricao" maxLength={2000} disabled={isSubmitting} placeholder="Conte o que o atleta vai aprender neste vídeo" rows="4" required /></label>
          </div>
          <div className="upload-footer">
            <button className="green" type="submit" data-testid="upload-submit" disabled={isSubmitting}>{isSubmitting ? "Enviando…" : "Enviar para aprovação"} <ArrowUpRight size={14} /></button>
          </div>
          {feedback && <p role={feedback.type === "error" ? "alert" : "status"}>{feedback.message}</p>}
        </form>
        <aside className="creator-side">
          <div className="creator-stat"><span>CONTEÚDOS</span><strong>{submissions.length}</strong><small>Enviados por você</small></div>
          <div className="creator-list">
            <span className="eyebrow">SEUS ENVIOS</span>
            {submissions.map((video) => <div className="creator-item" key={video.id}><span className="creator-dot dot-0" /><div><strong>{video[0]}</strong><small>{statusLabels[video.status] || video.status} · {new Date(video.createdAt).toLocaleDateString("pt-BR")}</small></div></div>)}
            {submissions.length === 0 && <p>Nenhum envio cadastrado.</p>}
          </div>
        </aside>
      </section>
    </main>
  );
}
