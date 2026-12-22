import React, { useCallback, useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { getStoreEmail, getStoreEmails, resendStoreEmail } from "services/storeSiteService";
import { showError, showSuccess } from "utils/notificationHelper";

const day = (iso) => (iso ? `${iso.slice(0, 10).split("-").reverse().join("/")} ${iso.slice(11, 16)}` : "");
const KIND = { PEDIDO: "Recibimos tu pedido", GUIA: "Va en camino" };
const STATUS = {
  ENVIADO: ["Enviado", "#15803d"],
  FALLO: ["No se envió", "#b91c1c"],
  EN_COLA: ["En cola", "#b45309"],
  ENVIANDO: ["Enviando", "#b45309"],
};
const FILTERS = [["", "Todos"], ["ENVIADO", "Enviados"], ["FALLO", "Sin enviar"], ["EN_COLA", "En cola"]];

/**
 * Buzón de los correos que la página le manda al cliente (pedido recibido y guía): lista a la izquierda y el correo
 * a la derecha, con el mismo tamaño y forma que el chat de WhatsApp. Muestra si salió o falló y deja reenviarlo.
 */
function StoreEmails() {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState(null);
  const [mail, setMail] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (text) => {
    try {
      setRows(await getStoreEmails(text));
    } catch (e) {
      setRows([]);
      showError(e.message);
    }
  }, []);
  useEffect(() => { load(""); }, [load]);

  const open = async (row) => {
    setSelected(row.id);
    setMail(null);
    try {
      setMail(await getStoreEmail(row.id));
    } catch (e) {
      showError(e.message);
    }
  };

  const resend = async (row) => {
    if (!window.confirm(`¿Reenviar este correo a ${row.to}?`)) return;
    setBusy(true);
    try {
      setRows(await resendStoreEmail(row.id));
      showSuccess("Correo en cola. Sale en un minuto.");
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!rows) return <div className="wa-card"><Spinner size="sm" /> Cargando…</div>;
  const shown = rows.filter((r) => !filter || r.status === filter || (filter === "EN_COLA" && r.status === "ENVIANDO"));
  const current = rows.find((r) => r.id === selected);
  const [label, color] = current ? (STATUS[current.status] || [current.status, "#6b7280"]) : [];

  return (
    <div className="wa-chat" style={{ border: "1px solid var(--wa-line)", borderRadius: 8, overflow: "hidden" }}>
      <section className="wa-chat-list" aria-label="Correos enviados">
        <form className="wa-chat-tools" onSubmit={(e) => { e.preventDefault(); load(q); }}>
          <div style={{ display: "flex", gap: 8 }}>
            <Input aria-label="Buscar por pedido o correo" placeholder="Buscar por pedido o correo" value={q} maxLength={80}
              onChange={(e) => setQ(e.target.value)} />
            <button type="submit" className="wa-btn">Buscar</button>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {FILTERS.map(([key, text]) => (
              <button type="button" key={key} className={`wa-tab ${filter === key ? "is-on" : ""}`} onClick={() => setFilter(key)}>
                {text}{key === "FALLO" ? ` (${rows.filter((r) => r.status === "FALLO").length})` : ""}
              </button>
            ))}
          </div>
        </form>
        <div className="wa-chat-items">
          {shown.length === 0 && <div className="wa-empty">{rows.length === 0 ? "Todavía no se ha enviado ningún correo." : "Ningún correo con ese filtro."}</div>}
          {shown.map((r) => {
            const [text, tone] = STATUS[r.status] || [r.status, "#6b7280"];
            return (
              <button type="button" key={r.id} className={`wa-chat-item ${selected === r.id ? "is-on" : ""} ${r.status === "FALLO" ? "needs" : ""}`}
                onClick={() => open(r)}>
                <span className="info">
                  <span className="top"><span className="n">{r.to}</span><span className="time">{day(r.createdAt)}</span></span>
                  <span className="p">{KIND[r.kind] || r.kind}{r.storeOrderId ? ` · ${r.storeOrderId}` : ""}</span>
                  <span className="p" style={{ color: tone, fontWeight: 600 }}>{text}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <section className="wa-thread" aria-label="Correo">
        {!current && (
          <div className="wa-empty" style={{ margin: "auto" }}>
            Elige un correo de la lista para verlo. Aquí se ve si salió; no se puede saber si el cliente lo abrió.
          </div>
        )}
        {current && (
          <>
            <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--wa-line)", display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <strong>{current.subject}</strong>
                <div className="wa-hint">Para {current.to} · {day(current.createdAt)}</div>
                <div style={{ color, fontWeight: 600 }}>
                  {label}{current.sentAt ? ` el ${day(current.sentAt)}` : ""}
                </div>
                {current.error && <div className="wa-hint">{current.error}</div>}
              </div>
              <button type="button" className="wa-btn" onClick={() => load(q)}>Actualizar</button>
              <button type="button" className="wa-btn primary" disabled={busy} onClick={() => resend(current)}>Reenviar</button>
            </div>
            {!mail && <div className="wa-empty"><Spinner size="sm" /> Abriendo…</div>}
            {/* sandbox sin permisos: el correo se muestra sin poder ejecutar nada ni navegar. */}
            {mail && <iframe title="Correo enviado" sandbox="" srcDoc={mail.html} style={{ flex: 1, width: "100%", border: 0, background: "#fafaf9" }} />}
          </>
        )}
      </section>
    </div>
  );
}

export default StoreEmails;
