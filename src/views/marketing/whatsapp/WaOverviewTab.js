import React, { useEffect, useState } from "react";
import { Spinner } from "reactstrap";
import {
  cancelWaMessage,
  formatWaPhone,
  formatWaShort,
  getWaMessages,
  processWaQueue,
  retryWaMessage,
  WA_PURPOSE_LABEL,
  WA_STATUS_LABEL,
  WA_STATUS_TONE,
} from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const num = (v) => Number(v || 0).toLocaleString("es-GT");

/** Resumen: estado de la conexión, tarjetas principales y lo último de la bitácora. */
function WaOverviewTab({ data, onReload, onGo }) {
  const [recent, setRecent] = useState([]);
  const [busy, setBusy] = useState(false);

  const loadRecent = async () => {
    try {
      setRecent(((await getWaMessages({ days: 7 })) || []).slice(0, 10));
    } catch (err) {
      showError(err.message);
    }
  };

  useEffect(() => {
    if (data?.tablesReady) loadRecent();
  }, [data?.tablesReady]);

  const act = async (fn, msg) => {
    setBusy(true);
    try {
      await fn();
      if (msg) showSuccess(msg);
      await Promise.all([onReload(), loadRecent()]);
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <Spinner size="sm" />;

  if (!data.tablesReady) {
    return (
      <div className="wa-banner warn">
        Falta correr <code>scripts/produccion-whatsapp-chatbot/01-antes-del-back-tablas-y-permisos.sql</code> en la base de datos. Mientras tanto el
        módulo está apagado y el POS funciona igual que siempre.
      </div>
    );
  }

  const c = data.contacts || {};
  const w = data.warranties || {};
  const advisor = c.requiere_asesor || 0;

  return (
    <div>
      <div className="wa-status-row">
        <div className="wa-status">
          <span className={`wa-dot ${data.metaConfigured && data.kioskNumber ? "ok" : "warn"}`} />
          <div>
            <div className="k">Número kioscos</div>
            <div className="v">{data.kioskNumber || "Sin configurar"}{data.metaConfigured ? "" : " · falta token de Meta"}</div>
          </div>
        </div>
        <div className="wa-status">
          <span className={`wa-dot ${data.metaConfigured && data.onlineNumber ? "ok" : "warn"}`} />
          <div>
            <div className="k">PBX venta en línea</div>
            <div className="v">{data.onlineNumber || "Sin configurar"}</div>
          </div>
        </div>
        <div className="wa-status">
          <span className={`wa-dot ${data.aiEnabled ? "ok" : ""}`} />
          <div>
            <div className="k">Asistente IA</div>
            <div className="v">
              {data.aiEnabled ? `${data.aiProvider === "ANTHROPIC" ? "Claude" : data.aiProvider === "OPENAI" ? "OpenAI" : "Compatible"} · ${data.aiModel || "modelo por defecto"}` : "Apagado"}
            </div>
          </div>
        </div>
      </div>

      <div className="wa-kpis">
        <div className="wa-kpi">
          <div className="k">Facturas enviadas · 30 días</div>
          <div className="v">{num(data.invoicesSent)}</div>
        </div>
        <button type="button" className="wa-kpi" onClick={() => onGo("kiosk")}>
          <div className="k">Garantías activas</div>
          <div className="v">{num(w.activas)}</div>
          <div className="s">{num(w.pendientes)} esperando factura</div>
        </button>
        <div className="wa-kpi">
          <div className="k">Ofertas «combina con» · 30 días</div>
          <div className="v">{num(data.crossSellSent)}</div>
          <div className="s">{num(data.crossSellReplied)} respondieron</div>
        </div>
        <button type="button" className="wa-kpi" onClick={() => onGo("conversations")}>
          <div className="k">Conversaciones abiertas</div>
          <div className="v">{num(data.openConversations)}</div>
          <div className={`s ${advisor > 0 ? "warn" : ""}`}>{advisor > 0 ? `${advisor} esperan asesor` : "ninguna espera asesor"}</div>
        </button>
        <button type="button" className="wa-kpi" onClick={() => onGo("log")}>
          <div className="k">En cola</div>
          <div className="v">{num(data.queued)}</div>
        </button>
        <button type="button" className="wa-kpi" onClick={() => onGo("log")}>
          <div className="k">Fallidos · 7 días</div>
          <div className={`v ${data.failedWeek > 0 ? "bad" : ""}`}>{num(data.failedWeek)}</div>
        </button>
      </div>

      <div className="wa-card flush">
        <div className="wa-card-head">
          <h2 className="wa-card-title">Bitácora de mensajes</h2>
          <div className="wa-row">
            <button type="button" className="wa-btn sm" disabled={busy} onClick={() => act(processWaQueue, "Cola procesada.")}>
              Procesar cola ahora
            </button>
            <button type="button" className="wa-btn sm" onClick={() => onGo("log")}>Ver todo</button>
          </div>
        </div>
        <div className="wa-table-wrap">
          <table className="wa-table">
            <thead>
              <tr>
                <th>Hora</th>
                <th>Número</th>
                <th>Contacto</th>
                <th>Propósito</th>
                <th>Estado</th>
                <th>Detalle</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {recent.length === 0 && (
                <tr><td colSpan={7} className="empty">Sin mensajes en los últimos 7 días.</td></tr>
              )}
              {recent.map((m) => (
                <tr key={m.id}>
                  <td className="sub">{formatWaShort(m.sent_at || m.scheduled_at || m.created_at)}</td>
                  <td>{m.channel === "KIOSCO" ? "Kioscos" : "PBX"}</td>
                  <td>{m.contact_name || formatWaPhone(m.phone)}</td>
                  <td>{WA_PURPOSE_LABEL[m.purpose] || m.purpose}</td>
                  <td><span className={`wa-pill ${WA_STATUS_TONE[m.status] || ""}`}>{WA_STATUS_LABEL[m.status] || m.status}</span></td>
                  <td className="wa-body-cell sub">{m.error || m.body || (m.template_name ? `Plantilla ${m.template_name}` : "")}</td>
                  <td>
                    {["FALLIDO", "OMITIDO"].includes(m.status) && m.direction === "OUT" && (
                      <button type="button" className="wa-link" onClick={() => act(() => retryWaMessage(m.id), "Reencolado.")}>Reintentar</button>
                    )}
                    {m.status === "EN_COLA" && (
                      <button type="button" className="wa-link danger" onClick={() => act(() => cancelWaMessage(m.id), "Cancelado.")}>Cancelar</button>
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

export default WaOverviewTab;
