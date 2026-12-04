import React, { useMemo, useState } from "react";
import { fmtMoney, fmtNumber, fmtDateEs } from "utils/financeFormat";
import { displayStockValue, stockTone } from "./leatherModel";

const SORTS = {
  name: (a, b) => String(a.name || "").localeCompare(String(b.name || "")),
  stock: (a, b) => Number(b.stockFt2 || 0) - Number(a.stockFt2 || 0),
  value: (a, b) => Number(displayStockValue(b) || 0) - Number(displayStockValue(a) || 0),
  delivered: (a, b) => Number(b.deliveredFt2 || 0) - Number(a.deliveredFt2 || 0),
  pending: (a, b) => Number(b.pendingFt2 || 0) - Number(a.pendingFt2 || 0),
  coverage: (a, b) => (a.coverageDays ?? 1e9) - (b.coverageDays ?? 1e9),
};

const VIEWS = [
  { key: "all", label: "Todos" },
  { key: "stock", label: "Con existencia" },
  { key: "short", label: "No alcanza" },
  { key: "empty", label: "Sin existencia" },
  { key: "primary", label: "★ Principales" },
];

/**
 * Existencias por cuero: cuánto hay, cuánto vale, qué entró y salió en el periodo y si alcanza para lo que
 * piden las tareas. Un clic en la fila abre su kardex.
 */
