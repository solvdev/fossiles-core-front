import React, { useCallback, useEffect, useState } from "react";
import { Spinner } from "reactstrap";
import { deleteCostVersion, getCostVersions, saveCostVersion } from "services/productCostingService";
import { fmtDateEs, fmtMoney } from "utils/financeFormat";

const todayIso = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Versiones de costo con fecha. Las ventas de un día usan la versión de fecha más reciente que no sea posterior;
 * las ventas anteriores a la primera versión usan la primera.
 */
export default function CostingVersionsTab({ settings, changed, onSaved, notify }) {
  const [versions, setVersions] = useState(null);
  const [effectiveFrom, setEffectiveFrom] = useState(todayIso());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setVersions(await getCostVersions());
    } catch (e) {
      notify(e.message, "danger");
      setVersions([]);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const v = await saveCostVersion({ effectiveFrom, note: note.trim() || null });
      notify(
        `Versión guardada desde ${fmtDateEs(v.effectiveFrom)} con ${v.productsCount} productos. ` +
          "Finanzas kioscos y el dashboard ya calculan el costo de lo vendido con ella."
      );
      setNote("");
      load();
      onSaved();
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (v) => {
    const ok = window.confirm(
      `¿Borrar la versión desde ${fmtDateEs(v.effectiveFrom)}? Las ventas de esas fechas pasarán a usar la versión anterior (o la primera). No se puede deshacer.`
    );
    if (!ok) return;
    try {
      await deleteCostVersion(v.id);
      notify("Versión borrada.");
      load();
      onSaved();
    } catch (e) {
      notify(e.message, "danger");
    }
  };

  const currentId = settings.currentVersion?.id;
  const isFirst = versions && versions.length === 0;

  return (
    <div className="cst-grid">
      <section className="kfin-card" aria-label="Guardar versión">
        <header className="kfin-card-head">
          <div>
            <h5 className="kfin-card-title">Guardar los costos actuales</h5>
            <div className="kfin-card-sub">
              Congela el costo de todos los productos desde la fecha que elijas. Así los meses pasados no cambian cuando
              ajustes costos después.
            </div>
          </div>
        </header>
        <div className="cst-form-row">
          <div className="cst-field">
            <label htmlFor="cst-vfrom">Vigente desde</label>
            <input
              id="cst-vfrom"
              type="date"
              className="cst-input"
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
            />
          </div>
          <div className="cst-field">
            <label htmlFor="cst-vnote">Nota (opcional)</label>
            <input
              id="cst-vnote"
              className="cst-input"
              maxLength={255}
              placeholder="Ej.: subió el cuero de Pielsa"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <ul className="cst-formula pl-3">
          <li>
            Cuero {fmtMoney(settings.leatherAverage)} /pie² · cuero de cinchos {fmtMoney(settings.cinchoLeatherAverage)} /pie² · hora de mesas {fmtMoney(settings.labor.hourlyMesas)} · hora de
            cinchos {fmtMoney(settings.labor.hourlyCinchos)}.
          </li>
          <li>{changed} productos cambian respecto a la versión vigente.</li>
          {isFirst ? (
            <li>
              Es la primera: también se usará para todas las ventas anteriores a esa fecha (desde que hay detalle por producto
              en el POS).
            </li>
          ) : null}
        </ul>
        <div className="cst-actions">
          <button type="button" className="kfin-btn kfin-btn--good kfin-btn--lg" disabled={saving || !effectiveFrom} onClick={save}>
            {saving ? "Guardando…" : "Guardar versión"}
          </button>
        </div>
      </section>

      <section className="kfin-card" aria-label="Versiones guardadas">
        <header className="kfin-card-head">
          <div>
            <h5 className="kfin-card-title">Versiones guardadas</h5>
            <div className="kfin-card-sub">Cada venta usa la versión vigente en su fecha.</div>
          </div>
        </header>
        {!versions ? (
          <div className="text-center py-4">
            <Spinner size="sm" />
          </div>
        ) : versions.length === 0 ? (
          <p className="kfin-muted mb-0">Todavía no hay versiones. Finanzas sigue con el % estimado.</p>
        ) : (
          <ul className="cst-versions">
            {versions.map((v) => (
              <li key={v.id}>
                <div>
                  <span className="cst-version-date">Desde {fmtDateEs(v.effectiveFrom)}</span>
                  {v.id === currentId ? <span className="cst-current">Vigente</span> : null}
                  <div className="cst-version-meta">
                    {v.productsCount} productos · cuero {fmtMoney(v.leatherPrice)} · cinchos {fmtMoney(v.cinchoLeatherPrice ?? v.leatherPrice)} · hora mesas {fmtMoney(v.hourlyMesas)} ·
                    hora cinchos {fmtMoney(v.hourlyCinchos)}
                  </div>
                  <div className="cst-version-meta">
                    {v.note ? `${v.note} · ` : ""}
                    guardada {v.createdAt ? new Date(v.createdAt).toLocaleString("es-GT") : ""}
                    {v.createdBy ? ` por ${v.createdBy}` : ""}
                  </div>
                </div>
                <button type="button" className="kfin-btn" onClick={() => remove(v)}>
                  Borrar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
