import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Input, Spinner } from "reactstrap";
import { getCountDiscounts } from "services/kioskCountCalendarService";
import {
  ROLES,
  buildDiscountModel,
  dmy,
  downloadDiscountExcel,
  kioskLabel,
  quincenaInfo,
  quincenaOf,
  shiftQuincena,
} from "utils/kioskCountDiscountExport";
import { showError } from "utils/notificationHelper";

const STATUS = { DRAFT: "en conteo", CONTADO: "contado", REVISADO: "revisado" };
const money = (n) => `Q ${(Number(n) || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const countLink = (c) => `/admin/kiosk-inventory?location=${c.locationId}&count=${c.countId}`;

/* Lo que contabilidad ajusta (persona, cargo, filas quitadas, precios) se recuerda en este navegador por quincena. */
const prefsKey = (qid) => `kcd-prefs:${qid}`;
const readJson = (key, fallback) => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};
const writeJson = (key, value) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin almacenamiento: los ajustes duran hasta recargar */
  }
};

function KioskBlock({ group, onPerson, onRole, onToggle, onPrice, staffListId }) {
  return (
    <section className="kcd-kiosk">
      <header className="kcd-kiosk-head">
        <div>
          <h5>{group.kiosk}</h5>
          {group.counts.map((c) => (
            <small key={c.countId}>
              <Link to={countLink(c)}>
                Conteo del {dmy(c.periodFrom)} al {dmy(c.periodTo)}
              </Link>{" "}
              · cerrado {dmy(c.closedAt)}
              {c.closedBy ? ` por ${c.closedBy}` : ""}
            </small>
          ))}
        </div>
        <div className="kcd-who">
          <label>
            Nombre
            <Input bsSize="sm" list={staffListId} value={group.person} placeholder={group.encargada || "Nombre"} onChange={(e) => onPerson(group.locationId, e.target.value)} />
          </label>
          <label>
            Cargo
            <Input type="select" bsSize="sm" value={group.role} onChange={(e) => onRole(group.locationId, e.target.value)}>
              {ROLES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Input>
          </label>
          <div className="kcd-total">
            <span>Descuento</span>
            <strong>{money(group.total)}</strong>
          </div>
        </div>
      </header>
      {group.rows.length === 0 ? (
        <p className="kcd-clean">Conteo sin diferencias: no hay descuento.</p>
      ) : (
        <div className="kcd-table-wrap">
          <table className="kcd-table">
            <thead>
              <tr>
                <th aria-label="Incluir" />
                <th>Concepto</th>
                <th>Descripción</th>
                <th className="num">Unidades</th>
                <th className="num">Precio unitario</th>
                <th className="num">Total</th>
                <th>Observaciones</th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map((row) => (
                <tr key={row.key} className={`${row.included ? "" : "off"} ${row.units < 0 ? "surplus" : ""}`}>
                  <td>
                    <input type="checkbox" checked={row.included} aria-label={`Incluir ${row.description}`} onChange={() => onToggle(row.key)} />
                  </td>
                  <td>{row.concept}</td>
                  <td>{row.description}</td>
                  <td className="num">{row.units}</td>
                  <td className="num">
                    <Input
                      type="number"
                      bsSize="sm"
                      min="0"
                      step="0.01"
                      className="kcd-price"
                      value={row.price}
                      aria-label={`Precio de ${row.description}`}
                      onChange={(e) => onPrice(row.key, e.target.value)}
                    />
                  </td>
                  <td className="num">{money(row.total)}</td>
                  <td className="kcd-obs">{row.observationText}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/**
 * Descuentos a encargadas por las diferencias del conteo físico: conteos cerrados en la quincena, cada producto con
 * diferencia es una fila. Baja el Excel «Reporte de Descuentos en Kioscos» con el formato de contabilidad.
 */
export default function KioskCountDiscountTab({ today, supervisorId, kiosks }) {
  const [qid, setQid] = useState(() => quincenaOf(today));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState(() => readJson(prefsKey(quincenaOf(today)), {}));
  const [withSurplus, setWithSurplus] = useState(() => readJson("kcd-surplus", true));
  const q = useMemo(() => quincenaInfo(qid), [qid]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getCountDiscounts(q.from, q.to));
    } catch (error) {
      showError(error.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [q.from, q.to]);

  useEffect(() => {
    load();
  }, [load]);

  const goTo = (next) => {
    setQid(next);
    setPrefs(readJson(prefsKey(next), {}));
  };

  const update = (change) =>
    setPrefs((prev) => {
      const next = change(prev);
      writeJson(prefsKey(qid), next);
      return next;
    });
  const setPerson = (locationId, name) => update((p) => ({ ...p, people: { ...(p.people || {}), [locationId]: name } }));
  const setRole = (locationId, role) => update((p) => ({ ...p, roles: { ...(p.roles || {}), [locationId]: role } }));
  const toggleRow = (key) =>
    update((p) => {
      const off = new Set(p.off || []);
      if (off.has(key)) off.delete(key);
      else off.add(key);
      return { ...p, off: [...off] };
    });
  const setPrice = (key, value) => update((p) => ({ ...p, prices: { ...(p.prices || {}), [key]: value === "" ? 0 : Number(value) } }));
  const toggleSurplus = () => {
    setWithSurplus((v) => {
      writeJson("kcd-surplus", !v);
      return !v;
    });
  };
  const resetAdjustments = () => {
    update(() => ({}));
  };

  const kioskIds = useMemo(
    () => (supervisorId ? new Set((kiosks || []).filter((k) => k.supervisorUserId === supervisorId).map((k) => k.locationId)) : null),
    [supervisorId, kiosks]
  );
  const model = useMemo(() => buildDiscountModel(data, { ...prefs, withSurplus }, { kioskIds }), [data, prefs, withSurplus, kioskIds]);
  const pending = (data?.pending || []).filter((p) => !kioskIds || kioskIds.has(p.locationId));
  const hasAdjustments = Object.keys(prefs).some((k) => Object.keys(prefs[k] || {}).length > 0);

  const download = () => {
    try {
      downloadDiscountExcel(model, q, data?.preparedBy);
    } catch (error) {
      showError(error.message || "No se pudo generar el Excel.");
    }
  };

  return (
    <>
      <div className="kch-bar">
        <div className="kch-step">
          <button type="button" className="kcc-icon-btn" aria-label="Quincena anterior" onClick={() => goTo(shiftQuincena(qid, -1))}>
            ‹
          </button>
          <div className="kcc-week-title">
            <strong>{q.label}</strong>
            <small>Conteos cerrados del {q.short}</small>
          </div>
          <button type="button" className="kcc-icon-btn" aria-label="Quincena siguiente" onClick={() => goTo(shiftQuincena(qid, 1))}>
            ›
          </button>
          {qid !== quincenaOf(today) && (
            <button type="button" className="kcc-link" onClick={() => goTo(quincenaOf(today))}>
              Quincena actual
            </button>
          )}
        </div>
        <label className="kcd-check">
          <input type="checkbox" checked={withSurplus} onChange={toggleSurplus} /> Incluir sobrantes (restan)
        </label>
        {hasAdjustments && (
          <button type="button" className="kcc-link" onClick={resetAdjustments}>
            Deshacer ajustes
          </button>
        )}
        <Button color="primary" size="sm" className="kch-download" disabled={loading || !model.rowCount} onClick={download}>
          Descargar Excel
        </Button>
      </div>

      {loading ? (
        <div className="kcc-center">
          <Spinner color="primary" />
          <p className="kcd-loading">Revisando las diferencias de cada conteo…</p>
        </div>
      ) : !data ? (
        <div className="kcc-empty">
          <h5>No se pudieron cargar los descuentos</h5>
          <Button color="primary" outline onClick={load}>
            Reintentar
          </Button>
        </div>
      ) : (
        <>
          <div className="kcc-stats">
            <div>
              <strong>{model.groups.length}</strong>
              <span>kioscos con conteo cerrado</span>
            </div>
            <div>
              <strong>{model.rowCount}</strong>
              <span>filas de descuento</span>
            </div>
            <div>
              <strong>{money(model.total)}</strong>
              <span>total a descontar</span>
            </div>
          </div>

          {(data.warnings || []).length > 0 && (
            <div className="kcc-alert kcc-alert-warn" role="alert">
              <strong>Revisa esto:</strong>
              <ul>
                {data.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {pending.length > 0 && (
            <div className="kcc-alert kcc-alert-info">
              <strong>Conteos sin cerrar</strong> (entran en la quincena en que contabilidad los cierre):{" "}
              {pending.map((p, i) => (
                <span key={p.countId}>
                  {i > 0 && ", "}
                  <Link to={countLink(p)}>
                    {kioskLabel(p.kiosk)} del {dmy(p.periodFrom)} al {dmy(p.periodTo)}
                  </Link>{" "}
                  ({STATUS[p.status] || p.status.toLowerCase()})
                </span>
              ))}
              .
            </div>
          )}

          {model.groups.length === 0 ? (
            <div className="kcc-empty">
              <h5>No hay conteos cerrados en esta quincena</h5>
              <p>Los descuentos salen de los conteos físicos que contabilidad cierra entre el {dmy(q.from)} y el {dmy(q.to)}.</p>
            </div>
          ) : (
            <div className="kcd-list">
              <datalist id="kcd-staff">
                {(data.staff || []).map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.position}
                  </option>
                ))}
              </datalist>
              {model.groups.map((g) => (
                <KioskBlock
                  key={g.locationId}
                  group={g}
                  staffListId="kcd-staff"
                  onPerson={setPerson}
                  onRole={setRole}
                  onToggle={toggleRow}
                  onPrice={setPrice}
                />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
