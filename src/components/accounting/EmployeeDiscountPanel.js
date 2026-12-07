import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import {
  createDiscount,
  deleteDiscount,
  getDiscountReference,
  getDiscounts,
  updateDiscount,
} from "services/employeeDiscountService";
import {
  AREAS,
  CONCEPTS,
  ROLES,
  chargeLabel,
  dmy,
  downloadDiscountExcel,
  kioskLabel,
  quincenaIdOf,
  quincenaInfo,
  quincenaOf,
  round2,
  shiftQuincena,
} from "utils/employeeDiscountExport";
import { showError, showSuccess } from "utils/notificationHelper";

const STATUS = { DRAFT: "en conteo", CONTADO: "contado", REVISADO: "revisado" };
const money = (n) => `Q ${(Number(n) || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const countLink = (c) => `/admin/kiosk-inventory?location=${c.locationId}&count=${c.countId}`;
const filled = (v) => v !== "" && v != null && !Number.isNaN(Number(v));
const unitsText = (v) => (v == null || v === "" ? "" : Number(v).toLocaleString("es-GT", { maximumFractionDigits: 2 }));
const productText = (p) => (p.name.includes(p.code) ? p.name : `${p.name} (${p.code})`);
const fold = (text) =>
  String(text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const readPreparedBy = () => {
  try {
    return window.localStorage.getItem("kcd-prepared-by") || "";
  } catch {
    return "";
  }
};
const savePreparedBy = (value) => {
  try {
    window.localStorage.setItem("kcd-prepared-by", value);
  } catch {
    /* sin almacenamiento: dura hasta recargar */
  }
};

const emptyForm = (qid) => ({
  id: null,
  chargeId: qid,
  locationId: null,
  kioskName: "",
  role: "",
  employeeId: null,
  personName: "",
  concept: "",
  description: "",
  units: "",
  unitPrice: "",
  total: "",
  observations: "",
  countId: null,
});

function DiscountForm({ form, setForm, data, onClose, onSave, saving, qid }) {
  const kioskByLabel = useMemo(() => new Map((data?.kiosks || []).map((k) => [fold(kioskLabel(k.name)), k])), [data]);
  const kioskById = useMemo(() => new Map((data?.kiosks || []).map((k) => [k.locationId, k])), [data]);
  const staffByName = useMemo(() => new Map((data?.staff || []).map((s) => [fold(s.name), s])), [data]);
  const productByText = useMemo(() => new Map((data?.products || []).map((p) => [fold(productText(p)), p])), [data]);
  const computed = filled(form.units) && filled(form.unitPrice);
  const total = computed ? round2(Number(form.units) * Number(form.unitPrice)) : form.total;
  const chargeOptions = [-2, -1, 0, 1, 2].map((step) => shiftQuincena(qid, step));
  if (!chargeOptions.includes(form.chargeId)) chargeOptions.unshift(form.chargeId);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const setKiosk = (e) => {
    const text = e.target.value;
    const kiosk = kioskByLabel.get(fold(text.trim()));
    setForm((f) => ({
      ...f,
      kioskName: text,
      locationId: kiosk ? kiosk.locationId : null,
      personName: kiosk && !f.personName && kiosk.encargada ? kiosk.encargada : f.personName,
    }));
  };
  const setPerson = (e) => {
    const text = e.target.value;
    const employee = staffByName.get(fold(text.trim()));
    const kiosk = employee?.kioskLocationId ? kioskById.get(employee.kioskLocationId) : null;
    setForm((f) => ({
      ...f,
      personName: text,
      employeeId: employee ? employee.id : null,
      locationId: !f.kioskName && kiosk ? kiosk.locationId : f.locationId,
      kioskName: !f.kioskName && kiosk ? kioskLabel(kiosk.name) : f.kioskName,
    }));
  };
  const setDescription = (e) => {
    const text = e.target.value;
    const product = productByText.get(fold(text.trim()));
    setForm((f) => ({
      ...f,
      description: text,
      unitPrice: product && !filled(f.unitPrice) && product.price != null ? String(product.price) : f.unitPrice,
    }));
  };

  return (
    <Modal isOpen toggle={onClose} size="lg">
      <ModalHeader toggle={onClose}>{form.id ? "Editar descuento" : "Agregar descuento"}</ModalHeader>
      <ModalBody>
        <div className="kcd-form">
          <label>
            Quincena de cobro
            <Input type="select" bsSize="sm" value={form.chargeId} onChange={set("chargeId")}>
              {chargeOptions.map((id) => (
                <option key={id} value={id}>
                  {quincenaInfo(id).label}
                </option>
              ))}
            </Input>
          </label>
          <label>
            Nombre *
            <Input bsSize="sm" list="kcd-staff" value={form.personName} onChange={setPerson} placeholder="Busca al empleado" />
          </label>
          <label>
            Cargo *
            <Input type="select" bsSize="sm" value={form.role} onChange={set("role")}>
              <option value="">Elige el cargo…</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Input>
          </label>
          <label>
            Kiosco o área *
            <Input bsSize="sm" list="kcd-kiosks" value={form.kioskName} onChange={setKiosk} placeholder="Elige o escribe" />
          </label>
          <label className="span2">
            Concepto *
            <Input bsSize="sm" list="kcd-concepts" value={form.concept} onChange={set("concept")} placeholder="Elige de la lista o escribe otro" />
          </label>
          <label className="wide">
            Descripción (producto o empaque)
            <Input bsSize="sm" list="kcd-products" value={form.description} onChange={setDescription} placeholder="Opcional" />
          </label>
          <label>
            Unidades
            <Input type="number" bsSize="sm" step="1" value={form.units} onChange={set("units")} placeholder="Faltante +, sobrante −" />
          </label>
          <label>
            Precio unitario
            <Input type="number" bsSize="sm" min="0" step="0.01" value={form.unitPrice} onChange={set("unitPrice")} />
          </label>
          <label>
            Total *
            <Input
              type="number"
              bsSize="sm"
              step="0.01"
              value={total}
              readOnly={computed}
              onChange={set("total")}
              title={computed ? "Unidades × precio" : "Sin unidades, escribe el monto"}
            />
          </label>
          <label className="wide">
            Observaciones
            <Input type="textarea" rows={2} value={form.observations} onChange={set("observations")} placeholder="LIQ. DEL … AL …, número de boleta o factura, etc." />
          </label>
        </div>
        <datalist id="kcd-kiosks">
          {(data?.kiosks || []).map((k) => (
            <option key={k.locationId} value={kioskLabel(k.name)} />
          ))}
          {AREAS.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
        <datalist id="kcd-staff">
          {(data?.staff || []).map((s) => (
            <option key={s.id} value={s.name}>
              {[s.position, s.department].filter(Boolean).join(" · ")}
            </option>
          ))}
        </datalist>
        <datalist id="kcd-concepts">
          {CONCEPTS.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <datalist id="kcd-products">
          {(data?.products || []).map((p) => (
            <option key={p.id} value={productText(p)} />
          ))}
        </datalist>
      </ModalBody>
      <ModalFooter>
        <Button color="secondary" outline onClick={onClose} disabled={saving}>
          Cancelar
        </Button>
        <Button color="primary" onClick={() => onSave(total)} disabled={saving}>
          {saving ? "Guardando…" : "Guardar"}
        </Button>
      </ModalFooter>
    </Modal>
  );
}

/** Diferencias de los conteos cerrados en la quincena: solo para consultar al escribir los descuentos. */
function CountReference({ q, canEdit, onUse }) {
  const [ref, setRef] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    getDiscountReference(q.from, q.to)
      .then((r) => alive && setRef(r))
      .catch((error) => {
        showError(error.message);
        if (alive) setRef(null);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [q.from, q.to]);

  if (loading) {
    return (
      <div className="kcc-center">
        <Spinner color="primary" size="sm" /> <span className="kcd-loading">Revisando las diferencias de cada conteo…</span>
      </div>
    );
  }
  if (!ref) return null;

  return (
    <div className="kcd-ref">
      <p className="kcd-ref-note">
        Solo consulta: el sistema no cobra nada. Revisa los cruces (faltante de un color o talla que aparece como sobrante en otro) antes de escribir el descuento.
      </p>
      {ref.warnings.map((w) => (
        <p key={w} className="kcd-ref-warn">
          {w}
        </p>
      ))}
      {ref.pending.length > 0 && (
        <p className="kcd-ref-pending">
          <strong>Sin cerrar:</strong>{" "}
          {ref.pending.map((p, i) => (
            <span key={p.countId}>
              {i > 0 && ", "}
              <Link to={countLink(p)}>
                {kioskLabel(p.kiosk)} del {dmy(p.periodFrom)} al {dmy(p.periodTo)}
              </Link>{" "}
              ({STATUS[p.status] || p.status.toLowerCase()})
            </span>
          ))}
        </p>
      )}
      {ref.counts.length === 0 ? (
        <p className="kcd-ref-pending">No hay conteos cerrados entre el {dmy(q.from)} y el {dmy(q.to)}.</p>
      ) : (
        ref.counts.map((c) => {
          const diffs = ref.rows.filter((r) => r.countId === c.countId);
          return (
            <section key={c.countId} className="kcd-ref-count">
              <header>
                <strong>{kioskLabel(c.kiosk)}</strong>{" "}
                <Link to={countLink(c)}>
                  conteo del {dmy(c.periodFrom)} al {dmy(c.periodTo)}
                </Link>{" "}
                · cerrado {dmy(c.closedAt)}
                {c.closedBy ? ` por ${c.closedBy}` : ""}
              </header>
              {diffs.length === 0 ? (
                <p className="kcd-clean">Sin diferencias.</p>
              ) : (
                <div className="kcd-table-wrap">
                  <table className="kcd-table">
                    <tbody>
                      {diffs.map((d) => (
                        <tr key={d.key} className={d.units < 0 ? "surplus" : ""}>
                          <td className="kcd-kind">{d.units > 0 ? "Faltante" : "Sobrante"}</td>
                          <td>{d.description}</td>
                          <td className="num">{d.units}</td>
                          <td className="num">{money(d.unitPrice)}</td>
                          <td className="kcd-obs">{d.observation}</td>
                          <td className="kcd-actions">
                            {canEdit && (
                              <button type="button" className="kcc-link" onClick={() => onUse(c, d)}>
                                Usar
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}

/**
 * Descuentos a empleados por quincena de cobro (encargadas de kiosco y cualquier otro), escritos a mano por
 * contabilidad: por los cruces de mercadería el sistema no los calcula. Baja el Excel con el formato de contabilidad.
 */
export default function EmployeeDiscountPanel({ today }) {
  const [qid, setQid] = useState(() => quincenaOf(today));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [showReference, setShowReference] = useState(false);
  const [preparedBy, setPreparedBy] = useState(readPreparedBy);
  const q = useMemo(() => quincenaInfo(qid), [qid]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getDiscounts(q.year, q.month, q.half));
    } catch (error) {
      showError(error.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [q.year, q.month, q.half]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => {
    const words = fold(search).split(/\s+/).filter(Boolean);
    if (!words.length) return data?.rows || [];
    return (data?.rows || []).filter((r) => {
      const text = fold([kioskLabel(r.kioskName), r.role, r.personName, r.concept, r.description, r.observations].join(" "));
      return words.every((w) => text.includes(w));
    });
  }, [data, search]);
  const total = round2(rows.reduce((n, r) => n + Number(r.total || 0), 0));
  const people = new Set(rows.map((r) => r.personName)).size;
  const canEdit = Boolean(data?.canEdit);
  const preparedByText = preparedBy || data?.preparedBy || "";

  const save = async (computedTotal) => {
    const charge = quincenaInfo(form.chargeId);
    const kiosk = form.locationId ? (data.kiosks || []).find((k) => k.locationId === form.locationId) : null;
    const body = {
      chargeYear: charge.year,
      chargeMonth: charge.month,
      chargeHalf: charge.half,
      locationId: kiosk ? kiosk.locationId : null,
      kioskName: kiosk ? kiosk.name : form.kioskName,
      role: form.role,
      employeeId: form.employeeId,
      personName: form.personName,
      concept: form.concept,
      description: form.description,
      units: filled(form.units) ? Number(form.units) : null,
      unitPrice: filled(form.unitPrice) ? Number(form.unitPrice) : null,
      total: filled(computedTotal) ? Number(computedTotal) : null,
      observations: form.observations,
      countId: form.countId,
    };
    setSaving(true);
    try {
      const result = form.id ? await updateDiscount(form.id, body) : await createDiscount(body);
      if (form.chargeId === qid) setData(result);
      else await load();
      showSuccess(form.id ? "Descuento actualizado." : `Descuento guardado en ${charge.label}.`);
      setForm(null);
    } catch (error) {
      showError(error.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row) => {
    if (!window.confirm(`¿Borrar el descuento de ${row.personName} (${row.concept}, ${money(row.total)})?`)) return;
    try {
      setData(await deleteDiscount(row.id));
    } catch (error) {
      showError(error.message);
    }
  };

  const edit = (row) =>
    setForm({
      ...emptyForm(qid),
      ...row,
      chargeId: quincenaIdOf(row),
      kioskName: kioskLabel(row.kioskName),
      role: row.role || "",
      description: row.description || "",
      observations: row.observations || "",
      units: row.units ?? "",
      unitPrice: row.unitPrice ?? "",
      total: row.total ?? "",
    });

  const applyDiff = (count, diff) =>
    setForm({
      ...emptyForm(qid),
      locationId: count.locationId,
      kioskName: kioskLabel(count.kiosk),
      role: "Vendedora",
      personName: count.encargada || "",
      concept: diff.units > 0 ? (diff.packaging ? "Faltante empaque" : "Faltante mercaderia") : diff.packaging ? "Sobrante empaque" : "Sobrante de Mercaderia",
      description: diff.description,
      units: String(diff.units),
      unitPrice: diff.unitPrice != null ? String(diff.unitPrice) : "",
      observations: `LIQ. DEL ${dmy(count.periodFrom)} AL ${dmy(count.periodTo)}${diff.observation ? `. ${diff.observation}` : ""}`,
      countId: count.countId,
    });

  const download = () => {
    try {
      downloadDiscountExcel(rows, q, preparedByText);
    } catch (error) {
      showError(error.message || "No se pudo generar el Excel.");
    }
  };

  return (
    <>
      <div className="kch-bar">
        <div className="kch-step">
          <button type="button" className="kcc-icon-btn" aria-label="Quincena anterior" onClick={() => setQid(shiftQuincena(qid, -1))}>
            ‹
          </button>
          <div className="kcc-week-title">
            <strong>{q.label}</strong>
            <small>Cobro del {q.short}</small>
          </div>
          <button type="button" className="kcc-icon-btn" aria-label="Quincena siguiente" onClick={() => setQid(shiftQuincena(qid, 1))}>
            ›
          </button>
          {qid !== quincenaOf(today) && (
            <button type="button" className="kcc-link" onClick={() => setQid(quincenaOf(today))}>
              Quincena actual
            </button>
          )}
        </div>
        <label className="kcd-check">
          Elaborado por
          <Input
            bsSize="sm"
            value={preparedByText}
            onChange={(e) => {
              setPreparedBy(e.target.value);
              savePreparedBy(e.target.value);
            }}
          />
        </label>
        <div className="kch-download">
          {canEdit && (
            <Button color="primary" size="sm" onClick={() => setForm(emptyForm(qid))} disabled={loading || !data}>
              Agregar descuento
            </Button>
          )}{" "}
          <Button color="primary" outline size="sm" disabled={loading || !rows.length} onClick={download}>
            Descargar Excel
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="kcc-center">
          <Spinner color="primary" />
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
              <strong>{rows.length}</strong>
              <span>descuentos</span>
            </div>
            <div>
              <strong>{people}</strong>
              <span>empleados</span>
            </div>
            <div>
              <strong>{money(total)}</strong>
              <span>total a descontar</span>
            </div>
          </div>

          {(data.rows || []).length > 0 && (
            <div className="kcd-search">
              <Input bsSize="sm" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre, kiosco, cargo o concepto" aria-label="Buscar descuentos" />
              {search && <small>El Excel baja solo lo que se ve.</small>}
            </div>
          )}

          {rows.length === 0 ? (
            <div className="kcc-empty">
              <h5>{search ? "Ningún descuento coincide con la búsqueda" : `Sin descuentos en ${q.label}`}</h5>
              {!search && <p>{canEdit ? "Usa «Agregar descuento» para escribirlos." : "Contabilidad aún no ha escrito descuentos para esta quincena."}</p>}
            </div>
          ) : (
            <div className="kcd-table-wrap kcd-kiosk">
              <table className="kcd-table">
                <thead>
                  <tr>
                    <th>Kiosco / área</th>
                    <th>Cargo</th>
                    <th>Nombre</th>
                    <th>Concepto</th>
                    <th>Descripción</th>
                    <th className="num">Unidades</th>
                    <th className="num">Precio</th>
                    <th className="num">Total</th>
                    <th>Observaciones</th>
                    {canEdit && <th aria-label="Acciones" />}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className={Number(r.total) < 0 ? "surplus" : ""}>
                      <td>{kioskLabel(r.kioskName)}</td>
                      <td>{r.role}</td>
                      <td>{r.personName}</td>
                      <td>{r.concept}</td>
                      <td>{r.description}</td>
                      <td className="num">{unitsText(r.units)}</td>
                      <td className="num">{r.unitPrice != null ? money(r.unitPrice) : ""}</td>
                      <td className="num">
                        <strong>{money(r.total)}</strong>
                      </td>
                      <td className="kcd-obs">
                        {r.observations}
                        {quincenaIdOf(r) !== qid && <small> · cobro {chargeLabel(r.chargeMonth, r.chargeHalf)}</small>}
                      </td>
                      {canEdit && (
                        <td className="kcd-actions">
                          <button type="button" className="kcc-link" onClick={() => edit(r)}>
                            Editar
                          </button>
                          <button type="button" className="kcc-link kcd-danger" onClick={() => remove(r)}>
                            Borrar
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={7}>Total general</td>
                    <td className="num">
                      <strong>{money(total)}</strong>
                    </td>
                    <td colSpan={canEdit ? 2 : 1} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div className="kcd-ref-toggle">
            <button type="button" className="kcc-link" aria-expanded={showReference} onClick={() => setShowReference((v) => !v)}>
              {showReference ? "▾" : "▸"} Consultar diferencias de los conteos cerrados en esta quincena
            </button>
          </div>
          {showReference && <CountReference q={q} canEdit={canEdit} onUse={applyDiff} />}
        </>
      )}

      {form && <DiscountForm form={form} setForm={setForm} data={data} qid={qid} saving={saving} onClose={() => setForm(null)} onSave={save} />}
    </>
  );
}
