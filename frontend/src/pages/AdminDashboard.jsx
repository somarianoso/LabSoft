import { useEffect, useState } from "react";
import { apiRequest } from "../services/api.js";

const serviceNames = { identidade: "Identidade", conta: "Conta", profissionais: "Profissionais", catalogo: "Catálogo" };
const operations = {
  "POST /api/auth/sessao": "Entrar no WellFlix",
  "GET /api/videos/{video_id}": "Abrir vídeo",
  "PUT /api/videos/{video_id}/reproducoes/{sessao_id}": "Assistir vídeo (progresso salvo)",
  "GET /api/videos/{video_id}/avaliacao/me": "Consultar minha avaliação",
  "DELETE /api/videos/{video_id}/avaliacao": "Remover avaliação",
  "PUT /api/videos/{video_id}/comentarios/{comment_id}": "Editar comentário",
  "DELETE /api/videos/{video_id}/comentarios/{comment_id}": "Excluir comentário",
  "GET /api/atletas/me": "Abrir meu perfil",
  "PUT /api/atletas/me/perfil": "Alterar meu perfil",
  "GET /api/atletas/me/historico": "Consultar histórico de vídeos",
  "GET /api/trilhas": "Abrir minhas trilhas",
  "GET /api/assinaturas": "Consultar assinaturas",
  "GET /api/assinaturas/atual": "Consultar assinatura atual",
  "GET /api/preferencias/me": "Consultar recomendações",
  "POST /api/trilhas": "Criar trilha",
  "POST /api/trilhas/{trail_id}/videos": "Adicionar vídeo à trilha",
  "POST /api/videos/{video_id}/comentarios": "Comentar vídeo",
  "PUT /api/videos/{video_id}/avaliacao": "Avaliar vídeo",
  "POST /api/videos/upload": "Enviar vídeo para revisão",
  "POST /api/assinaturas": "Criar assinatura",
  "POST /api/profissionais/{professional_id}/seguir": "Seguir profissional",
};
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const preciseBrl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 5 });
const seconds = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const clock = (totalSeconds) => {
  const value = Math.round(totalSeconds || 0);
  const hours = Math.floor(value / 3600);
  const rest = `${String(Math.floor((value % 3600) / 60)).padStart(hours ? 2 : 1, "0")}:${String(value % 60).padStart(2, "0")}`;
  return hours ? `${hours}:${rest}` : rest;
};
const timestamp = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium", timeZone: "America/Sao_Paulo" });

