import React, { useMemo, useState } from "react";
import * as XLSX from "xlsx-js-style";
import { updateProductCosts } from "services/productCostingService";
import { fmtMoney, fmtPct, fmtNumber } from "utils/financeFormat";
import { buildTableSheet, numStyle, textStyle, MONEY, QTY } from "utils/reportExcelKit";
import {
  FLAG_LABELS,
  PRODUCT_FILTERS,
  buildProductUpdates,
  filterProducts,
  isListAvgFallback,
  leatherAvgCostOf,
  previewRow,
} from "./costingModel";

const COLORS = { material: "#51cbce", leather: "#c08a5b", labor: "#8a8f94" };
const SORTS = [
  { key: "code", label: "Código" },
  { key: "pctDesc", label: "% del precio (mayor primero)" },
  { key: "costDesc", label: "Costo (mayor primero)" },
  { key: "changed", label: "Cambios vs. versión vigente" },
];
const HIGH_PCT = 0.35;

/** Costo por producto con edición en línea y en lote de horas por pieza y costo manual. */
export default function CostingProductsTab({ products, settings, onSaved, notify }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [sort, setSort] = useState("code");
  const [drafts, setDrafts] = useState({});
  const [selected, setSelected] = useState(() => new Set());
  const [bulkHours, setBulkHours] = useState("");
  const [bulkManual, setBulkManual] = useState("");
  const [saving, setSaving] = useState(false);

  const hourly = useMemo(
    () => ({ mesas: Number(settings.labor.hourlyMesas) || 0, cinchos: Number(settings.labor.hourlyCinchos) || 0 }),
    [settings.labor]
  );

  const categories = useMemo(() => {
    const map = new Map();
    products.forEach((p) => p.categoryCode && map.set(p.categoryCode, p.categoryName || p.categoryCode));
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [products]);

  const counts = useMemo(() => {
    const base = filterProducts(products, { search, category, filter: "ALL" });
    const out = {};
    PRODUCT_FILTERS.forEach((f) => {
      out[f.key] = f.key === "ALL" ? base.length : filterProducts(base, { filter: f.key, activeOnly: false }).length;
    });
    return out;
  }, [products, search, category]);

  const rows = useMemo(() => {
    const list = filterProducts(products, { search, category, filter }).map((r) => previewRow(r, drafts[r.productId], hourly));
    const by = {
      code: (a, b) => String(a.code).localeCompare(String(b.code), "es", { numeric: true }),
      pctDesc: (a, b) => (Number(b.costPct) || 0) - (Number(a.costPct) || 0),
      costDesc: (a, b) => (Number(b.totalCost) || 0) - (Number(a.totalCost) || 0),
      changed: (a, b) =>
        Math.abs(Number(b.totalCost) - Number(b.savedCost || 0)) - Math.abs(Number(a.totalCost) - Number(a.savedCost || 0)),
    }[sort];
    return [...list].sort(by);
  }, [products, search, category, filter, drafts, hourly, sort]);

  const dirtyCount = Object.keys(drafts).length;
  const allVisibleSelected = rows.length > 0 && rows.every((r) => selected.has(r.productId));

  const setDraft = (productId, patch) =>
    setDrafts((d) => {
      const next = { ...(d[productId] || {}), ...patch };
      const original = products.find((p) => p.productId === productId);
      // si volvió al valor original, deja de ser cambio
      if (
        original &&
        (next.prdTime === undefined || Number(next.prdTime) === Number(original.prdTime || 0)) &&
        (next.manualCost === undefined || next.manualCost === "" ||
          Number(next.manualCost) === Number(original.manualCost)) &&
        !next.clearManualCost
      ) {
        const { [productId]: _omit, ...rest } = d;
        return rest;
      }
      return { ...d, [productId]: next };
    });

  const toggle = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const toggleAll = () =>
    setSelected((s) => {
      const n = new Set(s);
      if (allVisibleSelected) rows.forEach((r) => n.delete(r.productId));
      else rows.forEach((r) => n.add(r.productId));
      return n;
    });

  const applyBulk = (patch) => {
    if (!selected.size) return;
    setDrafts((d) => {
      const next = { ...d };
      selected.forEach((id) => {
        next[id] = { ...(next[id] || {}), ...patch };
      });
      return next;
    });
  };

  const save = async () => {
    const updates = buildProductUpdates(drafts);
    if (!updates.length) return;
    setSaving(true);
    try {
      const res = await updateProductCosts(updates);
      notify(
        `${res.updated} productos actualizados. Cuando termines, guarda una versión para que las ventas usen estos costos.` +
          (res.warnings?.length ? ` Avisos: ${res.warnings.join(" ")}` : "")
      );
      setDrafts({});
      setSelected(new Set());
      onSaved();
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setSaving(false);
    }
  };

  const exportExcel = () => {
    const columns = [
      { label: "Código", width: 12, get: (r) => r.code, style: () => textStyle },
      { label: "Producto", width: 34, get: (r) => r.name, style: () => textStyle },
      { label: "Categoría", width: 22, get: (r) => r.categoryName || "", style: () => textStyle },
      { label: "Precio de venta", width: 14, get: (r) => num(r.salePrice), style: () => numStyle(MONEY) },
      { label: "Materiales", width: 13, get: (r) => num(r.materialCost), style: () => numStyle(MONEY) },
      { label: "Pies² de cuero", width: 12, get: (r) => num(r.leatherSqft), style: () => numStyle(QTY) },
      { label: "SKU cuero", width: 12, get: (r) => r.leatherSku || "", style: () => textStyle },
      { label: "Costo prom. cuero", width: 14, get: (r) => num(leatherAvgCostOf(r)), style: () => numStyle(MONEY) },
      { label: "Origen costo cuero", width: 16, get: (r) => (isListAvgFallback(r) ? "Promedio de lista" : r.costSource || ""), style: () => textStyle },
      { label: "Cuero", width: 12, get: (r) => num(r.leatherCost), style: () => numStyle(MONEY) },
      { label: "Horas por pieza", width: 12, get: (r) => num(r.prdTime), style: () => numStyle(QTY) },
      { label: "Mano de obra", width: 13, get: (r) => num(r.laborCost), style: () => numStyle(MONEY) },
      { label: "Costo manual", width: 13, get: (r) => num(r.manualCost), style: () => numStyle(MONEY) },
      { label: "Costo unitario", width: 14, get: (r) => num(r.totalCost), style: () => numStyle(MONEY) },
      { label: "% del precio", width: 11, get: (r) => num(r.costPct), style: () => numStyle("0.0%") },
      { label: "Costo versión vigente", width: 16, get: (r) => num(r.savedCost), style: () => numStyle(MONEY) },
      {
        label: "Avisos",
        width: 40,
        get: (r) => (r.flags || []).map((f) => FLAG_LABELS[f]?.label || f).join(", "),
        style: () => textStyle,
      },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      buildTableSheet({
        title: "Costo por producto",
        subtitle: `Cuero ${fmtMoney(settings.leatherAverage)} /pie² · cinchos ${fmtMoney(settings.cinchoLeatherAverage)} /pie² · hora mesas ${fmtMoney(settings.labor.hourlyMesas)} · hora cinchos ${fmtMoney(settings.labor.hourlyCinchos)} · ${rows.length} productos`,
        columns,
        rows,
      }),
      "Costos"
    );
    XLSX.writeFile(wb, `costo_por_producto_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <>
      <div className="cst-toolbar">
        <div className="cst-field cst-field--grow">
          <label htmlFor="cst-search">Buscar</label>
          <input
            id="cst-search"
            className="cst-input"
            placeholder="Código o nombre"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="cst-field">
          <label htmlFor="cst-cat">Categoría</label>
          <select id="cst-cat" className="cst-input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Todas</option>
            {categories.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="cst-field">
          <label htmlFor="cst-sort">Ordenar por</label>
          <select id="cst-sort" className="cst-input" value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="kfin-btn" onClick={exportExcel}>
          Descargar Excel
        </button>
      </div>

      <div className="cst-chips" role="group" aria-label="Filtrar por aviso">
        {PRODUCT_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className={`cst-chip${filter === f.key ? " is-active" : ""}`}
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
            <span className="cst-chip-n">{counts[f.key] ?? 0}</span>
          </button>
        ))}
      </div>

      {selected.size ? (
        <div className="cst-bulk" role="region" aria-label="Cambios en lote">
          <b>{selected.size} seleccionados</b>
          <span>
            Horas por pieza{" "}
            <input
              className="cst-input cst-input--num"
              type="number"
              min="0"
              step="0.01"
              value={bulkHours}
              aria-label="Horas por pieza para los seleccionados"
              onChange={(e) => setBulkHours(e.target.value)}
            />{" "}
            <button
              type="button"
              className="kfin-btn"
              disabled={bulkHours === ""}
              onClick={() => applyBulk({ prdTime: bulkHours })}
            >
              Aplicar
            </button>
          </span>
          <span>
            Costo manual{" "}
            <input
              className="cst-input cst-input--num"
              type="number"
              min="0"
              step="0.01"
              value={bulkManual}
              aria-label="Costo manual para los seleccionados"
              onChange={(e) => setBulkManual(e.target.value)}
            />{" "}
            <button
              type="button"
              className="kfin-btn"
              disabled={bulkManual === ""}
              onClick={() => applyBulk({ manualCost: bulkManual, clearManualCost: false })}
            >
              Aplicar
            </button>{" "}
            <button type="button" className="kfin-btn" onClick={() => applyBulk({ clearManualCost: true, manualCost: undefined })}>
              Quitar costo manual
            </button>
          </span>
          <button type="button" className="kfin-btn" onClick={() => setSelected(new Set())}>
            Limpiar selección
          </button>
        </div>
      ) : null}

      <div className="cst-legend" aria-hidden="true">
        <span>
          <i style={{ background: COLORS.material }} />
          Materiales
        </span>
        <span>
          <i style={{ background: COLORS.leather }} />
          Cuero
        </span>
        <span>
          <i style={{ background: COLORS.labor }} />
          Mano de obra
        </span>
        <span>Marca roja: costo mayor a {Math.round(HIGH_PCT * 100)} % del precio</span>
      </div>

      <div className="cst-table-wrap">
        <table className="cst-table">
          <caption className="sr-only">Costo unitario por producto</caption>
          <thead>
            <tr>
              <th className="cst-col-check">
                <input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} aria-label="Seleccionar todos los visibles" />
              </th>
              <th className="cst-col-sticky">Producto</th>
              <th className="is-num">Precio</th>
              <th className="is-num">Materiales</th>
              <th className="is-num">Cuero</th>
              <th className="is-num">Horas / pieza</th>
              <th className="is-num">Mano de obra</th>
              <th className="is-num">Costo manual</th>
              <th className="is-num">Costo</th>
              <th className="is-num">% precio</th>
              <th>Avisos</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const d = drafts[r.productId];
              const dirty = Boolean(d);
              const saved = r.savedCost;
              const diff = saved === null || saved === undefined ? null : Number(r.totalCost) - Number(saved);
              return (
                <tr key={r.productId} className={dirty ? "is-dirty" : ""}>
                  <td className="cst-col-check">
                    <input
                      type="checkbox"
                      checked={selected.has(r.productId)}
                      onChange={() => toggle(r.productId)}
                      aria-label={`Seleccionar ${r.code}`}
                    />
                  </td>
                  <th scope="row" className="cst-col-sticky">
                    <span className="cst-code">{r.code}</span>
                    <span className="cst-name d-block" title={r.name}>
                      {r.name}
                    </span>
                  </th>
                  <td className="is-num">{fmtMoney(r.salePrice)}</td>
                  <td className="is-num">
                    {fmtMoney(r.materialCost)}
                    {r.bomItems ? <span className="cst-sub">{r.bomItems} materiales</span> : null}
                  </td>
                  <td className="is-num" title={colorTitle(r)}>
                    {fmtMoney(r.leatherCost)}
                    <span className="cst-sub">
                      {r.leatherSku ? `${r.leatherSku} · ` : ""}
                      {leatherAvgCostOf(r) != null ? `${fmtMoney(leatherAvgCostOf(r), { decimals: 4 })}/pie² · ` : ""}
                      {fmtNumber(r.leatherSqft)} pie²
                      {Number(r.minLeatherSqft) !== Number(r.maxLeatherSqft)
                        ? ` (${fmtNumber(r.minLeatherSqft)}–${fmtNumber(r.maxLeatherSqft)} según color)`
                        : ""}
                    </span>
                    <LeatherCostSourceBadge costSource={r.costSource} />
                  </td>
                  <td className="is-num">
                    <input
                      className={`cst-input cst-input--num cst-input--cell${d?.prdTime !== undefined ? " cst-input--dirty" : ""}`}
                      type="number"
                      min="0"
                      step="0.05"
                      value={d?.prdTime !== undefined ? d.prdTime : r.prdTime ?? ""}
                      aria-label={`Horas por pieza de ${r.code}`}
                      onChange={(e) => setDraft(r.productId, { prdTime: e.target.value })}
                    />
                  </td>
                  <td className="is-num">{fmtMoney(r.laborCost)}</td>
                  <td className="is-num">
                    <input
                      className={`cst-input cst-input--num cst-input--cell${
                        d?.manualCost !== undefined || d?.clearManualCost ? " cst-input--dirty" : ""
                      }`}
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="—"
                      value={d?.clearManualCost ? "" : d?.manualCost !== undefined ? d.manualCost : r.manualCost ?? ""}
                      aria-label={`Costo manual de ${r.code}`}
                      title={r.manualNote || "Solo para productos de reventa o costos fijados a mano"}
                      onChange={(e) =>
                        e.target.value === ""
                          ? setDraft(r.productId, { manualCost: undefined, clearManualCost: r.manualCost !== null })
                          : setDraft(r.productId, { manualCost: e.target.value, clearManualCost: false })
                      }
                    />
                  </td>
                  <td className="is-num">
                    <span className="cst-total">{fmtMoney(r.totalCost)}</span>
                    <CompositionBar row={r} />
                    {diff !== null && Math.abs(diff) > 0.01 ? (
                      <span className={diff > 0 ? "cst-delta-up" : "cst-delta-down"}>
                        {diff > 0 ? "+" : "−"}
                        {fmtMoney(Math.abs(diff))} vs. vigente
                      </span>
                    ) : null}
                    {saved === null || saved === undefined ? <span className="cst-sub">sin versión</span> : null}
                  </td>
                  <td className={`is-num${Number(r.costPct) > HIGH_PCT ? " cst-pct-high" : ""}`}>
                    {r.costPct === null || r.costPct === undefined ? "—" : fmtPct(r.costPct)}
                  </td>
                  <td>
                    {(r.flags || []).map((f) =>
                      FLAG_LABELS[f] ? (
                        <span key={f} className={`cst-flag cst-flag--${FLAG_LABELS[f].tone}`} title={FLAG_LABELS[f].help}>
                          {FLAG_LABELS[f].label}
                        </span>
                      ) : null
                    )}
                  </td>
                </tr>
              );
            })}
            {!rows.length ? (
              <tr>
                <td colSpan={11} className="text-center py-4 kfin-muted">
                  Ningún producto con estos filtros.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {dirtyCount ? (
        <div className="cst-savebar" role="region" aria-label="Cambios sin guardar">
          <span>
            {dirtyCount} {dirtyCount === 1 ? "producto con cambios" : "productos con cambios"}
          </span>
          <button type="button" className="cst-discard" onClick={() => setDrafts({})} disabled={saving}>
            Descartar
          </button>
          <button type="button" className="cst-save" onClick={save} disabled={saving}>
            {saving ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      ) : null}
    </>
  );
}

function CompositionBar({ row }) {
  if (row.manualCost !== null && row.manualCost !== undefined) return null;
  const total = Number(row.totalCost) || 0;
  if (total <= 0) return null;
  const part = (v) => `${Math.max(0, ((Number(v) || 0) / total) * 100)}%`;
  return (
    <span className="cst-bar ml-auto" aria-hidden="true">
      <span style={{ width: part(row.materialCost), background: COLORS.material }} />
      <span style={{ width: part(row.leatherCost), background: COLORS.leather }} />
      <span style={{ width: part(row.laborCost), background: COLORS.labor }} />
    </span>
  );
}

function colorTitle(r) {
  if (!r.colors || !r.colors.length) return undefined;
  return `Colores con otra cantidad de cuero:\n${r.colors
    .map((c) => `${c.colorName}: ${fmtNumber(c.leatherSqft)} pie² → ${fmtMoney(c.totalCost)}`)
    .join("\n")}`;
}

const FALLBACK_HELP = "Sin recepciones de este cuero: el costo usa el promedio de lista de proveedores.";

export function LeatherCostSourceBadge({ costSource }) {
  if (costSource !== "LIST_AVG_FALLBACK") return null;
  return (
    <span className="cst-flag cst-flag--mid" title={FALLBACK_HELP}>
      Promedio de lista
    </span>
  );
}

function num(v) {
  return v === null || v === undefined || v === "" ? null : Number(v);
}
