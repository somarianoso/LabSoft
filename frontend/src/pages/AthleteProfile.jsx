import { useEffect, useState } from "react";
import { CircleCheck, CirclePlay } from "lucide-react";
import { getCurrentSubscription, getMyAthleteProfile, getMyPlaybackHistory, updateMyAthleteName } from "../services/wellflix.js";
import Invoice from "../components/Invoice.jsx";
import RatingHistory from "../components/RatingHistory.jsx";

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" });
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function CurrentPlan({ subscription, error, go }) {
  if (error) return <p role="alert">{error}</p>;
  if (subscription === undefined) return <p role="status">Consultando seu plano…</p>;
  if (!subscription) return <>
    <p>Você ainda não tem um plano.</p>
    <button type="button" className="dark-button" onClick={() => go("planos")}>Ver planos</button>
  </>;

  const price = subscription.preco_mensal_centavos;
  const categories = (subscription.categorias || []).map(({ nome }) => nome);
  return <>
    <p><strong>{subscription.nome_plano}</strong>{Number.isFinite(price) && ` · ${brl.format(price / 100)}/mês`}</p>
    {subscription.limite_categorias === null
      ? <p>Todas as categorias de vídeo</p>
      : categories.length > 0 && <p>Categorias incluídas: {categories.join(", ")}</p>}
    <p className="profile-note">{subscription.situacao === "pendente_pagamento"
      ? "Assinatura demonstrativa registrada. O acesso ao plano já está liberado, sem pagamento."
      : "Assinatura ativa."}</p>
  </>;
}

