import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import {
  cancelWaMessage,
  formatWaDate,
  formatWaPhone,
  getWaMessages,
  processWaQueue,
  retryWaMessage,
  sendWaMessageNow,
  WA_PURPOSE_LABEL,
  WA_STATUS_TONE,
  WA_STATUS_LABEL,
  waErrorInfo,
} from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

/** Bitácora de todo lo que entra y sale, con la cola programada (remarketing a N días). */
function WaLogTab() {
  const [rows, setRows] = useState([]);
  const [filters, setFilters] = useState({ purpose: "", status: "", channel: "", phone: "", days: 30 });
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setRows((await getWaMessages(filters)) || []);
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filters.purpose, filters.status, filters.channel, filters.days]);

  const set = (key) => (e) => setFilters({ ...filters, [key]: e.target.value });

  const sendNow = async (id) => {
    try {
      const r = await sendWaMessageNow(id);
      if (r?.status === "ENVIADO") showSuccess("Mensaje enviado.");
      else showError(`No salió (${WA_STATUS_LABEL[r?.status] || r?.status}): ${r?.error || "sin detalle"}`);
      load();
    } catch (err) {
      showError(err.message);
    }
  };

  const act = async (fn, msg) => {
    try {
      await fn();
      if (msg) showSuccess(msg);
      load();
    } catch (err) {
      showError(err.message);
    }
  };

  return (
    <div>
      <div className="wa-card wa-card-head" style={{ alignItems: "flex-end" }}>
        <div className="wa-row">
          <div>
            <small className="wa-label d-block">Tipo</small>
            <Input type="select" value={filters.purpose} onChange={set("purpose")}>
              <option value="">Todos</option>
              {Object.entries(WA_PURPOSE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Input>
          </div>
          <div>
            <small className="wa-label d-block">Estado</small>
            <Input type="select" value={filters.status} onChange={set("status")}>
              <option value="">Todos</option>
              {Object.entries(WA_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Input>
          </div>
          <div>
            <small className="wa-label d-block">Canal</small>
            <Input type="select" value={filters.channel} onChange={set("channel")}>
              <option value="">Todos</option>
              <option value="KIOSCO">Kioscos</option>
              <option value="VENTA_LINEA">Venta en línea</option>
            </Input>
          </div>
          <div>
            <small className="wa-label d-block">Teléfono</small>
            <Input value={filters.phone} onChange={set("phone")} onKeyDown={(e) => e.key === "Enter" && load()} />
          </div>
          <div>
            <small className="wa-label d-block">Días</small>
            <Input type="select" value={filters.days} onChange={set("days")}>
              <option value={7}>7</option>
              <option value={30}>30</option>
              <option value={90}>90</option>
              <option value={365}>365</option>
            </Input>
          </div>
          <button type="button" className="wa-btn" onClick={load}>
            {loading ? <Spinner size="sm" /> : "Buscar"}
          </button>
        </div>
        <button type="button" className="wa-btn primary" onClick={() => act(processWaQueue, "Cola procesada.")}>
          Procesar cola ahora
        </button>
      </div>

      <div className="wa-card flush">
        <div className="wa-table-wrap">
          <table className="wa-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Contacto</th>
                <th>Tipo</th>
                <th>Mensaje</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={6} className="empty">Sin mensajes con ese filtro.</td></tr>}
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="text-nowrap">
                    {formatWaDate(m.sent_at || m.scheduled_at || m.created_at)}
                    {m.status === "EN_COLA" && <div className="sub">programado</div>}
                  </td>
                  <td>
                    {m.contact_name || "—"}
                    <div className="sub">{formatWaPhone(m.phone)}</div>
                  </td>
                  <td>
                    {m.direction === "IN" ? "← " : "→ "}
                    {WA_PURPOSE_LABEL[m.purpose] || m.purpose}
                    <div className="sub">{m.channel === "KIOSCO" ? "Kioscos" : "Venta en línea"}</div>
                  </td>
                  <td className="wa-body-cell">
                    {m.template_name && <div className="sub">Plantilla: {m.template_name}</div>}
                    {m.body}
                    {m.error && <ErrorNote error={m.error} />}
                  </td>
                  <td><span className={`wa-pill ${WA_STATUS_TONE[m.status] || ""}`}>{WA_STATUS_LABEL[m.status] || m.status}</span></td>
                  <td className="text-nowrap">
                    {["FALLIDO", "OMITIDO"].includes(m.status) && m.direction === "OUT" && !waErrorInfo(m.error).noRetry && (
                      <button type="button" className="wa-link mr-2" onClick={() => act(() => retryWaMessage(m.id), "Reencolado.")}>
                        Reintentar
                      </button>
                    )}
                    {m.status === "EN_COLA" && m.direction === "OUT" && (
                      <button type="button" className="wa-link mr-2" onClick={() => sendNow(m.id)}>
                        Enviar ahora
                      </button>
                    )}
                    {m.status === "EN_COLA" && (
                      <button type="button" className="wa-link danger" onClick={() => act(() => cancelWaMessage(m.id), "Cancelado.")}>
                        Cancelar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/** Motivo claro del error de Meta, con el texto original debajo. */
function ErrorNote({ error }) {
  const info = waErrorInfo(error);
  return (
    <div className="wa-error">
      {info.reason && <div className="wa-error-reason">{info.reason}</div>}
      <div className="sub">{info.text}</div>
    </div>
  );
}

export default WaLogTab;
