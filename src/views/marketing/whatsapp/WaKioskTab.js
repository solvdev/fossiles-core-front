import React, { useEffect, useState } from "react";
import { Badge, Button, Col, FormGroup, Input, Label, Modal, ModalBody, ModalFooter, ModalHeader, Row } from "reactstrap";
import {
  deleteWaRule,
  formatWaPhone,
  getWaRules,
  getWaWarranties,
  lookupWaCategories,
  lookupWaProducts,
  saveWaRule,
} from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const WARRANTY_COLOR = { ACTIVA: "success", PENDIENTE_FACTURA: "warning", ANULADA: "danger" };

/** Buscador simple de productos (por nombre o código). */
function ProductPicker({ value, label, onChange }) {
  const [q, setQ] = useState("");
  const [options, setOptions] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) {
      setOptions([]);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        setOptions((await lookupWaProducts(q)) || []);
      } catch (e) {
        setOptions([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);
  return (
    <div>
      {value ? (
        <div className="d-flex align-items-center" style={{ gap: 8 }}>
          <strong>{label}</strong>
          <Button size="sm" color="link" className="p-0" onClick={() => onChange(null)}>cambiar</Button>
        </div>
      ) : (
        <>
          <Input bsSize="sm" placeholder="Buscar producto (nombre o código)" value={q} onChange={(e) => setQ(e.target.value)} />
          {options.length > 0 && (
            <div className="border rounded mt-1" style={{ maxHeight: 180, overflow: "auto" }}>
              {options.map((p) => (
                <div
                  key={p.id}
                  className="px-2 py-1 small"
                  style={{ cursor: "pointer" }}
                  onClick={() => { onChange(p); setQ(""); setOptions([]); }}
                >
                  {p.code} · {p.name} · {money(p.sale_price)}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Kioscos: cuando se vende con teléfono y el cliente acepta WhatsApp, al certificar la factura le llega la plantilla de
 * factura + garantía, y N días después la oferta de un producto que combine (según estas reglas).
 */
function WaKioskTab() {
  const [rules, setRules] = useState([]);
  const [categories, setCategories] = useState([]);
  const [warranties, setWarranties] = useState([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(null);

  const load = async () => {
    try {
      const [r, c, w] = await Promise.all([getWaRules(), lookupWaCategories(), getWaWarranties("")]);
      setRules(r || []);
      setCategories(c || []);
      setWarranties(w || []);
    } catch (err) {
      showError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const searchWarranties = async () => {
    try {
      setWarranties((await getWaWarranties(search)) || []);
    } catch (err) {
      showError(err.message);
    }
  };

  const openNew = () =>
    setForm({ name: "", sourceType: "CATEGORY", sourceCategoryId: "", sourceProduct: null, targetProduct: null, delayDays: "", offerText: "", templateName: "", priority: 100, active: true });

  const openEdit = (r) =>
    setForm({
      id: r.id,
      name: r.name || "",
      sourceType: r.source_product_id ? "PRODUCT" : r.source_category_id ? "CATEGORY" : "ANY",
      sourceCategoryId: r.source_category_id || "",
      sourceProduct: r.source_product_id ? { id: r.source_product_id, name: r.source_product_name } : null,
      targetProduct: { id: r.target_product_id, name: r.target_product_name, sale_price: r.target_price },
      delayDays: r.delay_days ?? "",
      offerText: r.offer_text || "",
      templateName: r.template_name || "",
      priority: r.priority ?? 100,
      active: r.active !== false,
    });

  const save = async () => {
    if (!form.targetProduct) {
      showError("Elija el producto a ofrecer.");
      return;
    }
    try {
      const list = await saveWaRule(form.id, {
        name: form.name,
        sourceCategoryId: form.sourceType === "CATEGORY" ? form.sourceCategoryId || null : null,
        sourceProductId: form.sourceType === "PRODUCT" ? form.sourceProduct?.id || null : null,
        targetProductId: form.targetProduct.id,
        delayDays: form.delayDays === "" ? null : form.delayDays,
        offerText: form.offerText,
        templateName: form.templateName,
        priority: form.priority,
        active: form.active,
      });
      setRules(list || []);
      setForm(null);
      showSuccess("Regla guardada.");
    } catch (err) {
      showError(err.message);
    }
  };

  const remove = async (r) => {
    if (!window.confirm("¿Borrar esta regla?")) return;
    try {
      setRules((await deleteWaRule(r.id)) || []);
    } catch (err) {
      showError(err.message);
    }
  };

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  return (
    <div>
      <div className="wa-grid-2">
        <div className="wa-card">
          <h5>1. Factura + garantía (al certificar la venta)</h5>
          <div className="wa-help">
            En el cobro del POS el vendedor marca «Enviar factura y garantía por WhatsApp» con el celular del cliente. Al
            certificarse la factura sale la plantilla configurada en Configuración con estas variables:
          </div>
          <div className="wa-template-hint">
            {"{{1}}"} primer nombre · {"{{2}}"} serie-número de factura · {"{{3}}"} total · {"{{4}}"} garantía vigente hasta ·
            {" {{5}}"} enlace a la factura y garantía{"\n\n"}Ejemplo: «Hola {"{{1}}"}, gracias por tu compra en Fossiles. Tu factura {"{{2}}"} por {"{{3}}"} está lista. Tu producto tiene garantía hasta el {"{{4}}"}. Factura y garantía aquí: {"{{5}}"}»
          </div>
        </div>
        <div className="wa-card">
          <h5>2. Remarketing «combina con» (días después)</h5>
          <div className="wa-help">
            Si lo comprado coincide con una regla (por producto o por categoría), se programa una oferta del producto
            destino. Una sola oferta por venta, la regla de menor prioridad gana, y nunca ofrece algo que ya compró.
          </div>
          <div className="wa-template-hint">
            {"{{1}}"} primer nombre · {"{{2}}"} lo que compró · {"{{3}}"} producto sugerido · {"{{4}}"} oferta (texto de la regla o precio)
          </div>
        </div>
      </div>

      <div className="wa-card">
        <div className="d-flex justify-content-between align-items-center mb-2">
          <h5 className="mb-0">Reglas de venta cruzada</h5>
          <Button size="sm" color="primary" className="m-0" onClick={openNew}>+ Nueva regla</Button>
        </div>
        <div className="table-responsive">
          <table className="wa-table">
            <thead>
              <tr>
                <th>Prioridad</th>
                <th>Si compró</th>
                <th>Ofrecer</th>
                <th>Oferta</th>
                <th className="text-right">Días después</th>
                <th>Plantilla</th>
                <th>Activa</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rules.length === 0 && (
                <tr><td colSpan={8} className="text-muted">Sin reglas: no se programarán ofertas. Ej.: compró Billeteras → ofrecer un cincho.</td></tr>
              )}
              {rules.map((r) => (
                <tr key={r.id}>
                  <td>{r.priority}</td>
                  <td>
                    {r.name && <div><strong>{r.name}</strong></div>}
                    {r.source_product_name || (r.source_category_name ? `Categoría ${r.source_category_name}` : "Cualquier producto")}
                  </td>
                  <td>{r.target_product_code} · {r.target_product_name}<div className="small text-muted">{money(r.target_price)}</div></td>
                  <td>{r.offer_text || <span className="text-muted">precio</span>}</td>
                  <td className="num">{r.delay_days ?? "por defecto"}</td>
                  <td>{r.template_name || <span className="text-muted">por defecto</span>}</td>
                  <td>{r.active ? "Sí" : "No"}</td>
                  <td className="text-nowrap">
                    <Button size="sm" color="link" className="p-0 mr-2" onClick={() => openEdit(r)}>Editar</Button>
                    <Button size="sm" color="link" className="p-0 text-danger" onClick={() => remove(r)}>Borrar</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="wa-card">
        <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap" style={{ gap: 8 }}>
          <h5 className="mb-0">Garantías emitidas</h5>
          <div className="d-flex" style={{ gap: 6 }}>
            <Input bsSize="sm" placeholder="Cliente, teléfono o factura" value={search} onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && searchWarranties()} />
            <Button size="sm" color="secondary" outline className="m-0" onClick={searchWarranties}>Buscar</Button>
          </div>
        </div>
        <div className="table-responsive">
          <table className="wa-table">
            <thead>
              <tr>
                <th>Venta</th>
                <th>Factura</th>
                <th>Cliente</th>
                <th>Kiosco</th>
                <th>Vigencia</th>
                <th className="text-right">Total</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {warranties.length === 0 && <tr><td colSpan={8} className="text-muted">Sin garantías todavía.</td></tr>}
              {warranties.map((w) => (
                <tr key={w.id}>
                  <td>{w.sale_number}</td>
                  <td>{w.invoice_label || "—"}</td>
                  <td>{w.customer_name || "—"}<div className="small text-muted">{formatWaPhone(w.phone)}</div></td>
                  <td>{w.kiosk_name}</td>
                  <td>{w.starts_on ? `${w.starts_on} → ${w.ends_on}` : "—"}</td>
                  <td className="num">{w.total_amount != null ? money(w.total_amount) : ""}</td>
                  <td><Badge color={WARRANTY_COLOR[w.status] || "secondary"}>{w.status}</Badge></td>
                  <td>
                    <a href={`${(process.env.REACT_APP_API_URL || "http://localhost:8080/api").replace(/\/api$/, "")}/api/public/whatsapp/garantia/${w.token}`}
                      target="_blank" rel="noopener noreferrer" className="small">Ver página</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={Boolean(form)} toggle={() => setForm(null)} size="lg">
        <ModalHeader toggle={() => setForm(null)}>{form?.id ? "Editar regla" : "Nueva regla"}</ModalHeader>
        {form && (
          <ModalBody>
            <Row>
              <Col md={8}>
                <FormGroup>
                  <Label>Nombre (opcional)</Label>
                  <Input value={form.name} onChange={set("name")} placeholder="Billetera → cincho" />
                </FormGroup>
              </Col>
              <Col md={4}>
                <FormGroup>
                  <Label>Prioridad (menor gana)</Label>
                  <Input type="number" value={form.priority} onChange={set("priority")} />
                </FormGroup>
              </Col>
              <Col md={4}>
                <FormGroup>
                  <Label>Si compró</Label>
                  <Input type="select" value={form.sourceType} onChange={set("sourceType")}>
                    <option value="CATEGORY">Algo de una categoría</option>
                    <option value="PRODUCT">Un producto específico</option>
                    <option value="ANY">Cualquier producto</option>
                  </Input>
                </FormGroup>
              </Col>
              <Col md={8}>
                <FormGroup>
                  <Label>&nbsp;</Label>
                  {form.sourceType === "CATEGORY" && (
                    <Input type="select" value={form.sourceCategoryId} onChange={set("sourceCategoryId")}>
                      <option value="">Elegir categoría…</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Input>
                  )}
                  {form.sourceType === "PRODUCT" && (
                    <ProductPicker value={form.sourceProduct} label={form.sourceProduct?.name}
                      onChange={(p) => setForm({ ...form, sourceProduct: p })} />
                  )}
                </FormGroup>
              </Col>
              <Col md={12}>
                <FormGroup>
                  <Label>Ofrecer este producto</Label>
                  <ProductPicker value={form.targetProduct}
                    label={form.targetProduct ? `${form.targetProduct.name} · ${money(form.targetProduct.sale_price)}` : ""}
                    onChange={(p) => setForm({ ...form, targetProduct: p })} />
                </FormGroup>
              </Col>
              <Col md={8}>
                <FormGroup>
                  <Label>Texto de la oferta ({"{{4}}"}, opcional)</Label>
                  <Input value={form.offerText} onChange={set("offerText")} placeholder="15% de descuento esta semana en kioscos" />
                  <small className="text-muted">Vacío = se manda el precio.</small>
                </FormGroup>
              </Col>
              <Col md={4}>
                <FormGroup>
                  <Label>Días después de la compra</Label>
                  <Input type="number" min={0} value={form.delayDays} onChange={set("delayDays")} placeholder="por defecto" />
                </FormGroup>
              </Col>
              <Col md={8}>
                <FormGroup>
                  <Label>Plantilla (opcional)</Label>
                  <Input value={form.templateName} onChange={set("templateName")} placeholder="por defecto: la de Configuración" />
                </FormGroup>
              </Col>
              <Col md={4}>
                <FormGroup check className="mt-4">
                  <Label check>
                    <Input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                    <span className="form-check-sign" /> Activa
                  </Label>
                </FormGroup>
              </Col>
            </Row>
          </ModalBody>
        )}
        <ModalFooter>
          <Button color="secondary" outline onClick={() => setForm(null)}>Cerrar</Button>
          <Button color="primary" onClick={save}>Guardar</Button>
        </ModalFooter>
      </Modal>
    </div>
  );
}

export default WaKioskTab;