function elapsed(position) {
  const seconds = Math.floor(position);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function AthleteProfile({ token, go, updateSessionName }) {
  const [profile, setProfile] = useState(null);
  const [name, setName] = useState("");
  const [profileError, setProfileError] = useState("");
  const [activity, setActivity] = useState(null);
  const [activityError, setActivityError] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [tab, setTab] = useState("conta");
  const [subscription, setSubscription] = useState(undefined);
  const [subscriptionError, setSubscriptionError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getMyAthleteProfile(token, controller.signal).then((account) => {
      if (controller.signal.aborted) return;
      setProfile(account);
      setName(account.nome_completo);
    }).catch((error) => { if (!controller.signal.aborted) setProfileError(error.message); });
    getMyPlaybackHistory(token, controller.signal).then((data) => {
      if (!controller.signal.aborted) setActivity(data);
    }).catch((error) => { if (!controller.signal.aborted) setActivityError(error.message); });
    getCurrentSubscription(token, controller.signal).then((data) => {
      if (!controller.signal.aborted) setSubscription(data);
    }).catch(() => { if (!controller.signal.aborted) setSubscriptionError("Não foi possível consultar seu plano agora."); });
    return () => controller.abort();
  }, [token]);

  async function saveName(event) {
    event.preventDefault();
    const nextName = name.trim();
    if (saving || nextName === profile.nome_completo) return;
    if (nextName.length < 2) {
      setNotice({ error: true, message: "Informe um nome com pelo menos dois caracteres." });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const updated = await updateMyAthleteName(nextName, token);
      setProfile(updated);
      setName(updated.nome_completo);
      updateSessionName(updated.nome_completo, token);
      setNotice({ error: false, message: "Nome atualizado." });
    } catch (error) {
      setNotice({ error: true, message: error.message });
    } finally {
      setSaving(false);
    }
  }

  const resume = activity?.continuar;
  const tabs = [
    ["conta", "Minha conta"],
    ["historico", "Histórico"],
    ["avaliacoes", "Minhas avaliações"],
    ["fatura", "Minha fatura"],
  ];

  return (
    <main className="wrap page athlete-profile">
      <header className="page-heading">
        <span className="eyebrow">ÁREA DO ATLETA</span>
        <h1>Meu perfil</h1>
        {profile && <p>Olá, {profile.nome_completo.split(/\s+/)[0]}. Acompanhe seu progresso e ajuste sua conta.</p>}
      </header>
      <nav className="subtabs" aria-label="Seções do perfil">
        {tabs.map(([id, label]) => (
          <button type="button" key={id} className={tab === id ? "active" : ""}
            aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>{label}</button>
        ))}
        <button type="button" onClick={() => go("trilhas")}>Minhas trilhas</button>
        <button type="button" onClick={() => go("configuracoes")}>Configurações</button>
      </nav>
      {resume && <section className="resume-card" aria-labelledby="profile-resume">
        <span className="resume-icon" aria-hidden="true"><CirclePlay size={26} /></span>
        <div>
          <h2 id="profile-resume">Continuar assistindo</h2>
          <p>{resume.titulo}</p>
        </div>
        <button type="button" className="green" onClick={() => go("detalhe", { id: resume.id })}>
          Retomar em {elapsed(resume.posicao_segundos)}
        </button>
      </section>}
      {tab === "conta" && <section className="profile-card" aria-labelledby="profile-account">
        <h2 id="profile-account">Minha conta</h2>
        {profileError && <p role="alert">{profileError}</p>}
        {!profile && !profileError && <p role="status">Carregando perfil…</p>}
        {profile && <form onSubmit={saveName}>
          <label htmlFor="athlete-name">Nome</label>
          <input id="athlete-name" value={name} onChange={(event) => setName(event.target.value)}
            disabled={saving} required minLength={2} maxLength={120} autoComplete="name" />
          <p>E-mail <strong>{profile.email}</strong></p>
          <button type="submit" className="green" disabled={saving || name.trim() === profile.nome_completo}>
            {saving ? "Salvando…" : "Salvar nome"}
          </button>
          {notice && <p role={notice.error ? "alert" : "status"}>{notice.message}</p>}
        </form>}
        <h3>Meu plano</h3>
        <CurrentPlan subscription={subscription} error={subscriptionError} go={go} />
      </section>}
      {tab === "avaliacoes" && <section className="profile-card" aria-labelledby="profile-ratings">
        <h2 id="profile-ratings">Minhas avaliações</h2>
        <RatingHistory token={token} go={go} />
      </section>}
      {tab === "fatura" && <section className="profile-card" aria-labelledby="profile-invoice">
        <h2 id="profile-invoice">Minha fatura</h2>
        <h3>Plano atual</h3>
        <CurrentPlan subscription={subscription} error={subscriptionError} go={go} />
        <h3>Consumo do mês</h3>
        <p className="profile-note">O total de consumo considera os vídeos assistidos e o uso do serviço. A mensalidade do plano aparece acima para consulta.</p>
        <Invoice token={token} email={profile?.email} />
      </section>}
      {tab === "historico" && <section className="profile-card" aria-labelledby="profile-history">
        <h2 id="profile-history">Histórico de vídeos</h2>
        {activityError && <p role="alert">{activityError}</p>}
        {!activity && !activityError && <p role="status">Carregando histórico…</p>}
        {activity?.historico.length === 0 && <p>Seus vídeos assistidos aparecem aqui.</p>}
        {activity?.historico.length > 0 && <ul className="athlete-history">
          {activity.historico.map((video) => <li key={`${video.id}-${video.iniciada_em}`}>
            <button type="button" onClick={() => go("detalhe", { id: video.id })}>
              <span className={`history-badge${video.concluido ? " done" : ""}`} aria-hidden="true">
                {video.concluido ? <CircleCheck size={16} /> : <CirclePlay size={16} />}
              </span>
              <strong>{video.titulo}</strong>
              <small><time dateTime={video.iniciada_em}>{dateFormat.format(new Date(video.iniciada_em))}</time>
                {" · "}{video.concluido ? "Concluído" : "Iniciado"}</small>
            </button>
          </li>)}
        </ul>}
      </section>}
    </main>
  );
}
