import { useEffect, useState } from "react";
import { Copy, Download, Mail, ReceiptText } from "lucide-react";
import { getMyInvoice, sendMyInvoiceByEmail } from "../services/wellflix.js";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const precise = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 4 });
const day = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" });

function lastMonths(count = 6) {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return {
      value: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }),
    };
  });
}

// Requisito 6 do slide: boleto com o consumo, QR code e envio por e-mail.
// Demonstrativo: o banco e a chave Pix não existem, nada é cobrado de verdade.
const ACADEMIC_NOTICE = "NÃO PAGUE: esta fatura é apenas uma demonstração do WellFlix, um trabalho acadêmico da disciplina de LabSoft. O boleto e o Pix não são reais e nenhum valor é cobrado.";
const EMAIL_DISABLED = "O envio de e-mail ainda não está configurado no WellFlix.";

export default function Invoice({ token, email }) {
  const months = lastMonths();
  const [month, setMonth] = useState(months[0].value);
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setInvoice(null);
    setError("");
    setNotice(null);
    getMyInvoice(token, month, controller.signal)
      .then((data) => !controller.signal.aborted && setInvoice(data))
      .catch((err) => !controller.signal.aborted && setError(err.message));
    return () => controller.abort();
  }, [token, month]);

  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ error: false, message: `${label} copiado.` });
    } catch {
      setNotice({ error: true, message: "Não foi possível copiar. Selecione o texto e copie manualmente." });
    }
  };

  const emailUnavailable = invoice?.envio_email_disponivel === false;

  const download = () => {
    const html = `<!doctype html><meta charset="utf-8"><title>Fatura WellFlix ${invoice.mes}</title>
<body style="font-family:Arial,sans-serif;max-width:720px;margin:24px auto;color:#13201a">
<p style="border:2px solid #b45309;background:#fef3c7;color:#78350f;padding:12px 14px;border-radius:10px"><strong>${ACADEMIC_NOTICE}</strong></p>
<h1>WellFlix · fatura de consumo ${invoice.mes}</h1>
<p><strong>${brl.format(invoice.valor_centavos / 100)}</strong> · vencimento ${invoice.boleto.vencimento}</p>
<h2>Boleto</h2><p style="font-family:monospace;font-size:16px">${invoice.boleto.linha_digitavel}</p>${invoice.boleto.barras_svg}
<h2>Pix</h2><div style="width:220px">${invoice.pix.qr_svg}</div>
<p style="font-family:monospace;font-size:12px;word-break:break-all">${invoice.pix.copia_e_cola}</p>
<p style="color:#78350f"><strong>${ACADEMIC_NOTICE}</strong></p></body>`;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: `fatura-wellflix-${invoice.mes}.html` });
    link.click();
    URL.revokeObjectURL(url);
  };

  const sendEmail = async () => {
    setSending(true);
    setNotice(null);
    try {
      const result = await sendMyInvoiceByEmail(token, month);
      setNotice({ error: false, message: `Fatura encaminhada para ${result.enviado_para}.` });
    } catch (err) {
      const message = err.code === "EMAIL_DISABLED" ? EMAIL_DISABLED
        : err.code === "EMAIL_FAILED" ? "Não foi possível enviar a fatura por e-mail agora. Tente novamente em instantes."
        : err.message;
      setNotice({ error: true, message });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="invoice">
      <div className="invoice-head">
        <label>Mês
          <select value={month} onChange={(event) => setMonth(event.target.value)} disabled={sending}>
            {months.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <span className="invoice-badge">Documento demonstrativo · não pague</span>
      </div>
      <p className="invoice-warning" role="note">
        <strong>Não pague esta fatura.</strong> O WellFlix é um trabalho acadêmico da disciplina de LabSoft:
        o boleto e o Pix são apenas demonstrações e nenhum valor é cobrado. O aviso também vai no e-mail.
      </p>
      {error && <p role="alert">{error}</p>}
      {!invoice && !error && <p role="status">Calculando seu consumo…</p>}
      {invoice && <>
        <div className="invoice-total">
          <ReceiptText size={22} aria-hidden="true" />
          <div>
            <span>Total do consumo</span>
            <strong>{brl.format(invoice.valor_centavos / 100)}</strong>
            <small>Vencimento em {day.format(new Date(`${invoice.boleto.vencimento}T12:00:00Z`))}</small>
          </div>
        </div>
        <ul className="invoice-items">
          {invoice.itens.map((item) => <li key={item.descricao}>
            <span>{item.descricao}<small>{item.detalhe}</small></span>
            <strong>{precise.format(item.microrreais / 1_000_000)}</strong>
          </li>)}
        </ul>
        {invoice.servicos_indisponiveis.length > 0 && <p role="alert">Parte do consumo não pôde ser consultada agora e não entrou no valor.</p>}

        <div className="invoice-methods">
          <section aria-labelledby="invoice-boleto">
            <h3 id="invoice-boleto">Boleto</h3>
            <div className="invoice-barcode" dangerouslySetInnerHTML={{ __html: invoice.boleto.barras_svg }} />
            <code>{invoice.boleto.linha_digitavel}</code>
            <button type="button" className="dark-button" onClick={() => copy(invoice.boleto.linha_digitavel.replace(/\D/g, ""), "Código do boleto")}>
              <Copy size={14} /> Copiar código
            </button>
          </section>
          <section aria-labelledby="invoice-pix">
            <h3 id="invoice-pix">Pix</h3>
            <div className="invoice-qr" role="img" aria-label="QR code Pix" dangerouslySetInnerHTML={{ __html: invoice.pix.qr_svg }} />
            <code className="pix-code">{invoice.pix.copia_e_cola}</code>
            <button type="button" className="dark-button" onClick={() => copy(invoice.pix.copia_e_cola, "Pix copia e cola")}>
              <Copy size={14} /> Copiar Pix
            </button>
          </section>
        </div>

        <div className="invoice-actions">
          <button type="button" className="green" onClick={sendEmail} disabled={sending || emailUnavailable}
            aria-describedby={emailUnavailable ? "invoice-email-unavailable" : undefined}>
            <Mail size={15} /> {sending ? "Enviando…" : `Enviar por e-mail${email ? ` para ${email}` : ""}`}
          </button>
          <button type="button" className="dark-button" onClick={download}><Download size={15} /> Baixar fatura</button>
        </div>
        {emailUnavailable && <p id="invoice-email-unavailable" role="status">{EMAIL_DISABLED}</p>}
        {notice && <p role={notice.error ? "alert" : "status"}>{notice.message}</p>}
      </>}
    </div>
  );
}
