import { useEffect, useState } from "react";
import { getMyAthleteProfile, getMyPlaybackHistory, updateMyAthleteName } from "../services/wellflix.js";

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" });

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

  return (
    <main className="wrap page athlete-profile">
      <h1>Meu perfil</h1>
      <section aria-labelledby="profile-account">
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
      </section>
      {resume && <section aria-labelledby="profile-resume">
        <h2 id="profile-resume">Continuar assistindo</h2>
        <p>{resume.titulo}</p>
        <button type="button" className="green" onClick={() => go("detalhe", { id: resume.id })}>
          Retomar em {elapsed(resume.posicao_segundos)}
        </button>
      </section>}
      <section aria-labelledby="profile-history">
        <h2 id="profile-history">Histórico de vídeos</h2>
        {activityError && <p role="alert">{activityError}</p>}
        {!activity && !activityError && <p role="status">Carregando histórico…</p>}
        {activity?.historico.length === 0 && <p>Seus vídeos assistidos aparecem aqui.</p>}
        {activity?.historico.length > 0 && <ul className="athlete-history">
          {activity.historico.map((video) => <li key={video.id}>
            <button className="dark-button" type="button" onClick={() => go("detalhe", { id: video.id })}>{video.titulo}</button>
            <span><time dateTime={video.iniciada_em}>{dateFormat.format(new Date(video.iniciada_em))}</time>
              {" · "}{video.concluido ? "Concluído" : "Iniciado"}</span>
          </li>)}
        </ul>}
      </section>
      <section aria-labelledby="profile-trails">
        <h2 id="profile-trails">Minhas trilhas</h2>
        <button type="button" className="dark-button" onClick={() => go("trilhas")}>Abrir minhas trilhas</button>
      </section>
    </main>
  );
}
