import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import { getOnlineSaleHistory, getProductionOrderHistory } from "services/orderHistoryService";
import "./OrderHistory.css";

const AREA_LABELS = {
  VENTAS: "Ventas",
  PRODUCCION: "Producción",
  MATERIALES: "Materiales",
  BODEGA: "Bodega PT",
  OTRO: "Otro",
};

const FILTERS = [
  { key: "all", label: "Todo" },
  { key: "VENTAS", label: "Ventas" },
  { key: "PRODUCCION", label: "Producción" },
  { key: "BODEGA", label: "Bodega" },
  { key: "rejected", label: "Solo rechazos" },
];

const BANNER_CLASS = { STUCK: "stuck", IN_PROGRESS: "progress", DONE: "done", CANCELLED: "cancelled" };
const GAP_HOURS = 12;

/** El back manda la hora de Guatemala sin zona ("2026-12-28T08:15:29"): se lee tal cual, sin convertir. */
const parts = (value) => {
  if (Array.isArray(value)) {
    const [y, mo, d, h = 0, mi = 0] = value;
    const pad = (n) => String(n).padStart(2, "0");
    return { day: `${y}-${pad(mo)}-${pad(d)}`, time: `${pad(h)}:${pad(mi)}` };
  }
  const text = String(value || "");
  return { day: text.slice(0, 10), time: text.slice(11, 16) };
};

const toMillis = (value) => {
  const { day, time } = parts(value);
  const ms = Date.parse(`${day}T${time || "00:00"}:00Z`);
  return Number.isNaN(ms) ? null : ms;
};

const dayLabel = (day) => {
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat("es-GT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(date);
};

const matches = (event, filter) => {
  if (filter === "all") return true;
  if (filter === "rejected") return event.outcome === "REJECTED";
  if (filter === "PRODUCCION") return event.area === "PRODUCCION" || event.area === "MATERIALES";
  return event.area === filter;
};

/**
 * Historial de una orden o venta en línea: en qué paso va, qué la detiene y quién hizo qué.
 * `target` es `{ productionOrderId }` o `{ onlineSaleId }`; con null queda cerrado. Solo lectura.
 */
export default function OrderHistoryModal({ target, onClose }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const orderId = target ? target.productionOrderId : null;
  const saleId = target ? target.onlineSaleId : null;

  useEffect(() => {
    if (!orderId && !saleId) return undefined;
    let cancelled = false;
    setHistory(null);
    setError("");
    setFilter("all");
    const request = saleId ? getOnlineSaleHistory(saleId) : getProductionOrderHistory(orderId);
    request
      .then((data) => { if (!cancelled) setHistory(data); })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [orderId, saleId]);

  const rows = useMemo(() => {
    if (!history) return [];
    const out = [];
    const all = history.events || [];
    const showGaps = filter === "all" && history.status !== "DONE" && history.status !== "CANCELLED";
    let lastDay = null;
    let lastMs = null;
    all.forEach((event, index) => {
      const ms = toMillis(event.at);
      if (showGaps && lastMs != null && ms != null && ms - lastMs >= GAP_HOURS * 3600000) {
        out.push({ type: "gap", key: `gap-${index}`, hours: Math.round((ms - lastMs) / 3600000) });
      }
      if (ms != null) lastMs = ms;
      if (!matches(event, filter)) return;
      const { day } = parts(event.at);
      if (day && day !== lastDay) {
        out.push({ type: "day", key: `day-${day}`, day });
        lastDay = day;
      }
      out.push({ type: "event", key: `event-${index}`, event });
    });
    return out;
  }, [history, filter]);

  const title = history
    ? [history.orderCode, history.saleNumber ? `Venta #${history.saleNumber}` : null].filter(Boolean).join(" · ")
    : "";
  const visibleEvents = rows.filter((row) => row.type === "event").length;

  return (
    <Modal isOpen={!!target} toggle={onClose} size="lg" centered scrollable>
      <ModalHeader toggle={onClose}>
        Historial{title ? ` · ${title}` : ""}
      </ModalHeader>
      <ModalBody>
        {error && <Alert color="danger">{error}</Alert>}
        {!history && !error && <div className="text-center py-4"><Spinner /></div>}
        {history && (
          <>
            <p className="oh-sub">
              {[history.productSummary, history.customerName].filter(Boolean).join(" · ") || "Sin detalle"}
            </p>

            <div className={`oh-banner ${BANNER_CLASS[history.status] || "progress"}`}>
              <strong>{history.headline}</strong>
              {history.detail && <span>{history.detail}</span>}
            </div>

            <div className="oh-steps">
              {(history.steps || []).map((step) => (
                <div key={step.key} className={`oh-step ${String(step.state || "").toLowerCase()}`} title={step.label}>
                  {step.state === "DONE" ? "✓ " : ""}{step.label}
                </div>
              ))}
            </div>

            <div className="oh-filters">
              {FILTERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`oh-filter ${filter === item.key ? "active" : ""}`}
                  aria-pressed={filter === item.key}
                  onClick={() => setFilter(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {visibleEvents === 0 && (
              <p className="text-muted mt-3 mb-0">
                {filter === "all" ? "Todavía no hay movimientos registrados." : "No hay movimientos de este tipo."}
              </p>
            )}

            {rows.map((row) => {
              if (row.type === "day") {
                return <p key={row.key} className="oh-day">{dayLabel(row.day)}</p>;
              }
              if (row.type === "gap") {
                return (
                  <div key={row.key} className="oh-row">
                    <span />
                    <span />
                    <div><span className="oh-gap">{row.hours} h sin movimiento</span></div>
                  </div>
                );
              }
              const { event } = row;
              const rejected = event.outcome === "REJECTED";
              return (
                <div key={row.key} className="oh-row">
                  <span className="oh-time">{parts(event.at).time}</span>
                  <span className={`oh-dot ${rejected ? "rejected" : ""}`} />
                  <div className={`oh-body ${rejected ? "rejected" : ""}`}>
                    <span className="oh-who">{event.userName || "Sistema"}</span>
                    <span className={`oh-tag ${event.area || "OTRO"}`}>{AREA_LABELS[event.area] || AREA_LABELS.OTRO}</span>
                    {rejected && (
                      <span className="oh-tag count">Rechazado{event.count > 1 ? ` × ${event.count}` : ""}</span>
                    )}
                    {!rejected && event.count > 1 && <span className="oh-tag OTRO">× {event.count}</span>}
                    <div className="oh-what">{event.title}</div>
                    {event.detail && <div className="oh-extra">{event.detail}</div>}
                    {event.reason && <div className="oh-extra">Motivo: {event.reason}</div>}
                    {event.outcome === "UNKNOWN" && (
                      <div className="oh-extra">El resultado de este intento no quedó guardado.</div>
                    )}
                  </div>
                </div>
              );
            })}
          </>
        )}
      </ModalBody>
      <ModalFooter>
        <Button color="secondary" onClick={onClose}>Cerrar</Button>
      </ModalFooter>
    </Modal>
  );
}
