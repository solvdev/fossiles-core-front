import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Spinner } from "reactstrap";
import {
  addRecipeMaterial,
  copyRecipe,
  getLeatherRecipes,
  getMaterialCosts,
  getRecipeLines,
  getRecipeProducts,
  removeRecipeLines,
  replaceRecipeMaterial,
  updateLeatherRecipes,
  updateRecipeLines,
} from "services/productCostingService";
import { fmtMoney, fmtNumber } from "utils/financeFormat";
import {
  bomsOf,
  categoriesOf,
  draftKey,
  filterLeather,
  filterProducts,
  leatherRange,
  leatherUpdatesFromDrafts,
  lineCost,
  matches,
  resultMessage,
} from "./recipeBulkModel";

const MODES = [
  { key: "material", label: "Por material" },
  { key: "copy", label: "Copiar receta" },
  { key: "leather", label: "Cuero por color" },
];

/**
 * Recetas en lote: dónde se usa un material (reemplazar, cambiar cantidad, quitar, agregar a varios productos),
 * copiar una receta a otros productos y fijar los pie² de cuero por color.
 */
export default function CostingRecipesTab({ onSaved, notify }) {
  const [mode, setMode] = useState("material");
  const [materials, setMaterials] = useState(null);
  const [products, setProducts] = useState(null);
  const [error, setError] = useState("");

  const loadProducts = useCallback(async () => {
    try {
      setProducts(await getRecipeProducts());
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    getMaterialCosts()
      .then(setMaterials)
      .catch((e) => setError(e.message));
    loadProducts();
  }, [loadProducts]);

  const changed = useCallback(() => {
    loadProducts();
    onSaved();
  }, [loadProducts, onSaved]);

  if (error) return <div className="alert alert-danger">{error}</div>;
  if (!materials || !products) {
    return (
      <div className="text-center py-5">
        <Spinner size="sm" /> Cargando recetas…
      </div>
    );
  }

  return (
    <>
      <div className="cst-modes" role="tablist" aria-label="Tipo de cambio de receta">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={mode === m.key}
            className={`cst-chip${mode === m.key ? " is-active" : ""}`}
            onClick={() => setMode(m.key)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {mode === "material" ? (
        <ByMaterial materials={materials} products={products} onChanged={changed} notify={notify} />
      ) : null}
      {mode === "copy" ? <CopyRecipe products={products} onChanged={changed} notify={notify} /> : null}
      {mode === "leather" ? <LeatherByColor onChanged={onSaved} notify={notify} /> : null}
    </>
  );
}

// ------------------------------------------------------------------ buscadores

function Picker({ id, label, placeholder, items, value, onPick, render, sub }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const shown = useMemo(() => items.filter((it) => matches(query, render(it), sub ? sub(it) : "")).slice(0, 40), [
    items,
    query,
    render,
    sub,
  ]);
  if (value) {
    return (
      <div className="cst-field">
        <span className="kfin-label">{label}</span>
        <span className="cst-picked">
          <b>{render(value)}</b>
          {sub ? <span className="kfin-muted">{sub(value)}</span> : null}
          <button type="button" className="cst-remove" aria-label={`Cambiar ${label.toLowerCase()}`} onClick={() => onPick(null)}>
            ×
          </button>
        </span>
      </div>
    );
  }
  return (
    <div className="cst-field cst-field--grow cst-picker">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="cst-input"
        placeholder={placeholder}
        value={query}
        autoComplete="off"
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && shown.length ? (
        <ul className="cst-picker-list" role="listbox">
          {shown.map((it, i) => (
            <li key={i}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(it);
                  setQuery("");
                  setOpen(false);
                }}
              >
                <b>{render(it)}</b> {sub ? <span className="kfin-muted">· {sub(it)}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const materialLabel = (m) => m.name;
const materialSub = (m) =>
  `${m.sku || "sin SKU"} · ${m.unitCost === null || m.unitCost === undefined ? "sin costo" : fmtMoney(m.unitCost)}${
    m.usedInProducts ? ` · en ${m.usedInProducts} productos` : ""
  }`;
const productLabel = (p) => `${p.code} — ${p.name}`;
const productSub = (p) => `${p.category || "Sin categoría"} · ${p.items ? `${p.items} materiales` : "sin receta"}`;

/** Lista de productos con búsqueda, categoría y selección múltiple. */
function ProductChecklist({ products, selected, setSelected, exclude, idPrefix }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const categories = useMemo(() => categoriesOf(products), [products]);
  const rows = useMemo(() => filterProducts(products, { search, category, exclude }), [products, search, category, exclude]);
  const allSelected = rows.length > 0 && rows.every((p) => selected.has(p.productId));
  const toggle = (id) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <>
      <div className="cst-toolbar">
        <div className="cst-field cst-field--grow">
          <label htmlFor={`${idPrefix}-search`}>Buscar productos</label>
          <input
            id={`${idPrefix}-search`}
            className="cst-input"
            placeholder="Código, nombre o categoría"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="cst-field">
          <label htmlFor={`${idPrefix}-cat`}>Categoría</label>
          <select id={`${idPrefix}-cat`} className="cst-input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <span className="kfin-muted mb-2">{selected.size} elegidos</span>
      </div>
      <div className="cst-table-wrap" style={{ maxHeight: 320 }}>
        <table className="cst-table">
          <caption className="sr-only">Productos destino</caption>
          <thead>
            <tr>
              <th className="cst-col-check">
                <input
                  type="checkbox"
                  checked={allSelected}
                  aria-label="Elegir todos los visibles"
                  onChange={() =>
                    setSelected((s) => {
                      const n = new Set(s);
                      rows.forEach((p) => (allSelected ? n.delete(p.productId) : n.add(p.productId)));
                      return n;
                    })
                  }
                />
              </th>
              <th>Producto</th>
              <th>Categoría</th>
              <th className="is-num">Materiales hoy</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.productId}>
                <td className="cst-col-check">
                  <input
                    type="checkbox"
                    checked={selected.has(p.productId)}
                    onChange={() => toggle(p.productId)}
                    aria-label={`Elegir ${p.code}`}
                  />
                </td>
                <th scope="row">
                  <span className="cst-code">{p.code}</span>
                  <span className="cst-sub">{p.name}</span>
                </th>
                <td>{p.category || "—"}</td>
                <td className="is-num">{p.items || <span className="kfin-muted">sin receta</span>}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={4} className="text-center py-3 kfin-muted">
                  Ningún producto con estos filtros.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ por material

function ByMaterial({ materials, products, onChanged, notify }) {
  const [material, setMaterial] = useState(null);
  const [lines, setLines] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [qty, setQty] = useState("");
  const [meas, setMeas] = useState("");
  const [replacement, setReplacement] = useState(null);
  const [replaceQty, setReplaceQty] = useState("");
  const [busy, setBusy] = useState(false);
  const [addTargets, setAddTargets] = useState(() => new Set());
  const [add, setAdd] = useState({ quantity: "1", measurement: "", measurementUnit: "" });

  const load = useCallback(async (m) => {
    setSelected(new Set());
    if (!m) {
      setLines(null);
      return;
    }
    setLines(null);
    try {
      setLines(await getRecipeLines({ materialId: m.materialId }));
    } catch (e) {
      notify(e.message, "danger");
      setLines([]);
    }
  }, [notify]);

  useEffect(() => {
    load(material);
  }, [material, load]);

  const run = async (fn, verb) => {
    setBusy(true);
    try {
      const res = await fn();
      notify(`${resultMessage(res, verb)} Guarda una versión de costos para que aplique a las ventas.`, res.warnings?.length ? "warning" : "success");
      await load(material);
      onChanged();
      return res;
    } catch (e) {
      notify(e.message, "danger");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const ids = [...selected];
  const allSelected = lines && lines.length > 0 && lines.every((l) => selected.has(l.bomItemId));
  const totalCost = (lines || []).reduce((s, l) => s + (lineCost(l) || 0), 0);
  const productIdsWith = useMemo(() => new Set((lines || []).map((l) => l.productId)), [lines]);
  const addable = useMemo(() => products.filter((p) => !productIdsWith.has(p.productId)), [products, productIdsWith]);

  const applyQty = () => {
    const body = { bomItemIds: ids };
    if (qty !== "") body.quantity = Number(qty);
    if (meas !== "") body.measurement = Number(meas);
    if (body.quantity === undefined && body.measurement === undefined) return;
    run(() => updateRecipeLines(body), "cambiadas").then((r) => {
      if (r) {
        setQty("");
        setMeas("");
      }
    });
  };

  const applyReplace = () => {
    if (!replacement) return;
    const ok = window.confirm(
      `¿Cambiar «${material.name}» por «${replacement.name}» en ${ids.length} ${ids.length === 1 ? "receta" : "recetas"}?`
    );
    if (!ok) return;
    const body = { bomItemIds: ids, toMaterialId: replacement.materialId };
    if (replaceQty !== "") body.quantity = Number(replaceQty);
    run(() => replaceRecipeMaterial(body), "reemplazadas").then((r) => {
      if (r) {
        setReplacement(null);
        setReplaceQty("");
      }
    });
  };

  const applyRemove = () => {
    const ok = window.confirm(
      `¿Quitar «${material.name}» de ${ids.length} ${ids.length === 1 ? "receta" : "recetas"}? No se puede deshacer.`
    );
    if (ok) run(() => removeRecipeLines(ids), "quitadas");
  };

  const applyAdd = () => {
    const body = {
      productIds: [...addTargets],
      materialId: material.materialId,
      quantity: Number(add.quantity),
      measurement: add.measurement === "" ? null : Number(add.measurement),
      measurementUnit: add.measurementUnit || null,
    };
    run(() => addRecipeMaterial(body), "agregadas").then((r) => {
      if (r) setAddTargets(new Set());
    });
  };

  return (
    <>
      <div className="cst-toolbar">
        <Picker
          id="cst-rmat"
          label="Material"
          placeholder="Busca por nombre o SKU (p. ej. ziper, jaladera, broche)"
          items={materials}
          value={material}
          onPick={setMaterial}
          render={materialLabel}
          sub={materialSub}
        />
      </div>

      {!material ? (
        <p className="kfin-muted">
          Elige un material para ver en qué recetas está. Desde ahí puedes cambiarlo por otro, ajustar la cantidad, quitarlo o
          agregarlo a más productos de una vez.
        </p>
      ) : !lines ? (
        <div className="text-center py-4">
          <Spinner size="sm" />
        </div>
      ) : (
        <>
          {selected.size ? (
            <div className="cst-bulk" role="region" aria-label="Cambios a las líneas elegidas">
              <b>{selected.size} elegidas</b>
              <span>
                Cantidad{" "}
                <input
                  className="cst-input cst-input--num"
                  type="number"
                  min="0"
                  step="0.001"
                  value={qty}
                  aria-label="Cantidad nueva"
                  onChange={(e) => setQty(e.target.value)}
                />{" "}
                Medida{" "}
                <input
                  className="cst-input cst-input--num"
                  type="number"
                  min="0"
                  step="0.001"
                  value={meas}
                  aria-label="Medida nueva"
                  onChange={(e) => setMeas(e.target.value)}
                />{" "}
                <button type="button" className="kfin-btn kfin-btn--good" disabled={busy || (qty === "" && meas === "")} onClick={applyQty}>
                  Aplicar
                </button>
              </span>
              <button type="button" className="kfin-btn" disabled={busy} onClick={applyRemove}>
                Quitar de las recetas
              </button>
              <button type="button" className="kfin-btn" onClick={() => setSelected(new Set())}>
                Limpiar selección
              </button>
            </div>
          ) : null}

          {selected.size ? (
            <div className="cst-bulk" role="region" aria-label="Reemplazar material">
              <b>Reemplazar por</b>
              <div style={{ minWidth: 280, flex: 1 }}>
                <Picker
                  id="cst-rrep"
                  label="Material nuevo"
                  placeholder="Busca el material nuevo"
                  items={materials.filter((m) => m.materialId !== material.materialId)}
                  value={replacement}
                  onPick={setReplacement}
                  render={materialLabel}
                  sub={materialSub}
                />
              </div>
              <span>
                Cantidad (opcional){" "}
                <input
                  className="cst-input cst-input--num"
                  type="number"
                  min="0"
                  step="0.001"
                  placeholder="igual"
                  value={replaceQty}
                  aria-label="Cantidad del material nuevo"
                  onChange={(e) => setReplaceQty(e.target.value)}
                />
              </span>
              <button type="button" className="kfin-btn kfin-btn--good" disabled={busy || !replacement} onClick={applyReplace}>
                Reemplazar en {selected.size}
              </button>
            </div>
          ) : null}

          <div className="cst-table-wrap">
            <table className="cst-table">
              <caption className="sr-only">Recetas que usan {material.name}</caption>
              <thead>
                <tr>
                  <th className="cst-col-check">
                    <input
                      type="checkbox"
                      checked={!!allSelected}
                      aria-label="Elegir todas"
                      onChange={() => setSelected(allSelected ? new Set() : new Set(lines.map((l) => l.bomItemId)))}
                    />
                  </th>
                  <th className="cst-col-sticky">Producto</th>
                  <th>Receta</th>
                  <th className="is-num">Cantidad</th>
                  <th className="is-num">Medida</th>
                  <th className="is-num">Costo en la receta</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const cost = lineCost(l);
                  return (
                    <tr key={l.bomItemId}>
                      <td className="cst-col-check">
                        <input
                          type="checkbox"
                          checked={selected.has(l.bomItemId)}
                          aria-label={`Elegir ${l.productCode}`}
                          onChange={() =>
                            setSelected((s) => {
                              const n = new Set(s);
                              if (n.has(l.bomItemId)) n.delete(l.bomItemId);
                              else n.add(l.bomItemId);
                              return n;
                            })
                          }
                        />
                      </td>
                      <th scope="row" className="cst-col-sticky">
                        <span className="cst-code">{l.productCode}</span>
                        <span className="cst-sub">{l.productName}</span>
                      </th>
                      <td>
                        {l.bomName || "—"}
                        {l.bomColor ? <span className="cst-sub">Color {l.bomColor}</span> : null}
                      </td>
                      <td className="is-num">{fmtNumber(l.quantity)}</td>
                      <td className="is-num">
                        {l.measurement ? `${fmtNumber(l.measurement)} ${l.measurementUnit || ""}` : "—"}
                      </td>
                      <td className="is-num">{cost === null ? <span className="kfin-muted">sin costo</span> : fmtMoney(cost)}</td>
                    </tr>
                  );
                })}
                {!lines.length ? (
                  <tr>
                    <td colSpan={6} className="text-center py-4 kfin-muted">
                      Este material no está en ninguna receta activa.
                    </td>
                  </tr>
                ) : null}
              </tbody>
              {lines.length ? (
                <tfoot>
                  <tr className="cst-total">
                    <th colSpan={5}>
                      {lines.length} {lines.length === 1 ? "receta" : "recetas"} · {productIdsWith.size} productos
                    </th>
                    <td className="is-num">{fmtMoney(totalCost)}</td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>

          <section className="kfin-card mt-3" aria-label="Agregar material a productos">
            <header className="kfin-card-head">
              <div>
                <h5 className="kfin-card-title">Agregar «{material.name}» a más productos</h5>
                <div className="kfin-card-sub">
                  Se agrega a todas las recetas activas de cada producto elegido. Si un producto no tiene receta, se le crea una.
                  Si ya lo tiene, no se duplica.
                </div>
              </div>
            </header>
            <ProductChecklist
              products={addable}
              selected={addTargets}
              setSelected={setAddTargets}
              exclude={null}
              idPrefix="cst-radd"
            />
            <div className="cst-form-row cst-form-row--3 mt-3">
              <div className="cst-field">
                <label htmlFor="cst-radd-q">Cantidad por pieza</label>
                <input
                  id="cst-radd-q"
                  className="cst-input cst-input--num"
                  type="number"
                  min="0"
                  step="0.001"
                  value={add.quantity}
                  onChange={(e) => setAdd((a) => ({ ...a, quantity: e.target.value }))}
                />
              </div>
              <div className="cst-field">
                <label htmlFor="cst-radd-m">Medida (opcional)</label>
                <input
                  id="cst-radd-m"
                  className="cst-input cst-input--num"
                  type="number"
                  min="0"
                  step="0.001"
                  value={add.measurement}
                  onChange={(e) => setAdd((a) => ({ ...a, measurement: e.target.value }))}
                />
              </div>
              <div className="cst-field">
                <label htmlFor="cst-radd-u">Unidad de la medida</label>
                <select
                  id="cst-radd-u"
                  className="cst-input"
                  value={add.measurementUnit}
                  onChange={(e) => setAdd((a) => ({ ...a, measurementUnit: e.target.value }))}
                >
                  <option value="">—</option>
                  <option value="in">in</option>
                  <option value="UN">UN</option>
                  <option value="rol">rol</option>
                  <option value="grs">grs</option>
                </select>
              </div>
            </div>
            <div className="cst-actions">
              <button
                type="button"
                className="kfin-btn kfin-btn--good kfin-btn--lg"
                disabled={busy || !addTargets.size || !(Number(add.quantity) > 0)}
                onClick={applyAdd}
              >
                Agregar a {addTargets.size} {addTargets.size === 1 ? "producto" : "productos"}
              </button>
            </div>
          </section>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ copiar receta

function CopyRecipe({ products, onChanged, notify }) {
  const [source, setSource] = useState(null);
  const [lines, setLines] = useState(null);
  const [bomId, setBomId] = useState(null);
  const [targets, setTargets] = useState(() => new Set());
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLines(null);
    setBomId(null);
    if (!source) return;
    let alive = true;
    getRecipeLines({ productId: source.productId })
      .then((ls) => {
        if (!alive) return;
        setLines(ls);
        setBomId(bomsOf(ls)[0]?.bomId ?? null);
      })
      .catch((e) => {
        if (alive) {
          notify(e.message, "danger");
          setLines([]);
        }
      });
    return () => {
      alive = false;
    };
  }, [source, notify]);

  const boms = useMemo(() => bomsOf(lines), [lines]);
  const bomLines = useMemo(() => (lines || []).filter((l) => l.bomId === bomId), [lines, bomId]);
  const bomCost = bomLines.reduce((s, l) => s + (lineCost(l) || 0), 0);
  const withRecipe = products.filter((p) => targets.has(p.productId) && p.items > 0).length;

  const apply = async () => {
    const msg = replace
      ? `¿Reemplazar la receta de ${targets.size} productos por la de ${source.code}? ${withRecipe} ya tienen materiales y se borrarán. No se puede deshacer.`
      : `¿Copiar a ${targets.size} productos los materiales de ${source.code} que les falten?`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    try {
      const res = await copyRecipe({ sourceBomId: bomId, targetProductIds: [...targets], replace });
      notify(
        `${resultMessage(res, "copiadas")} Guarda una versión de costos para que aplique a las ventas.`,
        res.warnings?.length ? "warning" : "success"
      );
      setTargets(new Set());
      onChanged();
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cst-grid">
      <section className="kfin-card" aria-label="Receta de origen">
        <header className="kfin-card-head">
          <div>
            <h5 className="kfin-card-title">1. Receta de origen</h5>
            <div className="kfin-card-sub">El producto cuya receta quieres copiar.</div>
          </div>
        </header>
        <Picker
          id="cst-rsrc"
          label="Producto"
          placeholder="Código o nombre"
          items={products.filter((p) => p.items > 0)}
          value={source}
          onPick={setSource}
          render={productLabel}
          sub={productSub}
        />
        {source && !lines ? (
          <div className="text-center py-3">
            <Spinner size="sm" />
          </div>
        ) : null}
        {boms.length > 1 ? (
          <div className="cst-field mt-2">
            <label htmlFor="cst-rbom">Receta</label>
            <select id="cst-rbom" className="cst-input" value={bomId ?? ""} onChange={(e) => setBomId(Number(e.target.value))}>
              {boms.map((b) => (
                <option key={b.bomId} value={b.bomId}>
                  {b.bomName || `Receta ${b.bomId}`}
                  {b.bomColor ? ` · ${b.bomColor}` : ""} ({b.items})
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {bomLines.length ? (
          <div className="cst-table-wrap mt-2">
            <table className="cst-table">
              <caption className="sr-only">Materiales de la receta de origen</caption>
              <thead>
                <tr>
                  <th>Material</th>
                  <th className="is-num">Cantidad</th>
                  <th className="is-num">Costo</th>
                </tr>
              </thead>
              <tbody>
                {bomLines.map((l) => {
                  const cost = lineCost(l);
                  return (
                    <tr key={l.bomItemId}>
                      <th scope="row">
                        <span className="cst-name">{l.materialName}</span>
                        <span className="cst-sub">{l.materialSku}</span>
                      </th>
                      <td className="is-num">
                        {fmtNumber(l.quantity)}
                        {l.measurement ? <span className="cst-sub">× {fmtNumber(l.measurement)} {l.measurementUnit || ""}</span> : null}
                      </td>
                      <td className="is-num">{cost === null ? <span className="kfin-muted">sin costo</span> : fmtMoney(cost)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="cst-total">
                  <th colSpan={2}>Materiales (sin cuero ni mano de obra)</th>
                  <td className="is-num">{fmtMoney(bomCost)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : null}
      </section>

      <section className="kfin-card" aria-label="Productos destino">
        <header className="kfin-card-head">
          <div>
            <h5 className="kfin-card-title">2. Productos destino</h5>
            <div className="kfin-card-sub">Se copia a todas sus recetas activas; si no tienen, se les crea una.</div>
          </div>
        </header>
        {!source ? (
          <p className="kfin-muted mb-0">Primero elige la receta de origen.</p>
        ) : (
          <>
            <ProductChecklist
              products={products}
              selected={targets}
              setSelected={setTargets}
              exclude={source.productId}
              idPrefix="cst-rdst"
            />
            <fieldset className="mt-3">
              <legend className="kfin-label">Cómo copiar</legend>
              <label className="cst-toggle d-flex">
                <input type="radio" name="cst-rmode" checked={!replace} onChange={() => setReplace(false)} />
                Agregar solo los materiales que les falten (no toca lo que ya tienen)
              </label>
              <label className="cst-toggle d-flex">
                <input type="radio" name="cst-rmode" checked={replace} onChange={() => setReplace(true)} />
                Reemplazar su receta completa por esta
              </label>
            </fieldset>
            {replace && withRecipe ? (
              <p className="cst-formula">
                {withRecipe} de los elegidos ya tienen materiales: se borrarán y quedarán iguales a {source.code}.
              </p>
            ) : null}
            <div className="cst-actions">
              <button
                type="button"
                className="kfin-btn kfin-btn--good kfin-btn--lg"
                disabled={busy || !targets.size || !bomId}
                onClick={apply}
              >
                {busy ? "Copiando…" : `Copiar a ${targets.size} ${targets.size === 1 ? "producto" : "productos"}`}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ cuero por color

function LeatherByColor({ onChanged, notify }) {
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [onlyVarying, setOnlyVarying] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [selected, setSelected] = useState(() => new Set());
  const [bulkQty, setBulkQty] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await getLeatherRecipes());
    } catch (e) {
      notify(e.message, "danger");
      setRows([]);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const categories = useMemo(() => categoriesOf(rows), [rows]);
  const shown = useMemo(() => filterLeather(rows, { search, category, onlyVarying }), [rows, search, category, onlyVarying]);
  const allSelected = shown.length > 0 && shown.every((r) => selected.has(r.productId));
  const dirty = Object.keys(drafts).length;

  const save = async (updates, message) => {
    setSaving(true);
    try {
      const res = await updateLeatherRecipes(updates);
      notify(`${message ?? `${res.changed} recetas de cuero guardadas.`} Guarda una versión de costos para que aplique a las ventas.`);
      setDrafts({});
      setSelected(new Set());
      setBulkQty("");
      await load();
      onChanged();
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setSaving(false);
    }
  };

  const applyBulk = () => {
    const q = Number(bulkQty);
    if (!(q > 0) || !selected.size) return;
    const ok = window.confirm(
      `¿Poner ${fmtNumber(q)} pie² por pieza a TODOS los colores de ${selected.size} productos? Reemplaza lo que tengan por color.`
    );
    if (!ok) return;
    save(
      [...selected].map((productId) => ({ productId, colorId: null, allColors: true, qtyPerUnit: q })),
      `${selected.size} productos quedaron con ${fmtNumber(q)} pie² en todos sus colores.`
    );
  };

  if (!rows) {
    return (
      <div className="text-center py-5">
        <Spinner size="sm" /> Cargando cuero por color…
      </div>
    );
  }

  return (
    <>
      <div className="cst-toolbar">
        <div className="cst-field cst-field--grow">
          <label htmlFor="cst-lsearch">Buscar</label>
          <input
            id="cst-lsearch"
            className="cst-input"
            placeholder="Código, nombre o categoría"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="cst-field">
          <label htmlFor="cst-lcat">Categoría</label>
          <select id="cst-lcat" className="cst-input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <label className="cst-toggle mb-2">
          <input type="checkbox" checked={onlyVarying} onChange={(e) => setOnlyVarying(e.target.checked)} />
          Solo los que cambian de un color a otro
        </label>
      </div>

      {selected.size ? (
        <div className="cst-bulk" role="region" aria-label="Cuero en lote">
          <b>{selected.size} elegidos</b>
          <span>
            Poner{" "}
            <input
              className="cst-input cst-input--num"
              type="number"
              min="0"
              step="0.05"
              value={bulkQty}
              aria-label="Pie² por pieza para todos los colores"
              onChange={(e) => setBulkQty(e.target.value)}
            />{" "}
            pie² en todos sus colores{" "}
            <button type="button" className="kfin-btn kfin-btn--good" disabled={saving || !(Number(bulkQty) > 0)} onClick={applyBulk}>
              Aplicar
            </button>
          </span>
          <button type="button" className="kfin-btn" onClick={() => setSelected(new Set())}>
            Limpiar selección
          </button>
        </div>
      ) : null}

      <div className="cst-table-wrap">
        <table className="cst-table">
          <caption className="sr-only">Pie² de cuero por color</caption>
          <thead>
            <tr>
              <th className="cst-col-check">
                <input
                  type="checkbox"
                  checked={allSelected}
                  aria-label="Elegir todos los visibles"
                  onChange={() =>
                    setSelected((s) => {
                      const n = new Set(s);
                      shown.forEach((r) => (allSelected ? n.delete(r.productId) : n.add(r.productId)));
                      return n;
                    })
                  }
                />
              </th>
              <th className="cst-col-sticky">Producto</th>
              <th className="is-num">General</th>
              <th className="is-num">Rango</th>
              <th>Pie² por color</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const range = leatherRange(r);
              return (
                <tr key={r.productId}>
                  <td className="cst-col-check">
                    <input
                      type="checkbox"
                      checked={selected.has(r.productId)}
                      aria-label={`Elegir ${r.code}`}
                      onChange={() =>
                        setSelected((s) => {
                          const n = new Set(s);
                          if (n.has(r.productId)) n.delete(r.productId);
                          else n.add(r.productId);
                          return n;
                        })
                      }
                    />
                  </td>
                  <th scope="row" className="cst-col-sticky">
                    <span className="cst-code">{r.code}</span>
                    <span className="cst-sub">{r.name}</span>
                  </th>
                  <td className="is-num">{r.leatherConsumption ? fmtNumber(r.leatherConsumption) : "—"}</td>
                  <td className={`is-num${range?.varies ? " cst-pct-high" : ""}`}>
                    {range ? (range.varies ? `${fmtNumber(range.min)} – ${fmtNumber(range.max)}` : fmtNumber(range.min)) : "—"}
                  </td>
                  <td>
                    {r.colors.length ? (
                      <div className="cst-colors">
                        {r.colors.map((c) => {
                          const k = draftKey(r.productId, c.colorId);
                          const draft = drafts[k];
                          return (
                            <span key={k} className="cst-color-pill" title={c.leatherName || ""}>
                              {c.colorName || "Sin color"}
                              <input
                                className={`cst-input cst-input--num${draft !== undefined ? " cst-input--dirty" : ""}`}
                                type="number"
                                min="0"
                                step="0.05"
                                value={draft !== undefined ? draft : c.qtyPerUnit ?? ""}
                                aria-label={`Pie² de ${r.code} color ${c.colorName || "sin color"}`}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  setDrafts((d) => {
                                    if (v !== "" && Number(v) === Number(c.qtyPerUnit)) {
                                      const { [k]: _omit, ...rest } = d;
                                      return rest;
                                    }
                                    return { ...d, [k]: v };
                                  });
                                }}
                              />
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="kfin-muted">Sin receta de cuero por color</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!shown.length ? (
              <tr>
                <td colSpan={5} className="text-center py-4 kfin-muted">
                  Ningún producto con estos filtros.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className="cst-formula mt-2">
        Pie² por pieza que usa producción y el costeo. «General» es el consumo del producto; se actualiza cuando aplicas un
        valor a todos los colores.
      </p>

      {dirty ? (
        <div className="cst-savebar" role="region" aria-label="Cambios sin guardar">
          <span>
            {dirty} {dirty === 1 ? "color con cambios" : "colores con cambios"}
          </span>
          <button type="button" className="cst-discard" onClick={() => setDrafts({})} disabled={saving}>
            Descartar
          </button>
          <button type="button" className="cst-save" onClick={() => save(leatherUpdatesFromDrafts(drafts))} disabled={saving}>
            {saving ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      ) : null}
    </>
  );
}