export default function LeatherStockPanel({ rows, loading, onReceive, onKardex, onMovements, onTogglePrimary }) {
  const [search, setSearch] = useState("");
  const [color, setColor] = useState("");
  const [view, setView] = useState("all");
  const [sort, setSort] = useState("name");

  const colors = useMemo(() => {
    const map = new Map();
    (rows || []).forEach((r) => {
      const key = r.colorName || "Sin color";
      map.set(key, (map.get(key) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  const counts = useMemo(() => {
    const all = rows || [];
    return {
      all: all.length,
      stock: all.filter((r) => Number(r.stockFt2) > 0).length,
      short: all.filter((r) => Number(r.shortageFt2) > 0).length,
      empty: all.filter((r) => Number(r.stockFt2) <= 0).length,
      primary: all.filter((r) => r.primary).length,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows || [])
      .filter((r) => {
        if (color && (r.colorName || "Sin color") !== color) return false;
        if (view === "stock" && !(Number(r.stockFt2) > 0)) return false;
        if (view === "short" && !(Number(r.shortageFt2) > 0)) return false;
        if (view === "empty" && Number(r.stockFt2) > 0) return false;
        if (view === "primary" && !r.primary) return false;
        if (!q) return true;
        return `${r.name || ""} ${r.sku || ""} ${r.colorName || ""}`.toLowerCase().includes(q);
      })
      .sort(SORTS[sort] || SORTS.name);
  }, [rows, search, color, view, sort]);

  const totals = useMemo(
    () =>
      filtered.reduce(
        (acc, r) => ({
          stock: acc.stock + Number(r.stockFt2 || 0),
          value: acc.value + Number(displayStockValue(r) || 0),
          rec: acc.rec + Number(r.receivedFt2 || 0),
          del: acc.del + Number(r.deliveredFt2 || 0),
          delValue: acc.delValue + Number(r.deliveredValue || 0),
          pending: acc.pending + Number(r.pendingFt2 || 0),
          short: acc.short + Number(r.shortageFt2 || 0),
        }),
        { stock: 0, value: 0, rec: 0, del: 0, delValue: 0, pending: 0, short: 0 }
      ),
    [filtered]
  );

  const maxStock = useMemo(() => Math.max(1, ...filtered.map((r) => Number(r.stockFt2 || 0))), [filtered]);

  if (!loading && (rows || []).length === 0) {
    return (
      <div className="kfin-empty">
        <div className="kfin-empty-icon">
          <i className="nc-icon nc-box" />
        </div>
        <div className="kfin-empty-title">Aún no hay cueros en el inventario</div>
        <p className="kfin-empty-text">
          Registra una recepción o usa «Agregar cueros faltantes» para crear la existencia en cero de todos los materiales de
          tipo cuero.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="lc-chips" role="group" aria-label="Vista de existencias">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            className={`lc-chip ${view === v.key ? "is-active" : ""}`}
            onClick={() => setView(v.key)}
            aria-pressed={view === v.key}
          >
            {v.label}
            <span className="lc-chip-n">{counts[v.key]}</span>
          </button>
        ))}
      </div>

      <div className="lc-toolbar">
        <div className="lc-field lc-field--grow">
          <label htmlFor="lc-stock-search">Buscar cuero</label>
          <input
            id="lc-stock-search"
            className="lc-input"
            type="search"
            placeholder="Nombre, SKU o color…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="lc-field">
          <label htmlFor="lc-stock-color">Color</label>
          <select id="lc-stock-color" className="lc-input" value={color} onChange={(e) => setColor(e.target.value)}>
            <option value="">Todos los colores</option>
            {colors.map(([c, n]) => (
              <option key={c} value={c}>
                {c} ({n})
              </option>
            ))}
          </select>
        </div>
        <div className="lc-field">
          <label htmlFor="lc-stock-sort">Ordenar por</label>
          <select id="lc-stock-sort" className="lc-input" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="name">Nombre</option>
            <option value="stock">Más existencia</option>
            <option value="value">Más valor</option>
            <option value="delivered">Más entregado</option>
            <option value="pending">Más por entregar</option>
            <option value="coverage">Menos cobertura</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="kfin-empty">
          <div className="kfin-empty-title">Ningún cuero coincide con el filtro</div>
          <p className="kfin-empty-text">Cambia la búsqueda, el color o la vista.</p>
        </div>
      ) : (
        <div className={`lc-scroll ${loading ? "kfin-refetching" : ""}`}>
          <table className="kfin-table">
            <thead>
              <tr>
                <th>Cuero</th>
                <th>Color</th>
                <th className="is-num">Existencia</th>
                <th className="is-num">Valor</th>
                <th className="is-num">
                  Recibido
                  <span className="kfin-period">en el periodo</span>
                </th>
                <th className="is-num">
                  Entregado
                  <span className="kfin-period">en el periodo</span>
                </th>
                <th className="is-num">
                  Por entregar
                  <span className="kfin-period">tareas sin cuero</span>
                </th>
                <th className="is-num">
                  Cobertura
                  <span className="kfin-period">uso 90 días</span>
                </th>
                <th>Estado</th>
                <th className="is-num">Último costo</th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const st = stockTone(r);
                const short = Number(r.shortageFt2) > 0;
                return (
                  <tr
                    key={r.materialId}
                    className={`is-clickable ${short ? "is-short" : ""}`}
                    onClick={() => onKardex(r.materialId)}
                    title="Ver kardex de este cuero"
                  >
                    <td>
                      <button
                        type="button"
                        className={`lc-star ${r.primary ? "is-on" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePrimary(r.materialId);
                        }}
                        aria-label={r.primary ? "Quitar de principales" : "Marcar como principal"}
                        title={r.primary ? "Quitar de principales" : "Marcar como principal"}
                      >
                        {r.primary ? "★" : "☆"}
                      </button>
                      <span className="lc-name">{r.name}</span>
                      <span className="lc-sub" style={{ display: "inline", marginLeft: 6 }}>
                        {r.sku}
                      </span>
                    </td>
                    <td>{r.colorName || <span className="kfin-muted">—</span>}</td>
                    <td className="is-num">
                      <strong>{fmtNumber(r.stockFt2)}</strong> pie²
                      <span className="lc-bar" aria-hidden="true">
                        <span style={{ width: `${Math.max(0, Math.min(100, (Number(r.stockFt2) / maxStock) * 100))}%` }} />
                      </span>
                    </td>
                    <td className="is-num">{fmtMoney(displayStockValue(r))}</td>
                    <td className="is-num">
                      {Number(r.receivedFt2) > 0 ? <span className="lc-in">+{fmtNumber(r.receivedFt2)}</span> : <span className="kfin-muted">—</span>}
                    </td>
                    <td className="is-num">
                      {Number(r.deliveredFt2) > 0 ? (
                        <>
                          <span className="lc-out">−{fmtNumber(r.deliveredFt2)}</span>
                          <span className="lc-sub">{fmtMoney(r.deliveredValue)}</span>
                        </>
                      ) : (
                        <span className="kfin-muted">—</span>
                      )}
                    </td>
                    <td className="is-num">
                      {Number(r.pendingFt2) > 0 ? (
                        <>
                          {fmtNumber(r.pendingFt2)}
                          {short ? <span className="lc-sub" style={{ color: "#a83e16" }}>faltan {fmtNumber(r.shortageFt2)}</span> : null}
                        </>
                      ) : (
                        <span className="kfin-muted">—</span>
                      )}
                    </td>
                    <td className="is-num">
                      {r.coverageDays == null ? (
                        <span className="kfin-muted">—</span>
                      ) : (
                        <>
                          {r.coverageDays} días
                          <span className="lc-sub">{fmtNumber(r.avgDailyUse)} pie²/día</span>
                        </>
                      )}
                    </td>
                    <td>
                      <span className={`kfin-pill kfin-pill--${st.tone}`}>{st.label}</span>
                    </td>
                    <td className="is-num">
                      {r.lastUnitCost != null ? fmtMoney(r.lastUnitCost) : <span className="kfin-muted">—</span>}
                      {r.lastMovementDate ? <span className="lc-sub">últ. mov. {fmtDateEs(r.lastMovementDate)}</span> : null}
                    </td>
                    <td className="is-num">
                      <button
                        type="button"
                        className="lc-icon-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMovements(r.materialId);
                        }}
                      >
                        Movimientos
                      </button>
                      <button
                        type="button"
                        className="lc-icon-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReceive(r.materialId);
                        }}
                      >
                        Recibir
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>Total ({filtered.length} cueros)</td>
                <td className="is-num">{fmtNumber(totals.stock)} pie²</td>
                <td className="is-num">{fmtMoney(totals.value)}</td>
                <td className="is-num">{fmtNumber(totals.rec)}</td>
                <td className="is-num">
                  {fmtNumber(totals.del)}
                  <span className="lc-sub">{fmtMoney(totals.delValue)}</span>
                </td>
                <td className="is-num">{fmtNumber(totals.pending)}</td>
                <td colSpan={4} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
