import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, CardBody, Spinner } from "reactstrap";
import OrderHistoryModal from "components/orderHistory/OrderHistoryModal";
import { getOrdersNeedingAttention } from "services/orderHistoryService";
import "components/orderHistory/OrderHistory.css";

const STATUS_LABEL = { STUCK: "Detenida", IN_PROGRESS: "En curso" };

const sinceLabel = (value) => {
  const text = Array.isArray(value)
    ? `${value[0]}-${String(value[1]).padStart(2, "0")}-${String(value[2]).padStart(2, "0")}T${String(value[3] || 0).padStart(2, "0")}:${String(value[4] || 0).padStart(2, "0")}`
    : String(value || "");
  if (text.length < 16) return "";
  return `${text.slice(8, 10)}/${text.slice(5, 7)} ${text.slice(11, 16)}`;
};

/**
 * Pestaña del dashboard: ventas en línea sin enviar y órdenes donde el sistema rechazó algo,
 * con lo que falta y quién sigue. Cada fila abre su historial.
 */
export default function OrderAttentionPanel() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [onlyStuck, setOnlyStuck] = useState(true);
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState(null);

  const load = useCallback(() => {
    setRows(null);
    setError("");
    getOrdersNeedingAttention(7)
      .then((data) => setRows(data || []))
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => { load(); }, [load]);

  const stuckCount = useMemo(() => (rows || []).filter((row) => row.status === "STUCK").length, [rows]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (rows || []).filter((row) => {
      if (onlyStuck && row.status !== "STUCK") return false;
      if (!term) return true;
      return [row.orderCode, row.saleNumber, row.customerName, row.productSummary]
        .filter(Boolean).some((value) => String(value).toLowerCase().includes(term));
    });
  }, [rows, onlyStuck, search]);

  return (
    <Card style={{ borderRadius: 12 }}>
      <CardBody>
        <div className="d-flex flex-wrap align-items-center mb-3" style={{ gap: 8 }}>
          <div className="mr-auto">
            <h5 className="mb-0">Órdenes detenidas</h5>
            <small className="text-muted">
              Ventas en línea sin enviar y órdenes donde el sistema rechazó algo en los últimos 7 días.
            </small>
          </div>
          <input
            className="form-control form-control-sm"
            style={{ maxWidth: 220 }}
            placeholder="Buscar orden, venta o cliente"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            type="button"
            className={`oh-filter ${onlyStuck ? "active" : ""}`}
            aria-pressed={onlyStuck}
            onClick={() => setOnlyStuck(true)}
          >
            Detenidas{rows ? ` (${stuckCount})` : ""}
          </button>
          <button
            type="button"
            className={`oh-filter ${!onlyStuck ? "active" : ""}`}
            aria-pressed={!onlyStuck}
            onClick={() => setOnlyStuck(false)}
          >
            Todas sin enviar{rows ? ` (${rows.length})` : ""}
          </button>
          <Button size="sm" color="secondary" outline onClick={load} disabled={!rows && !error}>Actualizar</Button>
        </div>

        {error && <Alert color="danger">{error}</Alert>}
        {!rows && !error && <div className="text-center py-4"><Spinner /></div>}
        {rows && visible.length === 0 && (
          <p className="text-muted mb-0">
            {onlyStuck ? "No hay órdenes detenidas." : "No hay órdenes que coincidan."}
          </p>
        )}

        {visible.map((row) => (
          <div key={`${row.productionOrderId || "s"}-${row.onlineSaleId || "o"}`} className="oh-att-row">
            <div>
              <div className="oh-att-code">
                {[row.orderCode, row.saleNumber ? `Venta #${row.saleNumber}` : null].filter(Boolean).join(" · ")}
              </div>
              <div className="oh-extra">{[row.productSummary, row.customerName].filter(Boolean).join(" · ")}</div>
            </div>
            <div>
              <span className={`oh-att-pill ${row.status}`}>{STATUS_LABEL[row.status] || row.status}</span>
              {row.rejectedCount > 0 && (
                <span className="oh-att-pill rejected">
                  {row.rejectedCount} {row.rejectedCount === 1 ? "rechazo" : "rechazos"}
                </span>
              )}
              <strong style={{ fontSize: 14 }}>{row.headline}</strong>
              {row.detail && <div className="oh-extra">{row.detail}</div>}
              {!row.detail && row.since && <div className="oh-extra">Desde el {sinceLabel(row.since)}</div>}
            </div>
            <div>
              <Button
                size="sm"
                color="info"
                outline
                onClick={() => setTarget(row.onlineSaleId
                  ? { onlineSaleId: row.onlineSaleId }
                  : { productionOrderId: row.productionOrderId })}
              >
                Ver historial
              </Button>
            </div>
          </div>
        ))}
      </CardBody>
      <OrderHistoryModal target={target} onClose={() => setTarget(null)} />
    </Card>
  );
}
