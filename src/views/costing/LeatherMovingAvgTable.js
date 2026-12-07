import React, { useEffect, useMemo, useState } from "react";
import { Spinner } from "reactstrap";
import { getLeatherInventory } from "services/leatherInventoryService";
import { fmtDateEs, fmtMoney } from "utils/financeFormat";
import { formatDateTimeGt } from "utils/dateTimeHelper";
import { AVG_COST_NULL_HINT, leatherInventoryItems } from "views/materials/leather/leatherModel";

const fmtWhen = (value) => {
  if (!value) return "—";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return fmtDateEs(value);
  const text = formatDateTimeGt(value);
  return !text || text === "-" ? "—" : text;
};

/** Tabla de solo lectura: costo promedio ponderado móvil que calcula el back por material de cuero. */
export default function LeatherMovingAvgTable() {
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    getLeatherInventory()
      .then((data) => {
        if (alive) setPayload(data);
      })
      .catch((e) => {
        if (alive) setError(e.message || "No se pudo cargar el costo promedio del cuero.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(() => leatherInventoryItems(payload), [payload]);

  return (
    <section className="kfin-card" aria-label="Costo promedio ponderado del cuero">
      <header className="kfin-card-head">
        <div>
          <h5 className="kfin-card-title">Costo promedio ponderado (recepciones)</h5>
          <div className="kfin-card-sub">
            Lo calcula el inventario con cada recepción (costo puesto en bodega). Aquí solo se consulta; no se edita.
          </div>
        </div>
      </header>
      {loading ? (
        <div className="text-center py-3">
          <Spinner size="sm" /> Cargando promedio por cuero…
        </div>
      ) : null}
      {error ? <p className="kfin-muted mb-0">{error}</p> : null}
      {!loading && !error ? <LeatherMovingAvgRows rows={rows} /> : null}
    </section>
  );
}

export function LeatherMovingAvgRows({ rows }) {
  if (!rows.length) {
    return <p className="kfin-muted mb-0">Aún no hay cueros en inventario.</p>;
  }
  return (
    <div className="cst-table-wrap cst-table-wrap--inline">
      <table className="cst-table">
        <caption className="sr-only">Costo promedio ponderado por material de cuero</caption>
        <thead>
          <tr>
            <th>Cuero</th>
            <th className="is-num">Costo promedio</th>
            <th>Última recepción</th>
            <th>Promedio actualizado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const nullAvg = r.avgCost === null;
            return (
              <tr key={r.materialId ?? `${r.sku}-${i}`}>
                <th scope="row">
                  <span className="cst-code">{r.sku || "—"}</span>
                  <span className="cst-name d-block">{r.name || "—"}</span>
                </th>
                <td className="is-num">
                  {nullAvg || r.avgCost === undefined || r.avgCost === ""
                    ? "—"
                    : fmtMoney(r.avgCost, { decimals: 4 })}
                  {nullAvg ? <span className="cst-sub">{AVG_COST_NULL_HINT}</span> : null}
                </td>
                <td>{fmtWhen(r.lastReceiptDate)}</td>
                <td>{fmtWhen(r.avgCostUpdatedAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
