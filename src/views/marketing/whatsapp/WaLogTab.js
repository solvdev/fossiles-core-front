import React, { useEffect, useState } from "react";
import { Badge, Button, Input, Spinner } from "reactstrap";
import {
  cancelWaMessage,
  formatWaDate,
  formatWaPhone,
  getWaMessages,
  processWaQueue,
  retryWaMessage,
  WA_PURPOSE_LABEL,
  WA_STATUS_COLOR,
  WA_STATUS_LABEL,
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
      <div className="wa-card d-flex flex-wrap align-items-end justify-content-between" style={{ gap: 8 }}>
        <div className="d-flex flex-wrap align-items-end" style={{ gap: 8 }}>
          <div>
            <small className="text-muted d-block">Tipo</small>
            <Input bsSize="sm" type="select" value={filters.purpose} onChange={set("purpose")}>
              <option value="">Todos</option>
              {Object.entries(WA_PURPOSE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Input>
          </div>
          <div>
            <small className="text-muted d-block">Estado</small>
            <Input bsSize="sm" type="select" value={filters.status} onChange={set("status")}>
              <option value="">Todos</option>
              {Object.entries(WA_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Input>
          </div>
          <div>
            <small className="text-muted d-block">Canal</small>
            <Input bsSize="sm" type="select" value={filters.channel} onChange={set("channel")}>
              <option value="">Todos</option>
              <option value="KIOSCO">Kioscos</option>
              <option value="VENTA_LINEA">Venta en línea</option>
            </Input>
          </div>
          <div>
            <small className="text-muted d-block">Teléfono</small>
            <Input bsSize="sm" value={filters.phone} onChange={set("phone")} onKeyDown={(e) => e.key === "Enter" && load()} />
          </div>
          <div>
            <small className="text-muted d-block">Días</small>
            <Input bsSize="sm" type="select" value={filters.days} onChange={set("days")}>
              <option value={7}>7</option>
              <option value={30}>30</option>
              <option value={90}>90</option>
              <option value={365}>365</option>
            </Input>
          </div>
          <Button size="sm" color="secondary" outline className="m-0" onClick={load}>
            {loading ? <Spinner size="sm" /> : "Buscar"}
          </Button>
        </div>
        <Button size="sm" color="primary" className="m-0" onClick={() => act(processWaQueue, "Cola procesada.")}>
          Procesar cola ahora
        </Button>
      </div>

      <div className="wa-card">
        <div className="table-responsive">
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
              {rows.length === 0 && <tr><td colSpan={6} className="text-muted">Sin mensajes.</td></tr>}
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="text-nowrap">
                    {formatWaDate(m.sent_at || m.scheduled_at || m.created_at)}
                    {m.status === "EN_COLA" && <div className="small text-muted">programado</div>}
                  </td>
                  <td>
                    {m.contact_name || "—"}
                    <div className="small text-muted">{formatWaPhone(m.phone)}</div>
                  </td>
                  <td>
                    {m.direction === "IN" ? "← " : "→ "}
                    {WA_PURPOSE_LABEL[m.purpose] || m.purpose}
                    <div className="small text-muted">{m.channel === "KIOSCO" ? "Kioscos" : "Venta en línea"}</div>
                  </td>
                  <td className="wa-body-cell">
                    {m.template_name && <div className="small text-muted">Plantilla: {m.template_name}</div>}
                    {m.body}
                    {m.error && <div className="wa-error">{m.error}</div>}
                  </td>
                  <td><Badge color={WA_STATUS_COLOR[m.status] || "secondary"}>{WA_STATUS_LABEL[m.status] || m.status}</Badge></td>
                  <td className="text-nowrap">
                    {["FALLIDO", "OMITIDO"].includes(m.status) && m.direction === "OUT" && (
                      <Button size="sm" color="link" className="p-0 mr-2" onClick={() => act(() => retryWaMessage(m.id), "Reencolado.")}>
                        Reintentar
                      </Button>
                    )}
                    {m.status === "EN_COLA" && (
                      <Button size="sm" color="link" className="p-0 text-danger" onClick={() => act(() => cancelWaMessage(m.id), "Cancelado.")}>
                        Cancelar
                      </Button>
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

export default WaLogTab;
