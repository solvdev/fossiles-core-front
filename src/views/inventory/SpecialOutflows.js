import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Input,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Spinner,
  Table,
} from "reactstrap";
import * as XLSX from "xlsx-js-style";
import {
  createSpecialOutflow,
  getSpecialOutflowOptions,
  getSpecialOutflows,
  returnSpecialOutflow,
} from "services/specialOutflowService";
import { formatDateTimeGt, getMonthStartYmdGuatemala, getTodayYmdGuatemala } from "utils/dateTimeHelper";
import { showError, showSuccess } from "utils/notificationHelper";
import "./SpecialOutflows.css";

const money = (n) =>
  `Q ${Number(n || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = (n) => {
  const v = Number(n || 0);
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
};
const cost = (row, pieces) => (row.unitCost == null ? null : Number(row.unitCost) * Number(pieces));
const pendingOf = (row) => (row.returnable ? Number(row.quantity) - Number(row.returnedQuantity || 0) : 0);
const statusOf = (row) => (!row.returnable ? "DEFINITIVA" : pendingOf(row) > 0 ? "PENDIENTE" : "REGRESO");
const stockKey = (s) => `${s.productId}|${s.colorId ?? ""}`;
const emptyForm = { warehouse: "PT", stockKey: "", sizeLabel: "", quantity: "1", reason: "", takenBy: "", note: "", returnable: false };

/**
 * Inventarios › Salidas especiales: producto que sale de Bodega PT o Devoluciones sin ser envío ni venta (gerencia,
 * regalo, muestra, fotos, dañado). Descarga la existencia al registrar y deja su movimiento en el kardex; lo que
 * regresa se reingresa desde la misma salida.
 */
function SpecialOutflows() {
  const [range, setRange] = useState({ from: getMonthStartYmdGuatemala(), to: getTodayYmdGuatemala() });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState({ warehouse: "", reason: "", status: "", text: "" });

  const [options, setOptions] = useState(null);
  const [form, setForm] = useState(null);
  const [productSearch, setProductSearch] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [returning, setReturning] = useState(null);
  const [returnForm, setReturnForm] = useState({ quantity: "", note: "" });
  const [returnError, setReturnError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getSpecialOutflows(range.from, range.to));
    } catch (error) {
      showError(error.message);
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to]);

  useEffect(() => {
    load();
  }, [load]);

  const reasons = useMemo(() => data?.reasons || [], [data]);
  const rows = useMemo(() => {
    const text = filters.text.trim().toLowerCase();
    return (data?.rows || []).filter((r) => {
      if (filters.warehouse && r.warehouse !== filters.warehouse) return false;
      if (filters.reason && r.reason !== filters.reason) return false;
      if (filters.status && statusOf(r) !== filters.status) return false;
      if (!text) return true;
      return [r.number, r.productCode, r.productName, r.colorName, r.takenBy, r.note]
        .some((v) => String(v || "").toLowerCase().includes(text));
    });
  }, [data, filters]);

  const summary = useMemo(() => {
    const all = data?.rows || [];
    const sum = (list, fn) => list.reduce((acc, r) => acc + fn(r), 0);
    const definitive = all.filter((r) => !r.returnable);
    const byReason = reasons
      .map((reason) => {
        const list = all.filter((r) => r.reason === reason.code);
        return { ...reason, count: list.length, pieces: sum(list, (r) => Number(r.quantity)), value: sum(list, (r) => cost(r, r.quantity) || 0) };
      })
      .filter((r) => r.count > 0);
    const people = {};
    all.forEach((r) => {
      const key = (r.takenBy || "").trim();
      const p = people[key.toLowerCase()] || (people[key.toLowerCase()] = { name: key, pieces: 0, pending: 0, value: 0 });
      p.pieces += Number(r.quantity);
      p.pending += pendingOf(r);
      p.value += cost(r, r.quantity) || 0;
    });
    return {
      count: all.length,
      pieces: sum(all, (r) => Number(r.quantity)),
      definitivePieces: sum(definitive, (r) => Number(r.quantity)),
      definitiveValue: sum(definitive, (r) => cost(r, r.quantity) || 0),
      pendingPieces: sum(all, pendingOf),
      pendingValue: sum(all, (r) => cost(r, pendingOf(r)) || 0),
      withoutCost: all.filter((r) => r.unitCost == null).length,
      byReason,
      byPerson: Object.values(people).sort((a, b) => b.value - a.value || b.pieces - a.pieces),
    };
  }, [data, reasons]);

  // ------------------------------------------------------------------ Nueva salida

  const openNew = async () => {
    setFormError("");
    setProductSearch("");
    setForm({ ...emptyForm });
    try {
      setOptions(await getSpecialOutflowOptions());
    } catch (error) {
      setForm(null);
      showError(error.message);
    }
  };

  const stockList = useMemo(() => {
    const text = productSearch.trim().toLowerCase();
    const list = options?.stock || [];
    if (!text) return list;
    return list.filter((s) => `${s.productCode} ${s.productName} ${s.colorName || ""}`.toLowerCase().includes(text));
  }, [options, productSearch]);

  const selected = useMemo(
    () => (form ? (options?.stock || []).find((s) => stockKey(s) === form.stockKey) : null) || null,
    [options, form]
  );
  const reason = useMemo(() => (form ? reasons.find((r) => r.code === form.reason) : null) || null, [reasons, form]);
  const sizes = useMemo(() => {
    if (!selected || !form) return [];
    return Object.entries((form.warehouse === "PT" ? selected.ptSizes : selected.returnsSizes) || {});
  }, [selected, form]);
  const hasSizes = Boolean(
    selected && (Object.keys(selected.ptSizes || {}).length || Object.keys(selected.returnsSizes || {}).length)
  );
  const available = useMemo(() => {
    if (!selected || !form) return 0;
    if (hasSizes) return Number((sizes.find(([size]) => size === form.sizeLabel) || [])[1] || 0);
    return Number(form.warehouse === "PT" ? selected.ptQuantity : selected.returnsQuantity) || 0;
  }, [selected, form, sizes, hasSizes]);

  const setField = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));
  const changeReason = (code) => {
    const next = reasons.find((r) => r.code === code);
    setForm((prev) => ({
      ...prev,
      reason: code,
      returnable: Boolean(next?.returnable) && code !== "OTRO",
    }));
  };

  const save = async () => {
    const pieces = Number(form.quantity);
    if (!selected) return setFormError("Elija el producto de la salida.");
    if (hasSizes && !form.sizeLabel) return setFormError("Elija la talla que sale.");
    if (!Number.isInteger(pieces) || pieces <= 0) return setFormError("La cantidad debe ser un número entero mayor que cero.");
    if (pieces > available) {
      const where = form.warehouse === "PT" ? options.ptName : options.returnsName;
      return setFormError(`En ${where} solo hay ${qty(available)} de ${selected.productCode} ${selected.colorName || ""}.`);
    }
    if (!reason) return setFormError("Elija el motivo de la salida.");
    if (!form.takenBy.trim()) return setFormError("Escriba quién tomó la pieza.");
    if (reason.noteRequired && !form.note.trim()) return setFormError(`Con el motivo «${reason.label}» la nota es obligatoria.`);
    setSaving(true);
    setFormError("");
    try {
      const created = await createSpecialOutflow({
        warehouse: form.warehouse,
        productId: selected.productId,
        colorId: selected.colorId,
        sizeLabel: hasSizes ? form.sizeLabel : null,
        quantity: pieces,
        reason: reason.code,
        takenBy: form.takenBy.trim(),
        note: form.note.trim() || null,
        returnable: reason.returnable && form.returnable,
      });
      showSuccess(`${created.number} registrada: ${qty(created.quantity)} × ${created.productCode} descargada de ${created.warehouseName}.`);
      setForm(null);
      load();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  // ------------------------------------------------------------------ Regresó

  const openReturn = (row) => {
    setReturning(row);
    setReturnForm({ quantity: String(pendingOf(row)), note: "" });
    setReturnError("");
  };

  const saveReturn = async () => {
    const pieces = Number(returnForm.quantity);
    const pending = pendingOf(returning);
    if (!Number.isInteger(pieces) || pieces <= 0 || pieces > pending) {
      setReturnError(`Escriba una cantidad entre 1 y ${qty(pending)}.`);
      return;
    }
    setSaving(true);
    setReturnError("");
    try {
      await returnSpecialOutflow(returning.id, pieces, returnForm.note.trim() || null);
      showSuccess(`${qty(pieces)} × ${returning.productCode} reingresada a ${returning.warehouseName}.`);
      setReturning(null);
      load();
    } catch (error) {
      setReturnError(error.message);
    } finally {
      setSaving(false);
    }
  };

  // ------------------------------------------------------------------ Excel

  const exportExcel = () => {
    if (!rows.length) {
      showError("No hay salidas para exportar con esos filtros.");
      return;
    }
    const sheet = rows.map((r) => ({
      Número: r.number,
      Fecha: formatDateTimeGt(r.date),
      Bodega: r.warehouseName,
      Código: r.productCode,
      Producto: r.productName,
      Color: r.colorName || "",
      Talla: r.sizeLabel || "",
      Cantidad: Number(r.quantity),
      "Regresó": Number(r.returnedQuantity || 0),
      "Pendiente de regresar": pendingOf(r),
      "Costo unitario": r.unitCost == null ? "" : Number(r.unitCost),
      "Valor al costo": r.unitCost == null ? "" : cost(r, r.quantity),
      Motivo: r.reasonLabel,
      "Quién la tomó": r.takenBy,
      Nota: r.note || "",
      Estado: { DEFINITIVA: "Salida definitiva", PENDIENTE: "Pendiente de regresar", REGRESO: "Regresó" }[statusOf(r)],
      Registró: r.createdBy || "",
    }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(sheet), "Salidas especiales");
    XLSX.writeFile(book, `salidas-especiales-${range.from}-a-${range.to}.xlsx`);
  };

  const statusCell = (row) => {
    const status = statusOf(row);
    if (status === "DEFINITIVA") return <span className="so-muted">Salida definitiva</span>;
    if (status === "REGRESO") return <span className="so-ok">Regresó</span>;
    return <span className="so-out">Pendiente: {qty(pendingOf(row))} de {qty(row.quantity)}</span>;
  };

  return (
    <div className="content">
      <Card>
        <CardHeader>
          <CardTitle tag="h4">Salidas especiales de Bodega PT y Devoluciones</CardTitle>
          <p className="so-muted mb-0">
            Producto que sale de bodega sin ser envío ni venta. Cada salida descarga la existencia en el momento y queda
            en el kardex como salida especial, no como ajuste. «Regresó» reingresa la pieza a la misma bodega.
          </p>
        </CardHeader>
        <CardBody>
          <div className="so-cards">
            <div className="so-card">
              <small>Salidas del periodo</small>
              <b>{summary.count}</b>
              <span>{qty(summary.pieces)} piezas</span>
            </div>
            <div className="so-card">
              <small>Salida definitiva</small>
              <b>{money(summary.definitiveValue)}</b>
              <span>{qty(summary.definitivePieces)} piezas al costo</span>
            </div>
            <div className="so-card">
              <small>Pendiente de regresar</small>
              <b className={summary.pendingPieces ? "so-out" : ""}>{qty(summary.pendingPieces)}</b>
              <span>{money(summary.pendingValue)} al costo</span>
            </div>
            {summary.withoutCost > 0 && (
              <div className="so-card">
                <small>Sin costo</small>
                <b>{summary.withoutCost}</b>
                <span>salidas de productos sin costear: no suman valor</span>
              </div>
            )}
          </div>

          <div className="so-filters">
            <div>
              <label htmlFor="so-from">Desde</label>
              <Input id="so-from" type="date" value={range.from} max={range.to}
                onChange={(e) => e.target.value && setRange((prev) => ({ ...prev, from: e.target.value }))} />
            </div>
            <div>
              <label htmlFor="so-to">Hasta</label>
              <Input id="so-to" type="date" value={range.to} min={range.from}
                onChange={(e) => e.target.value && setRange((prev) => ({ ...prev, to: e.target.value }))} />
            </div>
            <div>
              <label htmlFor="so-wh">Bodega</label>
              <Input id="so-wh" type="select" value={filters.warehouse}
                onChange={(e) => setFilters((prev) => ({ ...prev, warehouse: e.target.value }))}>
                <option value="">Todas</option>
                <option value="PT">Bodega PT</option>
                <option value="DEV">Devoluciones</option>
              </Input>
            </div>
            <div>
              <label htmlFor="so-reason">Motivo</label>
              <Input id="so-reason" type="select" value={filters.reason}
                onChange={(e) => setFilters((prev) => ({ ...prev, reason: e.target.value }))}>
                <option value="">Todos</option>
                {reasons.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
              </Input>
            </div>
            <div>
              <label htmlFor="so-status">Estado</label>
              <Input id="so-status" type="select" value={filters.status}
                onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}>
                <option value="">Todos</option>
                <option value="PENDIENTE">Pendiente de regresar</option>
                <option value="REGRESO">Regresó</option>
                <option value="DEFINITIVA">Salida definitiva</option>
              </Input>
            </div>
            <div className="so-grow">
              <label htmlFor="so-text">Buscar</label>
              <Input id="so-text" value={filters.text} placeholder="Producto, persona o número"
                onChange={(e) => setFilters((prev) => ({ ...prev, text: e.target.value }))} />
            </div>
            <div className="so-actions">
              <Button color="secondary" outline onClick={exportExcel}>Excel</Button>
              {data?.canCreate && <Button color="info" onClick={openNew}>+ Nueva salida</Button>}
            </div>
          </div>

          {loading && !data ? (
            <div className="text-center py-4"><Spinner /></div>
          ) : (
            <Table responsive size="sm">
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Fecha</th>
                  <th>Bodega</th>
                  <th>Producto</th>
                  <th className="text-right">Cant.</th>
                  <th className="text-right">Valor costo</th>
                  <th>Motivo</th>
                  <th>Quién la tomó</th>
                  <th>Registró</th>
                  <th>Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td colSpan={11} className="text-center so-muted py-4">No hay salidas especiales con esos filtros.</td></tr>
                )}
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.number}</strong></td>
                    <td>{formatDateTimeGt(r.date)}</td>
                    <td>{r.warehouseName}</td>
                    <td>
                      <strong>{r.productCode}</strong> {r.productName}
                      <div className="so-muted">{[r.colorName, r.sizeLabel ? `talla ${r.sizeLabel}` : null].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td className="text-right">{qty(r.quantity)}</td>
                    <td className="text-right">{r.unitCost == null ? <span className="so-muted">Sin costo</span> : money(cost(r, r.quantity))}</td>
                    <td>
                      <span className={`so-pill ${r.reason}`}>{r.reasonLabel}</span>
                      {r.note && <div className="so-muted">{r.note}</div>}
                    </td>
                    <td>{r.takenBy}</td>
                    <td className="so-muted">{r.createdBy}</td>
                    <td>{statusCell(r)}</td>
                    <td>
                      {data?.canCreate && statusOf(r) === "PENDIENTE" && (
                        <Button size="sm" color="info" outline onClick={() => openReturn(r)}>Regresó</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}

          {summary.count > 0 && (
            <div className="so-summary">
              <div>
                <h5>Por motivo</h5>
                <Table responsive size="sm">
                  <thead><tr><th>Motivo</th><th className="text-right">Salidas</th><th className="text-right">Piezas</th><th className="text-right">Valor costo</th></tr></thead>
                  <tbody>
                    {summary.byReason.map((r) => (
                      <tr key={r.code}>
                        <td><span className={`so-pill ${r.code}`}>{r.label}</span></td>
                        <td className="text-right">{r.count}</td>
                        <td className="text-right">{qty(r.pieces)}</td>
                        <td className="text-right">{money(r.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
              <div>
                <h5>Por persona</h5>
                <Table responsive size="sm">
                  <thead><tr><th>Quién la tomó</th><th className="text-right">Piezas</th><th className="text-right">Pendientes de regresar</th><th className="text-right">Valor costo</th></tr></thead>
                  <tbody>
                    {summary.byPerson.map((p) => (
                      <tr key={p.name}>
                        <td>{p.name}</td>
                        <td className="text-right">{qty(p.pieces)}</td>
                        <td className="text-right">{p.pending ? <span className="so-out">{qty(p.pending)}</span> : "0"}</td>
                        <td className="text-right">{money(p.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Modal isOpen={Boolean(form)} toggle={saving ? undefined : () => setForm(null)}>
        <ModalHeader toggle={saving ? undefined : () => setForm(null)}>Nueva salida especial</ModalHeader>
        <ModalBody>
          {!options || !form ? (
            <div className="text-center py-3"><Spinner /></div>
          ) : (
            <>
              <div className="so-form">
                <div>
                  <label htmlFor="so-f-wh">Sale de</label>
                  <Input id="so-f-wh" type="select" value={form.warehouse}
                    onChange={(e) => setForm((prev) => ({ ...prev, warehouse: e.target.value, sizeLabel: "" }))}>
                    <option value="PT">{options.ptName}</option>
                    <option value="DEV">{options.returnsName}</option>
                  </Input>
                </div>
                <div>
                  <label htmlFor="so-f-qty">Cantidad</label>
                  <Input id="so-f-qty" type="number" min="1" step="1" value={form.quantity}
                    onChange={(e) => setField("quantity", e.target.value)} />
                </div>
                <div className="so-full">
                  <label htmlFor="so-f-search">Producto y color</label>
                  <Input id="so-f-search" className="mb-1" value={productSearch} placeholder="Buscar por código, nombre o color"
                    onChange={(e) => setProductSearch(e.target.value)} />
                  <Input type="select" value={form.stockKey} aria-label="Producto y color"
                    onChange={(e) => setForm((prev) => ({ ...prev, stockKey: e.target.value, sizeLabel: "" }))}>
                    <option value="">Elija un producto ({stockList.length} con existencia)</option>
                    {stockList.map((s) => (
                      <option key={stockKey(s)} value={stockKey(s)}>
                        {s.productCode} {s.productName}{s.colorName ? ` · ${s.colorName}` : ""}
                      </option>
                    ))}
                  </Input>
                </div>
                {selected && (
                  <div className="so-full so-stock">
                    Existencia ·{" "}
                    <span className={form.warehouse === "PT" ? "" : "dim"}>{options.ptName}: <b>{qty(selected.ptQuantity)}</b></span>
                    {" · "}
                    <span className={form.warehouse === "DEV" ? "" : "dim"}>{options.returnsName}: <b>{qty(selected.returnsQuantity)}</b></span>
                  </div>
                )}
                {hasSizes && (
                  <div className="so-full">
                    <label htmlFor="so-f-size">Talla</label>
                    <Input id="so-f-size" type="select" value={form.sizeLabel} onChange={(e) => setField("sizeLabel", e.target.value)}>
                      <option value="">Elija la talla</option>
                      {sizes.map(([size, n]) => <option key={size} value={size}>{size} (hay {qty(n)})</option>)}
                    </Input>
                  </div>
                )}
                <div>
                  <label htmlFor="so-f-reason">Motivo</label>
                  <Input id="so-f-reason" type="select" value={form.reason} onChange={(e) => changeReason(e.target.value)}>
                    <option value="">Elija un motivo</option>
                    {reasons.map((r) => <option key={r.code} value={r.code}>{r.label}</option>)}
                  </Input>
                </div>
                <div>
                  <label htmlFor="so-f-who">Quién la tomó</label>
                  <Input id="so-f-who" value={form.takenBy} maxLength={120} placeholder="Nombre de la persona"
                    onChange={(e) => setField("takenBy", e.target.value)} />
                </div>
                <div className="so-full">
                  <label htmlFor="so-f-note">Nota {reason?.noteRequired ? "(obligatoria)" : "(opcional)"}</label>
                  <Input id="so-f-note" type="textarea" value={form.note} maxLength={500} placeholder="Detalle de la salida"
                    onChange={(e) => setField("note", e.target.value)} />
                </div>
                {reason?.returnable && (
                  <div className="so-full">
                    <label htmlFor="so-f-ret" style={{ color: "inherit", fontWeight: 400, fontSize: 14 }}>
                      <input id="so-f-ret" type="checkbox" className="mr-2" checked={form.returnable}
                        onChange={(e) => setField("returnable", e.target.checked)} />
                      Va a regresar a bodega (muestra, fotos, exhibición)
                    </label>
                  </div>
                )}
              </div>
              <div className="so-error">{formError}</div>
            </>
          )}
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" outline disabled={saving} onClick={() => setForm(null)}>Cancelar</Button>
          <Button color="info" disabled={saving || !options} onClick={save}>
            {saving ? "Registrando…" : "Registrar y descargar"}
          </Button>
        </ModalFooter>
      </Modal>

      <Modal isOpen={Boolean(returning)} toggle={saving ? undefined : () => setReturning(null)}>
        <ModalHeader toggle={saving ? undefined : () => setReturning(null)}>Regresó a bodega</ModalHeader>
        <ModalBody>
          {returning && (
            <>
              <p className="mb-2">
                <strong>{returning.number}</strong> · {returning.productCode} {returning.productName}
                {returning.colorName ? ` (${returning.colorName})` : ""}
                <br />
                <span className="so-muted">
                  La tomó {returning.takenBy} · pendiente {qty(pendingOf(returning))} de {qty(returning.quantity)}
                </span>
              </p>
              <div className="so-form">
                <div>
                  <label htmlFor="so-r-qty">Cantidad que regresa</label>
                  <Input id="so-r-qty" type="number" min="1" step="1" max={pendingOf(returning)} value={returnForm.quantity}
                    onChange={(e) => setReturnForm((prev) => ({ ...prev, quantity: e.target.value }))} />
                </div>
                <div>
                  <label htmlFor="so-r-wh">Regresa a</label>
                  <Input id="so-r-wh" value={returning.warehouseName || ""} disabled />
                </div>
                <div className="so-full">
                  <label htmlFor="so-r-note">Nota (opcional)</label>
                  <Input id="so-r-note" value={returnForm.note} maxLength={500} placeholder="Estado en que regresó"
                    onChange={(e) => setReturnForm((prev) => ({ ...prev, note: e.target.value }))} />
                </div>
              </div>
              <div className="so-error">{returnError}</div>
            </>
          )}
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" outline disabled={saving} onClick={() => setReturning(null)}>Cancelar</Button>
          <Button color="info" disabled={saving} onClick={saveReturn}>{saving ? "Reingresando…" : "Reingresar"}</Button>
        </ModalFooter>
      </Modal>
    </div>
  );
}

export default SpecialOutflows;
