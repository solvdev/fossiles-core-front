import React, { useEffect, useRef, useState } from "react";
import { getLeatherControlKardex } from "services/leatherInventoryService";
import { fmtMoney, fmtNumber, fmtDateEs } from "utils/financeFormat";
import { AVG_COST_NULL_HINT, typeLabel, typeTone, exportKardexExcel, hasAvgCostField, isCinchoLeather, leatherPriceFor } from "./leatherModel";

/**
 * Kardex de un cuero: saldo inicial, cada recepción y entrega con su saldo.
 * El valor lo manda el back; si hay avgCost se anota el promedio ponderado.
 */
export default function LeatherKardexPanel({ from, to, leathers, materialId, onMaterialChange, reloadKey }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const reqId = useRef(0);

  useEffect(() => {
    if (!materialId) {
      setData(null);
      return;
    }
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    getLeatherControlKardex(materialId, { from, to })
      .then((res) => {
        if (id === reqId.current) setData(res);
      })
      .catch((e) => {
        if (id === reqId.current) setError(e.message);
      })
      .finally(() => {
        if (id === reqId.current) setLoading(false);
      });
  }, [materialId, from, to, reloadKey]);

  const rows = data?.rows || [];
  const selectedLeather = (leathers || []).find((l) => String(l.materialId) === String(materialId));
  const listPrice = leatherPriceFor(data?.price, data?.materialName);
  const avgFootnote = (() => {
    if (!hasAvgCostField(selectedLeather) && !hasAvgCostField(data)) {
      return `Valor a ${fmtMoney(listPrice)}/pie² (${isCinchoLeather(data?.materialName) ? "precio del cuero de cinchos" : "precio promedio del cuero"}).`;
    }
    const avg = selectedLeather?.avgCost ?? data?.avgCost;
    if (avg === null || avg === undefined || avg === "") {
      return `${AVG_COST_NULL_HINT} (${fmtMoney(listPrice)}/pie²).`;
    }
    return `Valor al costo promedio ponderado ${fmtMoney(avg, { decimals: 4 })}/pie².`;
  })();

  return (
    <div>
      <div className="lc-toolbar">
        <div className="lc-field lc-field--grow">
          <label htmlFor="lc-kx-leather">Cuero</label>
          <select
            id="lc-kx-leather"
            className="lc-input"
            value={materialId || ""}
            onChange={(e) => onMaterialChange(e.target.value)}
          >
            <option value="">Seleccione un cuero…</option>
            {(leathers || []).map((l) => (
              <option key={l.materialId} value={l.materialId}>
                {l.name} ({l.sku}) — {fmtNumber(l.stockFt2)} pie²
              </option>
            ))}
          </select>
        </div>
        <span className="lc-spacer" />
        <button type="button" className="kfin-btn" disabled={!data || loading} onClick={() => exportKardexExcel(data)}>
          <i className="nc-icon nc-cloud-download-93" /> Excel
        </button>
      </div>

      {error ? <div className="kfin-hint kfin-hint--error mb-2">{error}</div> : null}

      {!materialId ? (
        <div className="kfin-empty">
          <div className="kfin-empty-icon">
            <i className="nc-icon nc-chart-bar-32" />
          </div>
          <div className="kfin-empty-title">Elige un cuero</div>
          <p className="kfin-empty-text">
            También puedes abrir el kardex con un clic en cualquier fila de Existencias.
          </p>
        </div>
      ) : null}

      {materialId && data ? (
        <div className={loading ? "kfin-refetching" : ""}>
          <div className="lc-kardex-head">
            <Stat label="Saldo inicial" ft2={data.openingFt2} money={data.openingValue} note={fmtDateEs(data.from)} />
            <Stat label="Entradas" ft2={data.inFt2} money={null} tone="in" />
            <Stat label="Salidas" ft2={data.outFt2} money={null} tone="out" />
            <Stat label="Saldo final" ft2={data.closingFt2} money={data.closingValue} note={fmtDateEs(data.to)} />
            <Stat label="Existencia hoy" ft2={data.currentStockFt2} money={null} />
          </div>

          {rows.length === 0 ? (
            <div className="kfin-empty">
              <div className="kfin-empty-title">Sin movimientos en el periodo</div>
              <p className="kfin-empty-text">
                El saldo se mantuvo en {fmtNumber(data.openingFt2)} pie². Amplía las fechas para ver más historia.
              </p>
            </div>
          ) : (
            <div className="lc-scroll">
              <table className="kfin-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Referencia</th>
                    <th className="is-num">Entrada</th>
                    <th className="is-num">Salida</th>
                    <th className="is-num">Saldo</th>
                    <th className="is-num">Valor del saldo</th>
                    <th>Entregó → Recibió</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="is-opening">
                    <td>{fmtDateEs(data.from)}</td>
                    <td colSpan={2}>Saldo inicial</td>
                    <td />
                    <td />
                    <td className="is-num">
                      <b>{fmtNumber(data.openingFt2)}</b>
                    </td>
                    <td className="is-num">{fmtMoney(data.openingValue)}</td>
                    <td />
                  </tr>
                  {rows.map((r) => (
                    <tr key={r.id} className={r.cancelled ? "is-cancelled" : ""}>
                      <td>{fmtDateEs(r.movementDate)}</td>
                      <td className="lc-nostrike">
                        <span className={`kfin-pill kfin-pill--${typeTone(r.movementType)}`}>{typeLabel(r.movementType)}</span>
                      </td>
                      <td className="lc-wrap">
                        {r.reference}
                        {r.detail ? <span className="lc-sub">{r.detail}</span> : null}
                      </td>
                      <td className="is-num">
                        {r.inFt2 != null ? (
                          <>
                            <span className="lc-in">+{fmtNumber(r.inFt2)}</span>
                            <span className="lc-sub">{fmtMoney(r.inValue)}</span>
                          </>
                        ) : null}
                      </td>
                      <td className="is-num">
                        {r.outFt2 != null ? (
                          <>
                            <span className="lc-out">−{fmtNumber(r.outFt2)}</span>
                            <span className="lc-sub">{fmtMoney(r.outValue)}</span>
                          </>
                        ) : null}
                      </td>
                      <td className="is-num">
                        <b>{fmtNumber(r.balanceFt2)}</b>
                      </td>
                      <td className="is-num lc-money">{fmtMoney(r.balanceValue)}</td>
                      <td>
                        {r.deliveredBy || "—"}
                        <span className="lc-sub">→ {r.receivedBy || "—"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>Saldo final</td>
                    <td className="is-num lc-in">+{fmtNumber(data.inFt2)}</td>
                    <td className="is-num lc-out">−{fmtNumber(data.outFt2)}</td>
                    <td className="is-num">{fmtNumber(data.closingFt2)}</td>
                    <td className="is-num">{fmtMoney(data.closingValue)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <p className="kfin-foot kfin-muted">
            {avgFootnote} Los anulados se muestran tachados y no mueven el saldo: su reversa ya lo devolvió.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function Stat({ label, ft2, money, note, tone }) {
  return (
    <div className="lc-stat">
      <div className="lc-stat-label">{label}</div>
      <div className={`lc-stat-value ${tone === "in" ? "lc-in" : tone === "out" ? "lc-out" : ""}`}>
        {tone === "in" ? "+" : tone === "out" ? "−" : ""}
        {fmtNumber(ft2)} pie²
      </div>
      {money != null ? <div className="lc-stat-money">{fmtMoney(money)}</div> : null}
      {note ? <div className="lc-stat-money">{note}</div> : null}
    </div>
  );
}
