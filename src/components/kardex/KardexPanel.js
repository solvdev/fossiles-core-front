import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, CardBody, CardHeader, CardTitle, Spinner } from "reactstrap";
import KardexTable from "./KardexTable";
import { exportKardexExcel } from "utils/kardexExport";
import {
  DIRECTIONS,
  DIRECTION_ORDER,
  fmtDay,
  fmtMoney,
  fmtNum,
  movementLabel,
  normalizeKardexRows,
  summaryFromServer,
} from "utils/kardexModel";
import { showError } from "utils/notificationHelper";
import "views/reports/reportsDesign.css";
import "./kardexDesign.css";

const PAGE_SIZE = 100;
/** Lo más que pide el Excel de una vez (lo mismo que acepta el servidor). */
const EXPORT_MAX = 50000;

const EMPTY_FILTERS = { direction: "ALL", type: "ALL", from: "", to: "", search: "", sortDir: "desc", page: 0, breaksOnly: false };

/**
 * Cuerpo común del kardex de materiales y de producto: totales valorizados, filtros, tabla y Excel.
 * Todo se pide al servidor ya filtrado, paginado y con su costo: `fetchPage(params, signal)` devuelve la página
 * del kardex valorizado. `queryKey` identifica la consulta (ítem, ubicación…): al cambiar, los filtros vuelven a
 * cero; vacío significa «todavía no se pidió nada» y muestra `start`.
 */
