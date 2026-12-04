import React, { useMemo, useState } from "react";
import { Button, Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import { getCostOfSalesByProduct } from "services/productCostingService";
import { fmtAmount, fmtNumber, fmtPct } from "utils/financeFormat";
import useAsyncData from "./useAsyncData";
import { EmptyState, ErrorState, KButton, KSeg, SortTh } from "./common";

const TOP = 20;

const num = (v) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

const SORT_GETTERS = {
  name: (p) => `${p.code || ""} ${p.name || ""}`.toLowerCase(),
  units: (p) => num(p.units),
  sales: (p) => num(p.sales),
  realCost: (p) => num(p.realCost),
  unitCost: (p) => num(p.unitCost),
  costPct: (p) => num(p.costPct),
};

const sortRows = (rows, sort) => {
  const get = SORT_GETTERS[sort.key] || SORT_GETTERS.realCost;
  const dir = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return x < y ? -dir : x > y ? dir : 0;
  });
};

const matches = (p, term) => {
  if (!term) return true;
  const t = term.trim().toLowerCase();
  return `${p.code || ""} ${p.name || ""}`.toLowerCase().includes(t);
};

function ProductName({ p }) {
  return (
    <>
      <div className="kfin-name">{p.code || `#${p.productId}`}</div>
      {p.name ? <div className="kfin-period">{p.name}</div> : null}
    </>
  );
}

/**
 * Desglose del costo de lo vendido por producto (solo ventas del POS). Se abre desde la tarjeta
 * «Costo de lo vendido» del Resumen de Finanzas kioscos con el mismo periodo y kioscos del filtro.
 */