export default function AdminDashboard({ token }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState("");
  const [days, setDays] = useState("30");
  const [listError, setListError] = useState("");
  const [report, setReport] = useState(null);
  const [reportError, setReportError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setListError("");
    apiRequest("auth", `/api/admin/clientes?${new URLSearchParams({ busca: query })}`, { token, signal: controller.signal })
      .then((rows) => { if (!controller.signal.aborted) setClients(rows); })
      .catch((error) => { if (!controller.signal.aborted) setListError(error.message); });
    return () => controller.abort();
  }, [query, token]);

  useEffect(() => {
    if (!clientId) return;
    const controller = new AbortController();
    apiRequest("auth", `/api/admin/clientes/${clientId}/consumo?dias=${days}`, { token, signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setReport(data); })
      .catch((error) => { if (!controller.signal.aborted) setReportError(error.message); });
    return () => controller.abort();
  }, [clientId, days, token]);

  const total = report?.resumo.reduce((sum, row) => ({
    requests: sum.requests + row.requisicoes,
    milliseconds: sum.milliseconds + row.duracao_ms,
    cost: sum.cost + row.custo_microrreais,
  }), { requests: 0, milliseconds: 0, cost: 0 });

  const videoCost = report?.videos?.totais.custo_microrreais ?? 0;

  function clearReport() {
    setReport(null);
    setReportError("");
  }

  return <main className="wrap page admin-dashboard">
    <h1>Consumo dos clientes</h1>
    <form className="admin-filters" onSubmit={(event) => {
      event.preventDefault();
      setClientId("");
      clearReport();
      const nextQuery = search.trim();
      if (nextQuery !== query) {
        setClients([]);
        setQuery(nextQuery);
      }
    }}>
      <label>Buscar cliente<input value={search} onChange={(event) => setSearch(event.target.value)}
        maxLength={120} placeholder="Nome ou e-mail" /></label>
      <button className="green" type="submit">Buscar</button>
    </form>
    {listError && <p role="alert">{listError}</p>}
    <div className="admin-filters">
      <label>Cliente
        <select value={clientId} onChange={(event) => { clearReport(); setClientId(event.target.value); }}>
          <option value="">Selecione um cliente</option>
          {clients.map((client) => <option key={client.id} value={client.id}>{client.nome_completo} · {client.email}</option>)}
        </select>
      </label>
      <label>Período
        <select value={days} onChange={(event) => { if (clientId) clearReport(); setDays(event.target.value); }}>
          <option value="7">Últimos 7 dias</option>
          <option value="30">Últimos 30 dias</option>
          <option value="90">Últimos 90 dias</option>
        </select>
      </label>
    </div>
    {reportError && <p role="alert">{reportError}</p>}
    {clientId && !report && !reportError && <p role="status">Carregando histórico…</p>}
    {report && <>
      {report.servicos_indisponiveis.length > 0 && <p role="alert">Dados parciais. Serviços indisponíveis: {
        report.servicos_indisponiveis.map((service) => serviceNames[service]).join(", ")
      }.</p>}
      <h2>{report.servicos_indisponiveis.length ? "Consumo disponível" : "Consumo no período"}</h2>
      <dl className="admin-metrics">
        <div><dt>Custo total estimado</dt><dd>{preciseBrl.format((total.cost + videoCost) / 1_000_000)}</dd></div>
        <div><dt>Vídeos assistidos</dt><dd>{report.videos
          ? `${report.videos.totais.completos} ${report.videos.totais.completos === 1 ? "completo" : "completos"} · ${report.videos.totais.parciais} ${report.videos.totais.parciais === 1 ? "parcial" : "parciais"}`
          : "indisponível"}</dd></div>
        <div><dt>Tempo assistido</dt><dd>{report.videos ? clock(report.videos.totais.assistido_segundos) : "—"}</dd></div>
        <div><dt>Operações registradas</dt><dd>{total.requests.toLocaleString("pt-BR")}</dd></div>
        <div><dt>Tempo de processamento</dt><dd>{seconds.format(total.milliseconds / 1000)} s</dd></div>
      </dl>
      <p>O custo soma duas tarifas demonstrativas: o <strong>consumo do vídeo</strong>, {brl.format(report.tarifa_video_reais_por_minuto)} por minuto assistido (parcial ou completo), e o <strong>uso do serviço computacional</strong>, {brl.format(report.tarifa_reais_por_segundo)} por segundo de processamento, medido do recebimento da requisição até a resposta começar.</p>
      <h2>Consumo de vídeos</h2>
      {!report.videos && <p role="alert">Não foi possível consultar as reproduções no Catálogo agora.</p>}
      {report.videos && (report.videos.sessoes.length ? <div className="admin-table"><table>
        <thead><tr><th>Data e hora</th><th>Vídeo</th><th>Assistido</th><th>Situação</th><th>Custo</th></tr></thead>
        <tbody>{report.videos.sessoes.map((row) => <tr key={row.sessao_id}>
          <td>{timestamp.format(new Date(row.iniciada_em))}</td>
          <td>{row.titulo}</td>
          <td>{clock(row.assistido_segundos)} de {clock(row.duracao_segundos)}</td>
          <td>{row.concluido ? "Completo" : "Parcial"}</td>
          <td>{preciseBrl.format(row.custo_microrreais / 1_000_000)}</td>
        </tr>)}</tbody>
        <tfoot><tr><td colSpan={2}>Total no período ({report.videos.totais.sessoes} reproduções)</td>
          <td>{clock(report.videos.totais.assistido_segundos)}</td><td />
          <td>{preciseBrl.format(videoCost / 1_000_000)}</td></tr></tfoot>
      </table></div> : <p>Nenhum vídeo assistido por este cliente no período.</p>)}
      <h2>Uso do serviço computacional</h2>
      <div className="admin-table"><table>
        <thead><tr><th>Serviço</th><th>Operações</th><th>Tempo</th><th>Custo estimado</th></tr></thead>
        <tbody>{report.resumo.map((row) => <tr key={row.servico}>
          <td>{serviceNames[row.servico]}</td><td>{row.requisicoes}</td>
          <td>{seconds.format(row.duracao_ms / 1000)} s</td><td>{preciseBrl.format(row.custo_microrreais / 1_000_000)}</td>
        </tr>)}</tbody>
      </table></div>
      <h2>Histórico de atividades</h2>
      {report.historico.length ? <>
        <p>Até 100 operações autenticadas mais recentes no período, no horário de Brasília.</p>
        <div className="admin-table"><table>
          <thead><tr><th>Data e hora</th><th>Serviço</th><th>Atividade</th><th>Tempo</th></tr></thead>
          <tbody>{report.historico.map((row) => {
            const operation = `${row.metodo} ${row.operacao}`;
            return <tr key={`${row.servico}-${row.id}`}>
              <td>{timestamp.format(new Date(row.ocorrido_em))}</td><td>{serviceNames[row.servico]}</td>
              <td>{operations[operation] || operation}</td><td>{row.duracao_ms} ms</td>
            </tr>;
          })}</tbody>
        </table></div>
      </> : <p>Nenhuma atividade registrada para este cliente no período.</p>}
    </>}
  </main>;
}