function KardexPanel({
  title,
  subtitle,
  fetchPage,
  queryKey = "",
  start = null,
  toolbar = null,
  banner = null,
  showItem = true,
  itemKind = "product",
  showName = true,
  showLocation = false,
  showValue = true,
  itemLabel = "Ítem",
  onOpenTransfer,
  embedded = false,
  compact = false,
  fileName = "kardex",
}) {
  // Los filtros van atados a la consulta: si cambia el ítem, se usan los de cero sin pedir dos veces.
  const [state, setState] = useState({ key: queryKey, ...EMPTY_FILTERS });
  const filters = state.key === queryKey ? state : { key: queryKey, ...EMPTY_FILTERS };
  const [searchDraft, setSearchDraft] = useState({ key: queryKey, text: "" });
  const draft = searchDraft.key === queryKey ? searchDraft.text : "";
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [exporting, setExporting] = useState(false);

  const update = (patch) => setState({ ...filters, page: 0, ...patch });

  // La búsqueda espera a que se deje de escribir.
  useEffect(() => {
    const text = draft.trim();
    if (text === filters.search) return undefined;
    const t = setTimeout(() => setState((prev) => ({ ...(prev.key === queryKey ? prev : { key: queryKey, ...EMPTY_FILTERS }), search: text, page: 0 })), 350);
    return () => clearTimeout(t);
  }, [draft, filters.search, queryKey]);

  const { direction, type, from, to, search, sortDir, page, breaksOnly } = filters;

  useEffect(() => {
    if (!queryKey || !fetchPage) {
      setResult(null);
      setError("");
      return undefined;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    fetchPage(
      {
        direction: direction === "ALL" ? "" : direction,
        movementType: type === "ALL" ? "" : type,
        from,
        to,
        q: search,
        sort: sortDir,
        page,
        size: PAGE_SIZE,
        breaksOnly,
      },
      ctrl.signal
    )
      .then((data) => {
        if (!ctrl.signal.aborted) setResult({ key: queryKey, data });
      })
      .catch((err) => {
        if (ctrl.signal.aborted || err?.name === "AbortError") return;
        setError(err?.message || "No se pudo cargar el kardex.");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [queryKey, fetchPage, direction, type, from, to, search, sortDir, page, breaksOnly, reload]);

  const data = result && result.key === queryKey ? result.data : null;
  const rows = useMemo(() => normalizeKardexRows(data?.content || []), [data]);
  const summary = useMemo(() => summaryFromServer(data, itemKind), [data, itemKind]);
  const counts = data?.directionCounts || { IN: 0, OUT: 0, ADJUST: 0 };
  const baseTotal = (counts.IN || 0) + (counts.OUT || 0) + (counts.ADJUST || 0);
  const types = useMemo(
    () =>
      (data?.types || [])
        .filter((t) => direction === "ALL" || t.direction === direction)
        .map((t) => ({ key: t.type, label: movementLabel(t.type), direction: t.direction, count: t.count }))
        .sort((a, b) => a.label.localeCompare(b.label, "es")),
    [data, direction]
  );
  const costsVisible = showValue && summary.costsVisible;
  const hasFilters = direction !== "ALL" || type !== "ALL" || from || to || search || breaksOnly;
  const totalPages = data?.totalPages || 0;

  const clearFilters = () => {
    setState({ key: queryKey, ...EMPTY_FILTERS, sortDir });
    setSearchDraft({ key: queryKey, text: "" });
  };

  const filtersLabel = () => {
    const parts = [title];
    if (direction !== "ALL") parts.push(`Solo ${DIRECTIONS[direction].plural.toLowerCase()}`);
    if (type !== "ALL") parts.push(`Tipo: ${movementLabel(type)}`);
    if (from || to) parts.push(`Fechas: ${from ? fmtDay(from) : "…"} a ${to ? fmtDay(to) : "…"}`);
    if (search) parts.push(`Búsqueda: «${search}»`);
    if (breaksOnly) parts.push("Solo los que no cuadran");
    return parts.join("  ·  ");
  };

  const exportExcel = async () => {
    if (!summary.count) {
      showError("No hay movimientos para exportar.");
      return;
    }
    if (summary.count > EXPORT_MAX) {
      showError(`Son ${fmtNum(summary.count)} movimientos; filtra por fechas para exportar hasta ${fmtNum(EXPORT_MAX)}.`);
      return;
    }
    setExporting(true);
    try {
      const all = await fetchPage({
        direction: direction === "ALL" ? "" : direction,
        movementType: type === "ALL" ? "" : type,
        from,
        to,
        q: search,
        sort: "asc",
        page: 0,
        size: EXPORT_MAX,
        breaksOnly,
      });
      exportKardexExcel({
        fileName,
        title,
        rows: normalizeKardexRows(all?.content || []),
        summary: summaryFromServer(all, itemKind),
        costNote: all?.costNote || "",
        filtersLabel: filtersLabel(),
        showItem,
        itemLabel,
        showColor: itemKind === "product",
        showLocation,
        showValue: costsVisible,
      });
    } catch (err) {
      showError(err.message || "No se pudo generar el Excel.");
    } finally {
      setExporting(false);
    }
  };

  const dirTile = (key) => {
    const dir = DIRECTIONS[key];
    const qty = key === "IN" ? summary.totalIn : summary.totalOut;
    const value = key === "IN" ? summary.valueIn : summary.valueOut;
    const active = direction === key;
    const n = counts[key] || 0;
    return (
      <button
        key={key}
        type="button"
        className={`rpt-tile${active ? " is-active" : ""}${n ? "" : " is-empty"}`}
        style={{ borderLeftColor: dir.color }}
        aria-pressed={active}
        onClick={() => update({ direction: active ? "ALL" : key, type: "ALL" })}
      >
        <span className="rpt-tile-label" style={{ color: dir.color }}>
          {dir.plural}
        </span>
        <span className="rpt-tile-value">
          {summary.qtyMeaningful ? `${key === "IN" ? "+" : "−"}${fmtNum(qty)}` : fmtNum(n)}
        </span>
        {costsVisible && <span className="kdx-tile-money">{fmtMoney(value)}</span>}
        <span className="rpt-tile-hint">
          {fmtNum(n)} {n === 1 ? "movimiento" : "movimientos"}
          {summary.qtyMeaningful ? "" : " (unidades distintas)"}
        </span>
      </button>
    );
  };

  const saldoTile = () => {
    const several = summary.series > 1;
    const label = costsVisible ? "Saldo valorizado" : "Saldo final";
    let main;
    let money = null;
    if (summary.qtyMeaningful) {
      main = summary.closing === null ? "—" : fmtNum(summary.closing);
      if (costsVisible) money = summary.closingValue === null ? "—" : fmtMoney(summary.closingValue);
    } else {
      main = costsVisible && summary.closingValue !== null ? fmtMoney(summary.closingValue) : "—";
    }
    const hints = [];
    if (summary.qtyMeaningful && summary.opening !== null) {
      hints.push(
        `Inicial ${fmtNum(summary.opening)}${costsVisible && summary.openingValue !== null ? ` · ${fmtMoney(summary.openingValue)}` : ""}`
      );
    }
    if (several) hints.push(`${fmtNum(summary.series)} ${itemKind === "material" ? "materiales" : "combinaciones"}`);
    if (costsVisible && summary.closingWithoutCost) hints.push(`${fmtNum(summary.closingWithoutCost)} sin costo`);
    return (
      <div className="rpt-tile is-static" style={{ borderLeftColor: "#1f2937" }}>
        <span className="rpt-tile-label" style={{ color: "#1f2937" }}>
          {label}
        </span>
        <span className="rpt-tile-value">{main}</span>
        {money && <span className="kdx-tile-money">{money}</span>}
        <span className="rpt-tile-hint">{hints.join(" · ") || "Lo que quedó al final"}</span>
      </div>
    );
  };

  const body = (
    <>
      {toolbar}
      {banner}

      {error && (
        <Alert color="danger" className="d-flex justify-content-between align-items-center">
          <span>{error}</span>
          <Button size="sm" color="danger" outline onClick={() => setReload((n) => n + 1)}>
            Reintentar
          </Button>
        </Alert>
      )}

      {!error && !queryKey && start}

      {!error && queryKey && (
        <>
          {!data ? (
            <div className="rpt-empty">
              <Spinner /> <div className="mt-2">Cargando movimientos…</div>
            </div>
          ) : !baseTotal ? (
            <div className="rpt-empty">No hay movimientos registrados para esta consulta.</div>
          ) : (
            <>
              <div className="rpt-tiles rpt-tiles--4">
                {dirTile("IN")}
                {dirTile("OUT")}
                {saldoTile()}
                <div className="rpt-tile is-static" style={{ borderLeftColor: "#6b7280" }}>
                  <span className="rpt-tile-label" style={{ color: "#4b5563" }}>
                    Movimientos
                  </span>
                  <span className="rpt-tile-value">{fmtNum(summary.count)}</span>
                  {costsVisible && summary.withoutCost > 0 && (
                    <span className="kdx-tile-money" style={{ color: "#92400e", fontSize: "0.85rem" }}>
                      {fmtNum(summary.withoutCost)} sin costo
                    </span>
                  )}
                  <span className="rpt-tile-hint">
                    {summary.count ? `Del ${fmtDay(summary.from)} al ${fmtDay(summary.to)}` : "Sin resultados"}
                  </span>
                </div>
              </div>
              {showValue && data?.costNote && <p className="kdx-cost-note">{data.costNote}</p>}

              {summary.balanceBreaks > 0 && !breaksOnly && (
                <Alert color="warning" className="d-flex justify-content-between align-items-center flex-wrap" style={{ gap: 8 }}>
                  <span>
                    <strong>
                      {fmtNum(summary.balanceBreaks)} {summary.balanceBreaks === 1 ? "movimiento no cuadra" : "movimientos no cuadran"}
                    </strong>
                    : su saldo anterior no es el que dejó el movimiento previo (o antes + cantidad no da el saldo después).
                    Están marcados con ⚠ en la columna Saldo.
                  </span>
                  <Button size="sm" color="warning" outline onClick={() => update({ breaksOnly: true })}>
                    Ver solo esos
                  </Button>
                </Alert>
              )}
              {breaksOnly && (
                <div className="kdx-banner">
                  <span>
                    Mostrando solo los movimientos cuyo saldo <strong>no cuadra</strong>.
                  </span>
                  <Button color="link" className="rpt-clear" onClick={() => update({ breaksOnly: false })}>
                    Ver todos
                  </Button>
                </div>
              )}

              <div className="kdx-filters">
                <div className="kdx-field">
                  <label htmlFor="kdx-kind">Tipo de movimiento</label>
                  <select id="kdx-kind" value={type} onChange={(e) => update({ type: e.target.value })}>
                    <option value="ALL">Todos ({fmtNum(baseTotal)})</option>
                    {DIRECTION_ORDER.map((d) => {
                      const group = types.filter((t) => t.direction === d);
                      if (!group.length) return null;
                      return (
                        <optgroup key={d} label={DIRECTIONS[d].plural}>
                          {group.map((t) => (
                            <option key={t.key} value={t.key}>
                              {t.label} ({fmtNum(t.count)})
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                </div>
                <div className="kdx-field">
                  <label htmlFor="kdx-from">Desde</label>
                  <input id="kdx-from" type="date" value={from} onChange={(e) => update({ from: e.target.value })} />
                </div>
                <div className="kdx-field">
                  <label htmlFor="kdx-to">Hasta</label>
                  <input id="kdx-to" type="date" value={to} onChange={(e) => update({ to: e.target.value })} />
                </div>
                <div className="kdx-field kdx-grow">
                  <label htmlFor="kdx-search">Buscar</label>
                  <input
                    id="kdx-search"
                    type="search"
                    placeholder="Referencia, descripción, código…"
                    value={draft}
                    onChange={(e) => setSearchDraft({ key: queryKey, text: e.target.value })}
                  />
                </div>
                {hasFilters ? (
                  <Button color="link" className="rpt-clear mb-2" onClick={clearFilters}>
                    Quitar filtros
                  </Button>
                ) : null}
                <Button
                  color="success"
                  size="sm"
                  className="mb-1 ml-auto"
                  onClick={exportExcel}
                  disabled={!summary.count || exporting}
                >
                  {exporting ? <Spinner size="sm" className="mr-1" /> : <i className="nc-icon nc-cloud-download-93 mr-1" />}
                  Excel
                </Button>
              </div>

              {!rows.length ? (
                <div className="rpt-empty">
                  {loading ? (
                    <Spinner />
                  ) : (
                    <>
                      Ningún movimiento con estos filtros.
                      <div>
                        <Button color="link" onClick={clearFilters}>
                          Quitar filtros
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <KardexTable
                    rows={rows}
                    sortDir={sortDir}
                    onToggleSort={() => update({ sortDir: sortDir === "desc" ? "asc" : "desc" })}
                    showItem={showItem}
                    itemKind={itemKind}
                    showName={showName}
                    showLocation={showLocation}
                    showValue={costsVisible}
                    onOpenTransfer={onOpenTransfer}
                    dim={loading}
                  />
                  <div className="kdx-pager">
                    <span className="rpt-hint mb-0" aria-live="polite">
                      Página {fmtNum(page + 1)} de {fmtNum(Math.max(totalPages, 1))} · {fmtNum(summary.count)} movimientos
                      {hasFilters ? ` (${fmtNum(baseTotal)} en total)` : ""}
                    </span>
                    {totalPages > 1 && (
                      <div>
                        <Button
                          size="sm"
                          color="secondary"
                          outline
                          className="mr-2"
                          disabled={loading || page === 0}
                          onClick={() => setState({ ...filters, page: Math.max(page - 1, 0) })}
                        >
                          Anterior
                        </Button>
                        <Button
                          size="sm"
                          color="secondary"
                          outline
                          disabled={loading || page + 1 >= totalPages}
                          onClick={() => setState({ ...filters, page: page + 1 })}
                        >
                          Siguiente
                        </Button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
    </>
  );

  if (embedded) {
    return (
      <div className="kdx-page kdx-embedded">
        {!compact && (
          <div className="mb-2">
            <CardTitle tag="h5">{title}</CardTitle>
            {subtitle && <p className="rpt-subtitle">{subtitle}</p>}
          </div>
        )}
        {body}
      </div>
    );
  }

  return (
    <div className="content kdx-page">
      <Card className="kdx-card">
        <CardHeader>
          <CardTitle tag="h4">{title}</CardTitle>
          {subtitle && <p className="rpt-subtitle">{subtitle}</p>}
        </CardHeader>
        <CardBody>{body}</CardBody>
      </Card>
    </div>
  );
}

export default KardexPanel;