export default function CostOfSalesProductsModal({ isOpen, toggle, from, to, siteIds, totalCost, context }) {
  const [sort, setSort] = useState({ key: "realCost", dir: "desc" });
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [showWithout, setShowWithout] = useState(false);
  const ids = siteIds || [];

  const { data, loading, error, reload } = useAsyncData(
    () => getCostOfSalesByProduct({ from, to, siteIds: ids }),
    [from, to, ids.join(",")],
    { enabled: isOpen && !!from && !!to }
  );

  const onSort = (key) =>
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" ? "asc" : "desc" }));

  const filtered = useMemo(
    () => sortRows((data?.products || []).filter((p) => matches(p, search)), sort),
    [data, search, sort]
  );
  const shown = showAll || search ? filtered : filtered.slice(0, TOP);
  const withoutCost = useMemo(() => (data?.withoutCost || []).filter((p) => matches(p, search)), [data, search]);

  const realCost = num(data?.realCost);
  const kpiCost = num(totalCost);
  const estimated = kpiCost !== null && realCost !== null && kpiCost - realCost > 0.005 ? kpiCost - realCost : null;
  const top5Share = useMemo(() => {
    const rows = sortRows(data?.products || [], { key: "realCost", dir: "desc" }).slice(0, 5);
    return rows.reduce((acc, p) => acc + (num(p.sharePct) || 0), 0);
  }, [data]);

  return (
    <Modal isOpen={isOpen} toggle={toggle} size="xl" scrollable className="kfin">
      <ModalHeader toggle={toggle}>Costo de lo vendido por producto</ModalHeader>
      <ModalBody>
        {context ? (
          <div className="kfin-context" role="note">
            {context}
          </div>
        ) : null}

        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data && loading ? (
          <div className="text-center py-5" role="status">
            <Spinner size="sm" /> <span className="ml-2">Calculando costo por producto…</span>
          </div>
        ) : !data ? null : !data.hasVersions ? (
          <EmptyState title="Sin costos guardados">{data.note}</EmptyState>
        ) : (
          <div className={loading ? "kfin-refetching" : ""} aria-busy={loading}>
            <div className="kfin-cogs-summary">
              {kpiCost !== null ? (
                <div className="kfin-cogs-stat">
                  <span className="kfin-cogs-stat-label">Costo de lo vendido</span>
                  <strong>{fmtAmount(kpiCost)}</strong>
                </div>
              ) : null}
              <div className="kfin-cogs-stat">
                <span className="kfin-cogs-stat-label">Por producto (POS)</span>
                <strong>{fmtAmount(realCost)}</strong>
                <span className="kfin-muted">{fmtNumber(data.units, 0)} unidades</span>
              </div>
              {estimated !== null ? (
                <div className="kfin-cogs-stat" title="Días sin POS (histórico) y productos sin costo: se estiman con el % de costo del kiosco.">
                  <span className="kfin-cogs-stat-label">Estimado con %</span>
                  <strong>{fmtAmount(estimated)}</strong>
                  <span className="kfin-muted">histórico y productos sin costo</span>
                </div>
              ) : null}
              {(data.products || []).length >= 5 ? (
                <div className="kfin-cogs-stat">
                  <span className="kfin-cogs-stat-label">Los 5 que más cuestan</span>
                  <strong>{fmtPct(top5Share)}</strong>
                  <span className="kfin-muted">del costo por producto</span>
                </div>
              ) : null}
            </div>

            <div className="kfin-cogs-toolbar">
              <Input
                type="search"
                bsSize="sm"
                className="kfin-search"
                placeholder="Buscar código o nombre…"
                aria-label="Buscar producto"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {!search && filtered.length > TOP ? (
                <KSeg aria-label="Cuántos productos mostrar">
                  <KButton active={!showAll} onClick={() => setShowAll(false)} aria-pressed={!showAll}>
                    Top {TOP}
                  </KButton>
                  <KButton active={showAll} onClick={() => setShowAll(true)} aria-pressed={showAll}>
                    Todos ({filtered.length})
                  </KButton>
                </KSeg>
              ) : null}
            </div>

            {filtered.length === 0 ? (
              <EmptyState title="Sin productos con costo">
                {search ? "Ningún producto coincide con la búsqueda." : "No hay ventas del POS con costo en este periodo."}
              </EmptyState>
            ) : (
              <div className="kfin-scroll kfin-cogs-scroll">
                <table className="kfin-table">
                  <caption className="sr-only">Productos ordenados por costo de lo vendido</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="is-num">#</th>
                      <SortTh label="Producto" sortKey="name" sort={sort} onSort={onSort} />
                      <SortTh label="Unidades" sortKey="units" sort={sort} onSort={onSort} align="right" />
                      <SortTh label="Vendido" sortKey="sales" sort={sort} onSort={onSort} align="right" />
                      <SortTh label="Costo" sortKey="realCost" sort={sort} onSort={onSort} align="right" />
                      <SortTh label="Costo prom. / u" sortKey="unitCost" sort={sort} onSort={onSort} align="right" />
                      <SortTh label="% costo / venta" sortKey="costPct" sort={sort} onSort={onSort} align="right" />
                      <th scope="col">% del costo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((p, i) => {
                      const share = num(p.sharePct) || 0;
                      return (
                        <tr key={p.productId}>
                          <td className="is-num kfin-muted">{i + 1}</td>
                          <th scope="row" className="kfin-rowhead">
                            <ProductName p={p} />
                          </th>
                          <td className="is-num">{fmtNumber(p.units, 0)}</td>
                          <td className="is-num">{fmtAmount(p.sales)}</td>
                          <td className="is-num">
                            <strong>{fmtAmount(p.realCost)}</strong>
                          </td>
                          <td className="is-num">{p.unitCost === null ? "—" : fmtAmount(p.unitCost)}</td>
                          <td className="is-num">{p.costPct === null ? "—" : fmtPct(p.costPct)}</td>
                          <td>
                            <div className="kfin-cogs-share" title={fmtPct(share, 2)}>
                              <span className="kfin-cogs-share-bar" style={{ width: `${Math.min(100, share * 100)}%` }} />
                              <span className="kfin-cogs-share-text">{fmtPct(share)}</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {withoutCost.length ? (
              <div className="mt-3">
                <Button color="link" size="sm" className="p-0" aria-expanded={showWithout} onClick={() => setShowWithout(!showWithout)}>
                  {showWithout ? "▾" : "▸"} Productos sin costo ({withoutCost.length}): se estiman con el % del kiosco
                </Button>
                {showWithout ? (
                  <>
                    <p className="kfin-muted small mt-2 mb-2">
                      Cárgales costo en Productos › Costeo de productos para que cuenten con su costo real.
                    </p>
                    <div className="kfin-scroll kfin-cogs-scroll">
                      <table className="kfin-table">
                        <caption className="sr-only">Productos vendidos sin costo</caption>
                        <thead>
                          <tr>
                            <th scope="col">Producto</th>
                            <th scope="col" className="is-num">Unidades sin costo</th>
                            <th scope="col" className="is-num">Vendido sin costo</th>
                          </tr>
                        </thead>
                        <tbody>
                          {withoutCost.map((p) => (
                            <tr key={p.productId}>
                              <th scope="row" className="kfin-rowhead">
                                <ProductName p={p} />
                              </th>
                              <td className="is-num">{fmtNumber(p.unitsWithoutCost, 0)}</td>
                              <td className="is-num">{fmtAmount(p.salesWithoutCost)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            {data.note ? <p className="kfin-muted small mt-3 mb-0">{data.note}</p> : null}
          </div>
        )}
      </ModalBody>
      <ModalFooter>
        <Button color="secondary" outline onClick={toggle}>
          Cerrar
        </Button>
      </ModalFooter>
    </Modal>
  );
}
