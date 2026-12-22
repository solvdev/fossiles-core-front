import React, { useCallback, useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { getStoreEmail, getStoreEmails, resendStoreEmail } from "services/storeSiteService";
import { showError, showSuccess } from "utils/notificationHelper";
import { count } from "./storeHelpers";

const day = (iso) => (iso ? `${iso.slice(0, 10).split("-").reverse().join("/")} ${iso.slice(11, 16)}` : "");
const KIND = { PEDIDO: "Recibimos tu pedido", GUIA: "Va en camino" };
const STATUS = {
  ENVIADO: ["Enviado", "#15803d"],
  FALLO: ["No se envió", "#b91c1c"],
  EN_COLA: ["En cola", "#b45309"],
  ENVIANDO: ["Enviando", "#b45309"],
};

/** Registro de los correos que la página le manda al cliente (pedido recibido y guía), con su resultado y reenvío. */
function StoreEmails() {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(null);

  const load = useCallback(async (text) => {
    try {
      setRows(await getStoreEmails(text));
    } catch (e) {
      setRows([]);
      showError(e.message);
    }
  }, []);
  useEffect(() => { load(""); }, [load]);

  const resend = async (row) => {
    if (!window.confirm(`¿Reenviar este correo a ${row.to}?`)) return;
    setBusy(row.id);
    try {
      setRows(await resendStoreEmail(row.id));
      showSuccess("Correo en cola. Sale en un minuto.");
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const view = async (row) => {
    setBusy(row.id);
    try {
      setOpen(await getStoreEmail(row.id));
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(null);
    }
  };

  if (!rows) return <div className="wa-card"><Spinner size="sm" /> Cargando…</div>;
  const failed = rows.filter((r) => r.status === "FALLO").length;

  return (
    <div className="wa-card">
      <div className="st-tools mb-3">
        <strong>{count(rows.length, "correo", "correos")}{failed > 0 ? ` · ${failed} sin enviar` : ""}</strong>
        <span className="wa-hint">
          Correos que la página le mandó al cliente. Se encienden en Ajustes y descuentos. Aquí se ve si el correo salió;
          no se puede saber si el cliente lo abrió.
        </span>
      </div>
      <form className="st-tools mb-3" onSubmit={(e) => { e.preventDefault(); load(q); }}>
        <Input aria-label="Buscar por pedido o correo" placeholder="Buscar por pedido o correo" value={q} maxLength={80}
          style={{ maxWidth: 320 }} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="wa-btn">Buscar</button>
        <button type="button" className="wa-btn" onClick={() => load(q)}>Actualizar</button>
      </form>
      {rows.length === 0 && <div className="wa-empty">Todavía no se ha enviado ningún correo.</div>}
      {rows.length > 0 && (
        <div className="wa-table-wrap">
          <table className="wa-table">
            <thead>
              <tr><th>Fecha</th><th>Pedido</th><th>Para</th><th>Correo</th><th>Estado</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const [label, color] = STATUS[r.status] || [r.status, "#6b7280"];
                return (
                  <tr key={r.id}>
                    <td>{day(r.createdAt)}</td>
                    <td>{r.storeOrderId || <span className="sub">Sin pedido</span>}</td>
                    <td>{r.to}</td>
                    <td>{KIND[r.kind] || r.kind}</td>
                    <td>
                      <span style={{ color, fontWeight: 600 }}>{label}</span>
                      {r.sentAt && <div className="sub">{day(r.sentAt)}</div>}
                      {r.error && <div className="sub">{r.error}</div>}
                    </td>
                    <td>
                      <div className="st-actions">
                        <button type="button" className="wa-btn sm" disabled={busy === r.id} onClick={() => view(r)}>Ver</button>
                        <button type="button" className="wa-btn sm" disabled={busy === r.id} onClick={() => resend(r)}>Reenviar</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <div className="wa-card" style={{ marginTop: 16 }}>
          <div className="st-tools mb-3">
            <strong>{open.subject}</strong>
            <span className="wa-hint">Para {open.to}</span>
            <button type="button" className="wa-btn sm" onClick={() => setOpen(null)}>Cerrar</button>
          </div>
          {/* sandbox sin permisos: el correo se muestra sin poder ejecutar nada ni navegar. */}
          <iframe title="Correo enviado" sandbox="" srcDoc={open.html} style={{ width: "100%", height: 460, border: "1px solid #e7e5e4" }} />
        </div>
      )}
    </div>
  );
}

export default StoreEmails;
