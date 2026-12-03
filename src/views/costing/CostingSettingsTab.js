import React, { useEffect, useMemo, useState } from "react";
import { getSuppliers } from "services/supplierService";
import { saveLabor, saveLeatherPrices } from "services/productCostingService";
import { fmtMoney } from "utils/financeFormat";
import { hourlyCost, leatherAverage } from "./costingModel";

const emptySupplier = () => ({ supplierId: null, supplierName: "", pricePerSqft: "", active: true });

/** Precio del cuero (promedio de proveedores) y mano de obra (planilla ÷ minutos). */
export default function CostingSettingsTab({ settings, onSaved, notify }) {
  return (
    <div className="cst-grid">
      <LeatherCard settings={settings} onSaved={onSaved} notify={notify} />
      <LaborCard labor={settings.labor} onSaved={onSaved} notify={notify} />
    </div>
  );
}

function LeatherCard({ settings, onSaved, notify }) {
  const initial = useMemo(
    () =>
      settings.leatherPrices.length
        ? settings.leatherPrices.map((p) => ({
            supplierId: p.supplierId,
            supplierName: p.supplierName || "",
            pricePerSqft: p.pricePerSqft ?? "",
            active: p.active,
          }))
        : [emptySupplier(), emptySupplier()],
    [settings.leatherPrices]
  );
  const [rows, setRows] = useState(initial);
  const [applyToMaterials, setApplyToMaterials] = useState(true);
  const [suppliers, setSuppliers] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => setRows(initial), [initial]);
  useEffect(() => {
    getSuppliers()
      .then((list) => setSuppliers(Array.isArray(list) ? list : []))
      .catch(() => setSuppliers([]));
  }, []);

  const avg = leatherAverage(rows);
  const update = (i, patch) => setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const onSupplierName = (i, name) => {
    const match = suppliers.find((s) => (s.name || "").trim().toLowerCase() === name.trim().toLowerCase());
    update(i, { supplierName: name, supplierId: match ? match.id : null });
  };

  const save = async () => {
    const prices = rows
      .filter((r) => r.supplierName.trim() !== "" || r.pricePerSqft !== "")
      .map((r) => ({
        supplierId: r.supplierId,
        supplierName: r.supplierName.trim(),
        pricePerSqft: r.pricePerSqft === "" ? null : Number(r.pricePerSqft),
        active: r.active,
      }));
    setSaving(true);
    try {
      await saveLeatherPrices({ prices, applyToMaterials });
      notify(
        `Precio del cuero guardado: ${fmtMoney(avg)} /pie².` +
          (applyToMaterials ? " También quedó como costo de los materiales de cuero." : "") +
          " Revisa los productos y guarda una versión para que aplique a las ventas."
      );
      onSaved();
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="kfin-card" aria-label="Precio del cuero">
      <header className="kfin-card-head">
        <div>
          <h5 className="kfin-card-title">Precio del cuero</h5>
          <div className="kfin-card-sub">Precio por pie² de cada proveedor. El costo es el promedio y aplica a todo el cuero.</div>
        </div>
      </header>
      <datalist id="cst-suppliers">
        {suppliers.map((s) => (
          <option key={s.id} value={s.name} />
        ))}
      </datalist>
      <div className="cst-supplier-row kfin-label" aria-hidden="true">
        <span>Proveedor</span>
        <span className="text-right">Q / pie²</span>
        <span>Activo</span>
        <span />
      </div>
      {rows.map((r, i) => (
        <div className="cst-supplier-row" key={i}>
          <input
            className="cst-input"
            list="cst-suppliers"
            placeholder="Nombre del proveedor"
            value={r.supplierName}
            aria-label={`Proveedor ${i + 1}`}
            onChange={(e) => onSupplierName(i, e.target.value)}
          />
          <input
            className="cst-input cst-input--num"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="0.00"
            value={r.pricePerSqft}
            aria-label={`Precio por pie² proveedor ${i + 1}`}
            onChange={(e) => update(i, { pricePerSqft: e.target.value })}
          />
          <label className="cst-toggle">
            <input type="checkbox" checked={r.active} onChange={(e) => update(i, { active: e.target.checked })} />
            Sí
          </label>
          <button
            type="button"
            className="cst-remove"
            aria-label={`Quitar proveedor ${i + 1}`}
            title="Quitar"
            onClick={() => setRows((rs) => rs.filter((_, idx) => idx !== i))}
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" className="kfin-btn" onClick={() => setRows((rs) => [...rs, emptySupplier()])}>
        + Agregar proveedor
      </button>

      <div className="cst-result mt-3">
        <span>Promedio que se usará</span>
        <strong>{avg === null ? "—" : `${fmtMoney(avg)} /pie²`}</strong>
      </div>
      <p className="cst-formula">Promedio simple de los proveedores activos. Antes estaba fijo en Q 7.75.</p>
      <label className="cst-toggle mt-2">
        <input type="checkbox" checked={applyToMaterials} onChange={(e) => setApplyToMaterials(e.target.checked)} />
        Usarlo también como costo unitario de los materiales de cuero (inventario y kardex)
      </label>
      <div className="cst-actions">
        <button type="button" className="kfin-btn kfin-btn--good kfin-btn--lg" disabled={saving || avg === null} onClick={save}>
          {saving ? "Guardando…" : "Guardar precio del cuero"}
        </button>
      </div>
    </section>
  );
}

function LaborCard({ labor, onSaved, notify }) {
  const toForm = (l) => ({
    payrollMesas: l.payrollMesas ?? "",
    payrollCinchos: l.payrollCinchos ?? "",
    payrollWarehouse: l.payrollWarehouse ?? "",
    minutesMesas: l.minutesMesas ?? "",
    minutesCinchos: l.minutesCinchos ?? "",
    tablesMesas: l.tablesMesas ?? "",
  });
  const [form, setForm] = useState(() => toForm(labor));
  const [saving, setSaving] = useState(false);
  useEffect(() => setForm(toForm(labor)), [labor]);

  const mesas = hourlyCost(form.payrollMesas, form.payrollWarehouse, form.minutesMesas, form.tablesMesas);
  const cinchos = hourlyCost(form.payrollCinchos, form.payrollWarehouse, form.minutesCinchos, 1);
  const cinchosFromCategory = labor.cinchosSource && labor.cinchosSource.startsWith("Categoría");

  const field = (key, label, step = "0.01") => (
    <div className="cst-field">
      <label htmlFor={`cst-${key}`}>{label}</label>
      <input
        id={`cst-${key}`}
        className="cst-input cst-input--num"
        type="number"
        min="0"
        step={step}
        inputMode="decimal"
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
      />
    </div>
  );

  const save = async () => {
    const body = {};
    Object.entries(form).forEach(([k, v]) => {
      if (v !== "" && v !== null) body[k] = Number(v);
    });
    setSaving(true);
    try {
      await saveLabor(body);
      notify("Mano de obra guardada. Revisa los productos y guarda una versión para que aplique a las ventas.");
      onSaved();
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="kfin-card" aria-label="Mano de obra">
      <header className="kfin-card-head">
        <div>
          <h5 className="kfin-card-title">Mano de obra</h5>
          <div className="kfin-card-sub">Planilla mensual y minutos disponibles. Costo de una pieza = horas por pieza × costo por hora.</div>
        </div>
      </header>
      <div className="kfin-label mb-2">Planilla mensual (Q)</div>
      <div className="cst-form-row cst-form-row--3">
        {field("payrollMesas", "Mesas")}
        {field("payrollCinchos", "Cinchos")}
        {field("payrollWarehouse", "Bodega (se suma a ambas)")}
      </div>
      <div className="kfin-label mb-2">Tiempo disponible al mes</div>
      <div className="cst-form-row cst-form-row--3">
        {field("minutesMesas", "Minutos por mesa", "1")}
        {field("tablesMesas", "Número de mesas", "1")}
        {field("minutesCinchos", "Minutos cinchos", "1")}
      </div>
      <div className="cst-result">
        <span>Costo por hora de mesas</span>
        <strong>{fmtMoney(mesas)}</strong>
      </div>
      <p className="cst-formula">(planilla mesas + bodega) ÷ (minutos × mesas) × 60</p>
      <div className="cst-result">
        <span>Costo por hora de cinchos</span>
        <strong>{fmtMoney(cinchosFromCategory ? labor.hourlyCinchos : cinchos)}</strong>
      </div>
      <p className="cst-formula">
        {cinchosFromCategory
          ? `Sale de la categoría CINCHOS (${labor.cinchosSource}); los campos de cinchos de aquí no lo cambian.`
          : "(planilla cinchos + bodega) ÷ minutos × 60"}
      </p>
      <div className="cst-actions">
        <button type="button" className="kfin-btn kfin-btn--good kfin-btn--lg" disabled={saving} onClick={save}>
          {saving ? "Guardando…" : "Guardar mano de obra"}
        </button>
      </div>
    </section>
  );
}
