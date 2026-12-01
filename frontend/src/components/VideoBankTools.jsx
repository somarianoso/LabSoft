import { useRef, useState } from "react";
import { Database, Download, Upload } from "lucide-react";
import { apiRequest, serviceUrl } from "../services/api.js";

// Leitor de CSV simples (aspas, vírgulas e quebras de linha dentro de aspas).
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  const source = text.replace(/^﻿/, "");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field);
  if (row.some((value) => value !== "")) rows.push(row);
  const [header = [], ...data] = rows;
  return data.map((values) => Object.fromEntries(header.map((key, index) => [key.trim(), values[index] ?? ""])));
}

// Requisito 7 do slide: importação e exportação do banco de vídeos pelo gestor.
export default function VideoBankTools({ token, onImported }) {
  const fileInput = useRef(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

  const exportAs = async (format) => {
    setError("");
    try {
      let blob;
      if (format === "csv") {
        const response = await fetch(serviceUrl("catalog", "/api/gestao/videos/exportar?formato=csv"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error("Não foi possível exportar agora.");
        blob = await response.blob();
      } else {
        const data = await apiRequest("catalog", "/api/gestao/videos/exportar?formato=json", { token });
        blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      }
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement("a"), { href: url, download: `wellflix-videos.${format}` }).click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  const importFile = async (file) => {
    if (!file) return;
    setBusy(true);
    setError("");
    setReport(null);
    try {
      const text = await file.text();
      const videos = file.name.toLowerCase().endsWith(".json") ? JSON.parse(text) : parseCsv(text);
      if (!Array.isArray(videos) || videos.length === 0) throw new Error("O arquivo não tem vídeos.");
      const result = await apiRequest("catalog", "/api/gestao/videos/importar", { method: "POST", body: { videos }, token });
      setReport(result);
      onImported?.();
    } catch (err) {
      setError(err instanceof SyntaxError ? "O JSON está inválido." : err.message);
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <section className="video-bank" aria-labelledby="video-bank-title">
      <div className="video-bank-head">
        <span className="video-bank-icon" aria-hidden="true"><Database size={18} /></span>
        <div>
          <h2 id="video-bank-title">Banco de vídeos</h2>
          <p>Exporte todos os vídeos (qualquer situação) ou importe uma planilha. A importação só acrescenta ou
            atualiza: com <code>id</code>, atualiza título, descrição, duração e soma categorias; sem <code>id</code>,
            cria o vídeo para revisão. Nada é apagado.</p>
        </div>
      </div>
      <div className="video-bank-actions">
        <button type="button" className="dark-button" onClick={() => exportAs("csv")}><Download size={14} /> Exportar CSV</button>
        <button type="button" className="dark-button" onClick={() => exportAs("json")}><Download size={14} /> Exportar JSON</button>
        <button type="button" className="green" disabled={busy} onClick={() => fileInput.current?.click()}>
          <Upload size={14} /> {busy ? "Importando…" : "Importar CSV ou JSON"}
        </button>
        <input ref={fileInput} type="file" accept=".csv,.json,text/csv,application/json" hidden
          aria-label="Arquivo para importar" onChange={(event) => importFile(event.target.files?.[0])} />
      </div>
      {error && <p role="alert">{error}</p>}
      {report && <div role="status" className="video-bank-report">
        <strong>{report.criados} criados · {report.atualizados} atualizados · {report.erros.length} com erro</strong>
        {report.erros.length > 0 && <ul>{report.erros.slice(0, 20).map((item) => (
          <li key={item.linha}>Linha {item.linha}: {item.motivo}</li>
        ))}</ul>}
      </div>}
    </section>
  );
}
