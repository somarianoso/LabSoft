import { useEffect, useState } from "react";
import { apiRequest } from "../services/api.js";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function useAccountData(service, path, token) {
  const [result, setResult] = useState({});
  useEffect(() => {
    if (!token) return;
    let active = true;
    apiRequest(service, path, { token })
      .then(data => active && setResult({ data }))
      .catch(error => active && setResult({ error: error.message }));
    return () => { active = false; };
  }, [service, path, token]);
  return result;
}

function Section({ title, result, children }) {
  return <section><h2>{title}</h2>
    {result.error ? <p role="alert">{result.error}</p> : result.data ? children(result.data) : <p role="status">Carregando…</p>}
  </section>;
}

export default function Profile({ user, go }) {
  const athlete = user.roles?.includes("atleta");
  const token = athlete ? user.accessToken : null;
  const account = useAccountData("auth", "/api/usuarios/me", user.accessToken);
  const subscriptions = useAccountData("account", "/api/assinaturas", token);
  const activity = useAccountData("catalog", "/api/atividade/me", token);
  const ratings = useAccountData("catalog", "/api/avaliacoes/me", token);
  const openVideo = video => go("detalhe", { id: video.id });
  return <main className="wrap page account-profile">
    <h1>Meu perfil</h1>
    <Section title="Dados da conta" result={account}>{details => <>
      <p><strong>{details.nome_completo}</strong><br/>{details.email}</p>
      <p>Perfis de acesso · {details.papeis.join(", ")}</p>
      <p>Conta criada em {new Date(details.data_criacao).toLocaleDateString("pt-BR")}</p>
    </>}</Section>
    {athlete && <>
      <Section title="Minhas assinaturas" result={subscriptions}>{plans => <>
        {plans.length ? <ul>{plans.map(plan => <li key={plan.id}><strong>{plan.nome_plano}</strong> · {plan.situacao.replaceAll("_", " ")}
          <p>Solicitada em {new Date(plan.data_criacao).toLocaleDateString("pt-BR")} · {money.format(plan.preco_mensal_centavos / 100)}/mês</p>
          {plan.categorias?.length > 0 && <p>{plan.categorias.map(category => category.nome).join(", ")}</p>}</li>)}</ul> : <p>Você ainda não fez uma assinatura.</p>}
        <button className="dark-button" onClick={() => go("planos")}>Ver planos</button>
      </>}</Section>
      <Section title="Histórico de uso" result={activity}>{data => <>
        {data.ultimo ? <><p>Último vídeo assistido</p><button className="dark-button" onClick={() => openVideo(data.ultimo)}>{data.ultimo.titulo}</button>
          <h3>Mais assistidos</h3><ol>{data.videos.map(video => <li key={video.id}>
            <button onClick={() => openVideo(video)}>{video.titulo}</button> · {video.vezes}×
          </li>)}</ol></> : <p>Seu histórico começa quando você reproduz um vídeo.</p>}
        {data.sugestoes.length > 0 && <><h3>Sugestões pelas categorias que você assiste</h3>
          <ul>{data.sugestoes.map(video => <li key={video.id}><button onClick={() => openVideo(video)}>{video.titulo}</button></li>)}</ul></>}
        <h3>Consumo computacional</h3>
        <p>Consulta de abertura das reproduções · {Number(data.consumo.ms).toLocaleString("pt-BR")} ms</p>
        <p>Custo estimado · R$ {Number(data.consumo.custo).toLocaleString("pt-BR", { maximumFractionDigits: 9 })} (R$ 0,001/s)</p>
      </>}</Section>
      <Section title="Histórico de avaliações" result={ratings}>{items => <>
        {items.length ? <ul>{items.map(item => <li key={item.id}>{item.titulo} · {item.gostou === null ? "Avaliação removida" : item.gostou ? "Gostei" : "Não gostei"} · {new Date(item.instante).toLocaleString("pt-BR")}</li>)}</ul> : <p>Você ainda não avaliou vídeos.</p>}
      </>}</Section>
    </>}
  </main>;
}
