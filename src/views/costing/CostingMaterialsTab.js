import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Spinner } from "reactstrap";
import { getMaterialCosts, updateMaterialCosts } from "services/productCostingService";
import { fmtMoney, fmtNumber } from "utils/financeFormat";
import { filterMaterials } from "./costingModel";

/** Costo unitario de materiales: edición en línea y % en lote a los seleccionados. */
export default function CostingMaterialsTab({ onSaved, notify }) {
  const [materials, setMaterials] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [supplier, setSupplier] = useState("");
  const [usedOnly, setUsedOnly] = useState(true);
  const [drafts, setDrafts] = useState({});
  const [selected, setSelected] = useState(() => new Set());
  const [percent, setPercent] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setMaterials(await getMaterialCosts());
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const suppliers = useMemo(
    () => [...new Set((materials || []).map((m) => m.supplierName || "Sin proveedor"))].sort((a, b) => a.localeCompare(b)),
    [materials]
  );
  const rows = useMemo(
    () => filterMaterials(materials, { search, supplier, usedOnly }),
    [materials, search, supplier, usedOnly]
  );
  const allSelected = rows.length > 0 && rows.every((m) => selected.has(m.materialId));
  const dirtyCount = Object.keys(drafts).length;

  const toggle = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const afterSave = (message) => {
    notify(`${message} Los productos ya muestran el costo nuevo; guarda una versión para que aplique a las ventas.`);
    setDrafts({});
    setSelected(new Set());
    setPercent("");
    load();
    onSaved();
  };

  const saveDrafts = async () => {
    const updates = Object.entries(drafts)
      .filter(([, v]) => v !== "" && Number(v) >= 0)
      .map(([id, v]) => ({ materialId: Number(id), unitCost: Number(v) }));
    if (!updates.length) return;
    setSaving(true);
    try {
      const res = await updateMaterialCosts({ updates });
      afterSave(`${res.updated} materiales actualizados.`);
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setSaving(false);
    }
  };

  const applyPercent = async () => {
    const p = Number(percent);
    if (!selected.size || !Number.isFinite(p) || p === 0) return;
    const ok = window.confirm(
      `¿${p > 0 ? "Subir" : "Bajar"} ${Math.abs(p)} % el costo de ${selected.size} materiales? Se guarda de inmediato.`
    );
    if (!ok) return;
    setSaving(true);
    try {
      const res = await updateMaterialCosts({ materialIds: [...selected], percent: p });
      afterSave(`${res.updated} materiales ${p > 0 ? "subieron" : "bajaron"} ${Math.abs(p)} %.`);
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setSaving(false);
    }
  };

  if (error) return <div className="alert alert-danger">{error}</div>;
  if (!materials) {
    return (
      <div className="text-center py-5">
        <Spinner size="sm" /> Cargando materiales…
      </div>
    );
  }

  return (
    <>
      <div className="cst-toolbar">
        <div className="cst-field cst-field--grow">
          <label htmlFor="cst-msearch">Buscar</label>
          <input
            id="cst-msearch"
            className="cst-input"
            placeholder="SKU, material o proveedor"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="cst-field">
          <label htmlFor="cst-msup">Proveedor</label>
          <select id="cst-msup" className="cst-input" value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">Todos</option>
            {suppliers.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <label className="cst-toggle mb-2">
          <input type="checkbox" checked={usedOnly} onChange={(e) => setUsedOnly(e.target.checked)} />
          Solo los que están en alguna receta
        </label>
      </div>

      {selected.size ? (
        <div className="cst-bulk" role="region" aria-label="Cambio de costo en lote">
          <b>{selected.size} seleccionados</b>
          <span>
            Cambiar costo{" "}
            <input
              className="cst-input cst-input--num"
              type="number"
              step="0.5"
              placeholder="+5"
              value={percent}
              aria-label="Porcentaje de cambio"
              onChange={(e) => setPercent(e.target.value)}
            />{" "}
            %{" "}
            <button type="button" className="kfin-btn kfin-btn--good" disabled={saving || percent === ""} onClick={applyPercent}>
              Aplicar a seleccionados
            </button>
          </span>
          <span className="kfin-muted">Ej.: 8 = +8 %, -5 = −5 %.</span>
          <button type="button" className="kfin-btn" onClick={() => setSelected(new Set())}>
            Limpiar selección
          </button>
        </div>
      ) : null}

      <div className="cst-table-wrap">
        <table className="cst-table">
          <caption className="sr-only">Costo unitario de materiales</caption>
          <thead>
            <tr>
              <th className="cst-col-check">
                <input
                  type="checkbox"
                  checked={allSelected}
                  aria-label="Seleccionar todos los visibles"
                  onChange={() =>
                    setSelected((s) => {
                      const n = new Set(s);
                      rows.forEach((m) => (allSelected ? n.delete(m.materialId) : n.add(m.materialId)));
                      return n;
                    })
                  }
                />
              </th>
              <th className="cst-col-sticky">Material</th>
              <th>Proveedor</th>
              <th>Unidad</th>
              <th className="is-num">Costo unitario</th>
              <th className="is-num">Precio de compra</th>
              <th className="is-num">En recetas</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const draft = drafts[m.materialId];
              return (
                <tr key={m.materialId} className={draft !== undefined ? "is-dirty" : ""}>
                  <td className="cst-col-check">
                    <input
                      type="checkbox"
                      checked={selected.has(m.materialId)}
                      onChange={() => toggle(m.materialId)}
                      aria-label={`Seleccionar ${m.name}`}
                    />
                  </td>
                  <th scope="row" className="cst-col-sticky">
                    <span className="cst-code">{m.name}</span>
                    <span className="cst-sub">
                      {m.sku}
                      {m.leather ? " · cuero (costo promedio ponderado de recepciones)" : ""}
                    </span>
                  </th>
                  <td>{m.supplierName || <span className="kfin-muted">Sin proveedor</span>}</td>
                  <td>{m.uom || "—"}</td>
                  <td className="is-num">
                    <input
                      className={`cst-input cst-input--num cst-input--cell${draft !== undefined ? " cst-input--dirty" : ""}`}
                      type="number"
                      min="0"
                      step="0.0001"
                      value={draft !== undefined ? draft : m.unitCost ?? ""}
                      aria-label={`Costo unitario de ${m.name}`}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDrafts((d) => {
                          if (v !== "" && Number(v) === Number(m.unitCost)) {
                            const { [m.materialId]: _omit, ...rest } = d;
                            return rest;
                          }
                          return { ...d, [m.materialId]: v };
                        });
                      }}
                    />
                  </td>
                  <td className="is-num">
                    {fmtMoney(m.purchasePrice)}
                    {m.purchaseQuantity ? <span className="cst-sub">por {fmtNumber(m.purchaseQuantity)} unidades</span> : null}
                  </td>
                  <td className="is-num">{m.usedInProducts || "—"}</td>
                </tr>
              );
            })}
            {!rows.length ? (
              <tr>
                <td colSpan={7} className="text-center py-4 kfin-muted">
                  Ningún material con estos filtros.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className="cst-formula mt-2">
        El costo unitario es por unidad de uso (la de la receta). Las recepciones de compra lo vuelven a promediar con el
        precio nuevo.
      </p>

      {dirtyCount ? (
        <div className="cst-savebar" role="region" aria-label="Cambios sin guardar">
          <span>
            {dirtyCount} {dirtyCount === 1 ? "material con cambios" : "materiales con cambios"}
          </span>
          <button type="button" className="cst-discard" onClick={() => setDrafts({})} disabled={saving}>
            Descartar
          </button>
          <button type="button" className="cst-save" onClick={saveDrafts} disabled={saving}>
            {saving ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      ) : null}
    </>
  );
}
