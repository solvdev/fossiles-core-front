import React, { useCallback, useEffect, useState } from "react";
import { Input, Modal, ModalBody, ModalFooter, ModalHeader } from "reactstrap";
import { deleteWaCodeDiscount, getWaCodeDiscounts, saveWaCodeDiscount } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const STATE = {
  VIGENTE: ["Vigente hoy", "ok"],
  PROGRAMADO: ["Programado", "info"],
  VENCIDO: ["Vencido", ""],
  APAGADO: ["Apagado", "warn"],
};
const day = (iso) => {
  const [y, m, d] = String(iso || "").split("-");
  return d ? `${d}/${m}/${y}` : "";
};
const todayIso = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};
const emptyForm = () => ({
  id: null,
  name: "",
  discountType: "PERCENT",
  discountValue: "10",
  startsOn: todayIso(),
  endsOn: todayIso(),
  minPurchase: "0",
  maxUsesPerCustomer: "1",
  appliesTo: "CODES",
  codes: "",
  active: true,
});

/** Descuentos programados: valen entre dos fechas para todos los códigos de cliente o solo para los elegidos. */
function WaCodeDiscounts() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows((await getWaCodeDiscounts()) || []);
    } catch (err) {
      showError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const edit = (d) =>
    setForm({
      id: d.id,
      name: d.name || "",
      discountType: d.discount_type || "PERCENT",
      discountValue: String(d.discount_value ?? ""),
      startsOn: d.starts_on,
      endsOn: d.ends_on,
      minPurchase: String(d.min_purchase ?? "0"),
      maxUsesPerCustomer: String(d.max_uses_per_customer ?? "1"),
      appliesTo: d.applies_to || "CODES",
      codes: (d.codes || []).map((c) => c.code).filter(Boolean).join("\n"),
      active: Boolean(d.active),
    });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async () => {
    setSaving(true);
    try {
      const res = await saveWaCodeDiscount(form.id, form);
      setRows(res?.discounts || []);
      setForm(null);
      const missing = res?.notFound || [];
      if (missing.length) {
        showError(`Guardado, pero no se reconocieron: ${missing.join(", ")}. Revisa esos códigos.`);
      } else {
        showSuccess("Descuento guardado.");
      }
    } catch (err) {
      showError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (d) => {
    const used = Number(d.uses || 0) > 0;
    if (!window.confirm(used
      ? `«${d.name}» ya se cobró ${d.uses} vez(es): se va a apagar (no se borra para no perder el historial). ¿Seguir?`
      : `¿Borrar el descuento «${d.name}»?`)) return;
    try {
      setRows((await deleteWaCodeDiscount(d.id)) || []);
    } catch (err) {
      showError(err.message);
    }
  };

  return (
    <div className="wa-card flush mb-3">
      <div className="wa-card-head">
        <div>
          <h2 className="wa-card-title">Descuentos programados</h2>
          <div className="wa-hint">
            Cada cliente tiene un solo código, el de su celular. Aquí programas en qué fechas ese código da descuento y a
            quiénes: a todos o solo a los códigos que elijas. Se cobra en kiosco con el código y el mismo celular.
          </div>
        </div>
        <button type="button" className="wa-btn outline sm" onClick={() => setForm(emptyForm())}>
          Programar descuento
        </button>
      </div>
      <div className="wa-table-wrap">
        <table className="wa-table">
          <thead>
            <tr>
              <th>Descuento</th>
              <th>Vigencia</th>
              <th>Para quién</th>
              <th>Estado</th>
              <th className="num">Usos</th>
              <th className="num">Vendido</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="text-muted">
                  Todavía no hay descuentos programados. Mientras no haya uno vigente, el código solo sirve para la garantía.
                </td>
              </tr>
            )}
            {rows.map((d) => {
              const [label, tone] = STATE[d.state] || [d.state, ""];
              return (
                <tr key={d.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{d.name}</div>
                    <div className="wa-hint">
                      {d.benefit}
                      {Number(d.min_purchase) > 0 ? ` · compra mínima ${money(d.min_purchase)}` : ""}
                      {Number(d.max_uses_per_customer) > 0
                        ? ` · ${d.max_uses_per_customer} uso(s) por cliente`
                        : " · sin límite de usos"}
                    </div>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>{day(d.starts_on)} al {day(d.ends_on)}</td>
                  <td>
                    {d.applies_to === "ALL" ? "Todos los códigos" : (
                      <span title={(d.codes || []).map((c) => `${c.code}${c.name ? ` · ${c.name}` : ""}`).join("\n")}>
                        {d.targets} código(s)
                        {(d.codes || []).length > 0 && (
                          <span className="wa-hint d-block">
                            {(d.codes || []).slice(0, 4).map((c) => c.code).join(", ")}
                            {(d.codes || []).length > 4 ? "…" : ""}
                          </span>
                        )}
                      </span>
                    )}
                  </td>
                  <td><span className={`wa-pill ${tone}`}>{label}</span></td>
                  <td className="num">{d.uses}</td>
                  <td className="num">{money(d.sales_total)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button type="button" className="wa-btn outline sm" onClick={() => edit(d)}>Editar</button>{" "}
                    <button type="button" className="wa-btn danger sm" onClick={() => remove(d)}>Quitar</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal isOpen toggle={() => !saving && setForm(null)} centered>
          <ModalHeader toggle={() => !saving && setForm(null)}>
            {form.id ? "Editar descuento programado" : "Programar descuento"}
          </ModalHeader>
          <ModalBody>
            <div className="wa-stack">
              <div className="wa-field">
                <label htmlFor="wa-cd-name">Nombre</label>
                <Input id="wa-cd-name" maxLength={120} value={form.name} onChange={set("name")}
                  placeholder="Ej. Clientes frecuentes de enero" />
                <span className="wa-hint">La encargada lo ve en el cobro cuando aplica.</span>
              </div>
              <div className="wa-grid">
                <div className="wa-field">
                  <label htmlFor="wa-cd-type">Tipo</label>
                  <Input id="wa-cd-type" type="select" value={form.discountType} onChange={set("discountType")}>
                    <option value="PERCENT">Porcentaje</option>
                    <option value="AMOUNT">Monto fijo (Q)</option>
                  </Input>
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-cd-value">{form.discountType === "AMOUNT" ? "Monto (Q)" : "Porcentaje (%)"}</label>
                  <Input id="wa-cd-value" inputMode="decimal" value={form.discountValue} onChange={set("discountValue")} />
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-cd-from">Vale desde</label>
                  <Input id="wa-cd-from" type="date" value={form.startsOn} onChange={set("startsOn")} />
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-cd-to">Hasta (incluido)</label>
                  <Input id="wa-cd-to" type="date" min={form.startsOn} value={form.endsOn} onChange={set("endsOn")} />
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-cd-min">Compra mínima (Q)</label>
                  <Input id="wa-cd-min" inputMode="decimal" value={form.minPurchase} onChange={set("minPurchase")} />
                  <span className="wa-hint">0 = sin mínimo.</span>
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-cd-uses">Usos por cliente</label>
                  <Input id="wa-cd-uses" type="number" min={0} value={form.maxUsesPerCustomer}
                    onChange={set("maxUsesPerCustomer")} />
                  <span className="wa-hint">0 = sin límite.</span>
                </div>
              </div>
              <div className="wa-field">
                <label htmlFor="wa-cd-who">Para quién</label>
                <Input id="wa-cd-who" type="select" value={form.appliesTo} onChange={set("appliesTo")}>
                  <option value="CODES">Solo estos códigos</option>
                  <option value="ALL">Todos los códigos</option>
                </Input>
              </div>
              {form.appliesTo === "CODES" && (
                <div className="wa-field">
                  <label htmlFor="wa-cd-codes">Códigos de cliente</label>
                  <Input id="wa-cd-codes" type="textarea" rows={4} value={form.codes} onChange={set("codes")}
                    placeholder={"FOS-7K3P\nFOS-9XQ2\n55551234"} />
                  <span className="wa-hint">
                    Uno por línea o separados por coma. También puedes escribir el celular del cliente.
                  </span>
                </div>
              )}
              <div className="wa-switch-row">
                <span>Encendido</span>
                <button type="button" className={`wa-switch ${form.active ? "is-on" : ""}`} aria-pressed={form.active}
                  aria-label="Descuento encendido" onClick={() => setForm((f) => ({ ...f, active: !f.active }))} />
              </div>
            </div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className="wa-btn outline" onClick={() => setForm(null)} disabled={saving}>Cancelar</button>
            <button type="button" className="wa-btn primary" onClick={save} disabled={saving}>
              {saving ? "Guardando…" : "Guardar"}
            </button>
          </ModalFooter>
        </Modal>
      )}
    </div>
  );
}

export default WaCodeDiscounts;
