import React, { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "reactstrap";
import { getLeatherControlMovements } from "services/leatherInventoryService";
import { fmtMoney, fmtNumber, fmtDateEs } from "utils/financeFormat";
import { showError } from "utils/notificationHelper";
import { MOVEMENT_TYPES, typeLabel, typeTone, movementReference, exportMovementsExcel } from "./leatherModel";

const PAGE_SIZE = 50;
const EXPORT_SIZE = 10000;

/**
 * Movimientos de cuero filtrados en el servidor (fecha, cuero, color, tipo y texto: colaborador, OP, vale,
 * tarea, proveedor o producto), con totales del filtro y valor al precio promedio.
 */
export default function LeatherMovementsPanel({
  from,
  to,
  leathers,
  materialId,
  onMaterialChange,
  reloadKey,
  onPrint,
  onEdit,
  onCancel,
}) {
  const [type, setType] = useState("VIGENTES");
  const [colorId, setColorId] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const reqId = useRef(0);

  // El texto se busca al dejar de escribir.
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(0);
  }, [from, to, materialId, colorId, type, q]);

  const params = useCallback(
    (extra = {}) => ({ from, to, materialId, colorId, type, q, ...extra }),
    [from, to, materialId, colorId, type, q]
  );

  useEffect(() => {
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    getLeatherControlMovements(params({ page, size: PAGE_SIZE }))
      .then((res) => {
        if (id === reqId.current) setData(res);
      })
      .catch((e) => {
        if (id === reqId.current) setError(e.message);
      })
      .finally(() => {
        if (id === reqId.current) setLoading(false);
      });
  }, [params, page, reloadKey]);

  const colors = React.useMemo(() => {
    const map = new Map();
    (leathers || []).forEach((l) => {
      if (l.colorId) map.set(String(l.colorId), l.colorName);
    });
    return [...map.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  }, [leathers]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const all = await getLeatherControlMovements(params({ page: 0, size: EXPORT_SIZE }));
      const leather = (leathers || []).find((l) => String(l.materialId) === String(materialId));
      const filterText = [
        leather ? leather.name : null,
        colorId ? colors.find(([id]) => id === String(colorId))?.[1] : null,
        MOVEMENT_TYPES.find((t) => t.key === type)?.label,
        q ? `"${q}"` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      exportMovementsExcel({ items: all.items || [], from, to, price: all.price, filterText });
    } catch (e) {
      showError(e.message || "No se pudo exportar");
    } finally {
      setExporting(false);
    }
  };

  const items = data?.items || [];
  const summary = data?.summary;
  const total = data?.total || 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = materialId || colorId || q || type !== "VIGENTES";

  return (
    <div>
      <div className="lc-chips" role="group" aria-label="Tipo de movimiento">
        {MOVEMENT_TYPES.map((t) => (
          <button
            key={t.key || "all"}
            type="button"
            className={`lc-chip ${type === t.key ? "is-active" : ""}`}
            onClick={() => setType(t.key)}
            aria-pressed={type === t.key}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="lc-toolbar">
        <div className="lc-field lc-field--grow">
          <label htmlFor="lc-mov-search">Colaborador, orden, vale o producto</label>
          <input
            id="lc-mov-search"
            className="lc-input"
            type="search"
            placeholder="Ej. María, OPK-120, REQ-15, cartera…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="lc-field">
          <label htmlFor="lc-mov-leather">Cuero</label>
          <select
            id="lc-mov-leather"
            className="lc-input"
            value={materialId || ""}
            onChange={(e) => onMaterialChange(e.target.value)}
          >
            <option value="">Todos los cueros</option>
            {(leathers || []).map((l) => (
              <option key={l.materialId} value={l.materialId}>
                {l.name} ({l.sku})
              </option>
            ))}
          </select>
        </div>
        <div className="lc-field">
          <label htmlFor="lc-mov-color">Color</label>
          <select id="lc-mov-color" className="lc-input" value={colorId} onChange={(e) => setColorId(e.target.value)}>
            <option value="">Todos</option>
            {colors.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
        {hasFilters ? (
          <button
            type="button"
            className="kfin-btn"
            onClick={() => {
              setType("VIGENTES");
              setColorId("");
              setSearch("");
              onMaterialChange("");
            }}
          >
            Limpiar filtros
          </button>
        ) : null}
        <span className="lc-spacer" />
        <button type="button" className="kfin-btn" onClick={handleExport} disabled={exporting || total === 0}>
          {exporting ? <Spinner size="sm" /> : <i className="nc-icon nc-cloud-download-93" />} Excel
        </button>
      </div>

      {summary ? (
        <div className="kfin-context kfin-context--row">
          <span>
            <b>{fmtNumber(summary.count, 0)}</b> movimientos ·{" "}
            <span className="lc-in">+{fmtNumber(summary.receivedFt2)} pie²</span> recibidos ({fmtMoney(summary.receivedValue)}) ·{" "}
            <span className="lc-out">−{fmtNumber(summary.deliveredFt2)} pie²</span> entregados ({fmtMoney(summary.deliveredValue)})
            {summary.cancelled ? <> · {summary.cancelled} anulados</> : null}
          </span>
        </div>
      ) : null}

      {error ? <div className="kfin-hint kfin-hint--error mb-2">{error}</div> : null}

      {!loading && items.length === 0 ? (
        <div className="kfin-empty">
          <div className="kfin-empty-title">Sin movimientos</div>
          <p className="kfin-empty-text">
            No hay recepciones ni entregas de cuero con estos filtros en el periodo. Amplía las fechas o quita filtros.
          </p>
        </div>
      ) : (
        <div className={`lc-scroll ${loading ? "kfin-refetching" : ""}`}>
          <table className="kfin-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Cuero</th>
                <th className="is-num">Pie²</th>
                <th className="is-num">
                  Valor
                  <span className="kfin-period">a precio promedio</span>
                </th>
                <th>Referencia</th>
                <th>Producto</th>
                <th>Entregó → Recibió</th>
                <th className="is-num">Saldo</th>
                <th>Notas</th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {items.map((m) => {
                const cancelled = m.movementType === "ANULADO";
                const sign = m.movementType === "ENTRADA" ? "+" : m.movementType === "SALIDA" ? "−" : "";
                return (
                  <tr key={m.id} className={cancelled ? "is-cancelled" : ""}>
                    <td>{fmtDateEs(m.movementDate)}</td>
                    <td className="lc-nostrike">
                      <span className={`kfin-pill kfin-pill--${typeTone(m.movementType)}`}>{typeLabel(m.movementType)}</span>
                    </td>
                    <td>
                      <span className="lc-name">{m.materialName}</span>
                      <span className="lc-sub">{[m.materialSku, m.colorName].filter(Boolean).join(" · ")}</span>
                    </td>
                    <td className="is-num">
                      <span className={m.movementType === "ENTRADA" ? "lc-in" : m.movementType === "SALIDA" ? "lc-out" : ""}>
                        {sign}
                        {fmtNumber(m.quantity)}
                      </span>
                    </td>
                    <td className="is-num">
                      {cancelled ? "—" : fmtMoney(m.value)}
                      {m.movementType === "ENTRADA" && m.unitCost != null ? (
                        <span className="lc-sub">compra {fmtMoney(m.unitCost)}/pie²</span>
                      ) : null}
                    </td>
                    <td>{movementReference(m)}</td>
                    <td className="lc-wrap">
                      {m.productName ? (
                        <>
                          {m.productCode ? <b>{m.productCode}</b> : null} {m.productName}
                        </>
                      ) : (
                        <span className="kfin-muted">—</span>
                      )}
                    </td>
                    <td>
                      {m.deliveredBy || "—"}
                      <span className="lc-sub">→ {m.receivedBy || "—"}</span>
                    </td>
                    <td className="is-num">{fmtNumber(m.balanceAfter)}</td>
                    <td className="lc-wrap">
                      <small>{m.observations || ""}</small>
                    </td>
                    <td className="is-num lc-nostrike">
                      {!cancelled ? (
                        <>
                          <button type="button" className="lc-icon-btn" onClick={() => onPrint(m)} title="Imprimir comprobante">
                            Imprimir
                          </button>
                          <button type="button" className="lc-icon-btn" onClick={() => onEdit(m)} title="Editar datos">
                            Editar
                          </button>
                          <button
                            type="button"
                            className="lc-icon-btn lc-icon-btn--bad"
                            onClick={() => onCancel(m)}
                            title="Anular movimiento"
                          >
                            Anular
                          </button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {total > PAGE_SIZE ? (
        <div className="lc-pager">
          <span>
            {fmtNumber(page * PAGE_SIZE + 1, 0)}–{fmtNumber(Math.min(total, (page + 1) * PAGE_SIZE), 0)} de{" "}
            {fmtNumber(total, 0)}
          </span>
          <span className="lc-pager-btns">
            <button type="button" className="kfin-btn" disabled={page === 0 || loading} onClick={() => setPage(0)}>
              «
            </button>
            <button type="button" className="kfin-btn" disabled={page === 0 || loading} onClick={() => setPage((p) => p - 1)}>
              Anterior
            </button>
            <span>
              Página {page + 1} de {pages}
            </span>
            <button
              type="button"
              className="kfin-btn"
              disabled={page + 1 >= pages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Siguiente
            </button>
          </span>
        </div>
      ) : null}
    </div>
  );
}
