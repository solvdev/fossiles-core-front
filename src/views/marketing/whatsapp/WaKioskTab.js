import React, { useEffect, useState } from "react";
import { Col, FormGroup, Input, Label, Modal, ModalBody, ModalFooter, ModalHeader, Row } from "reactstrap";
import {
  deleteWaRule,
  formatWaPhone,
  getWaRules,
  getWaSettings,
  getWaWarranties,
  sendWaWarranty,
  lookupWaCategories,
  lookupWaKiosks,
  lookupWaProducts,
  saveWaRule,
  saveWaSettings,
} from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";
import WaCodeDiscounts from "./WaCodeDiscounts";

const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const WARRANTY_STATUS = { ACTIVA: ["Activa", "ok"], PENDIENTE_FACTURA: ["Esperando factura", "warn"], ANULADA: ["Anulada", "bad"] };

const DELAY_UNITS = { SEGUNDOS: "segundos", MINUTOS: "minutos", HORAS: "horas", DIAS: "días" };
/** Esperas por calendario: la oferta sale el próximo día 15 / 30 del mes (días de pago). */
const MONTH_DAY_UNITS = { QUINCENA: "El 15 o el 30 (el que llegue primero)", DIA_15: "El día 15 del mes", DIA_30: "El día 30 del mes" };
const delayText = (r, defaultDays) =>
  MONTH_DAY_UNITS[r.delay_unit]
    ? `${MONTH_DAY_UNITS[r.delay_unit]}${r.delay_days != null ? ` · mín. ${r.delay_days} d` : ""}`
    : `${r.delay_days ?? defaultDays ?? "—"} ${DELAY_UNITS[r.delay_unit] || "días"}`;

const CFG_KEYS = [
  "INVOICE_ENABLED",
  "INVOICE_TEMPLATE",
  "INVOICE_TEMPLATE_LANG",
  "WARRANTY_MONTHS",
  "KIOSK_HOURS",
  "KIOSK_PILOT_IDS",
  "CROSS_SELL_ENABLED",
  "CROSS_SELL_DELAY_DAYS",
  "CROSS_SELL_SEND_HOUR",
  "CROSS_SELL_TEMPLATE",
  "CODE_DISCOUNT_ENABLED",
  "CODE_DISCOUNT_TYPE",
  "CODE_DISCOUNT_VALUE",
  "CODE_MIN_PURCHASE",
  "CODE_VALID_DAYS",
  "CODE_MAX_USES",
  "CODE_COMBINES_PROMOS",
  "CODE_PREFIX",
  "BIRTHDAY_ENABLED",
  "BIRTHDAY_DISCOUNT_VALUE",
  "BIRTHDAY_DAYS_BEFORE",
  "BIRTHDAY_DAYS_AFTER",
  "BIRTHDAY_SEND_HOUR",
  "BIRTHDAY_TEMPLATE",
];

const AUDIENCE_NAME = { DAMA: "Dama", CABALLERO: "Caballero", NIÑO: "Niño", NIÑA: "Niña", NIÑOS: "Niños", UNISEX: "Unisex" };

/** Público efectivo del producto, igual que el back: el cincho de niño cuenta como niño (caballero) o niña (dama). */
export function productAudience(p) {
  const a = String(p?.audience_category || "").toUpperCase();
  if (p?.cincho_for_kids) return a === "CABALLERO" ? "NIÑO" : a === "DAMA" ? "NIÑA" : "NIÑOS";
  return a || null;
}
const isKids = (a) => a === "NIÑO" || a === "NIÑA" || a === "NIÑOS";
const audienceText = (p) => {
  const a = productAudience(p);
  return a ? AUDIENCE_NAME[a] || a : "";
};
const audienceCompatible = (a, b) => {
  if (!a || !b || a === "UNISEX" || b === "UNISEX") return true;
  if (isKids(a) !== isKids(b)) return false; // lo de niño no se cruza con lo de adulto
  return a === b || a === "NIÑOS" || b === "NIÑOS";
};

/** Público de origen de la regla: el elegido en pantalla, o el del producto que compró. */
function sourceAudienceOf(f) {
  if (f.sourceType === "PRODUCT") return productAudience(f.sourceProduct);
  if (f.sourceType === "CATEGORY" || f.sourceType === "ANY") return f.sourceAudience || null;
  return null;
}
const audienceConflict = (f) =>
  f.targetType === "PRODUCT" && !audienceCompatible(sourceAudienceOf(f), productAudience(f.targetProduct));

/**
 * Producto elegido con dos listas: primero la categoría y luego sus productos. Con {@code audience} solo salen los que
 * combinan con ese público (dama, caballero, niño…), para no armar una regla que cruce públicos.
 */
function CategoryProductSelect({ categories, categoryId, onCategory, value, onChange, audience, idPrefix }) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!categoryId) {
      setOptions([]);
      return undefined;
    }
    let alive = true;
    setLoading(true);
    lookupWaProducts("", categoryId)
      .then((list) => alive && setOptions(list || []))
      .catch(() => alive && setOptions([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [categoryId]);
  const list = options.filter((p) => p.id === value?.id || audienceCompatible(audience, productAudience(p)));
  const hidden = options.length - list.length;
  const missing = value && !list.some((p) => p.id === value.id);
  return (
    <>
      <Col md={4}>
        <FormGroup>
          <Label for={`${idPrefix}-cat`}>Categoría</Label>
          <Input id={`${idPrefix}-cat`} type="select" value={categoryId || ""} onChange={(e) => onCategory(e.target.value)}>
            <option value="">Elegir categoría…</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Input>
        </FormGroup>
      </Col>
      <Col md={4}>
        <FormGroup>
          <Label for={`${idPrefix}-prod`}>Producto</Label>
          <Input id={`${idPrefix}-prod`} type="select" value={value?.id || ""} disabled={!categoryId && !value}
            onChange={(e) => onChange(options.find((p) => String(p.id) === e.target.value) || null)}>
            <option value="">{!categoryId ? "Primero la categoría" : loading ? "Cargando…" : list.length ? "Elegir producto…" : "Sin productos que combinen"}</option>
            {missing && <option value={value.id}>{value.name}</option>}
            {list.map((p) => (
              <option key={p.id} value={p.id}>
                {[p.name, money(p.sale_price), audienceText(p)].filter(Boolean).join(" · ")}
              </option>
            ))}
          </Input>
          {hidden > 0 && <small className="text-muted">{hidden} de otro público no se muestran.</small>}
        </FormGroup>
      </Col>
    </>
  );
}

/** Buscador simple de productos (por nombre o código). */
export function ProductPicker({ value, label, onChange }) {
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
          <button type="button" className="wa-link" onClick={() => onChange(null)}>cambiar</button>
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
                  {p.code} · {p.name} · {money(p.sale_price)}{audienceText(p) ? ` · ${audienceText(p)}` : ""}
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
 * Kioscos: toda venta con celular recibe al certificar la factura la plantilla de factura + garantía, y N días después
 * la oferta de un producto que combine (según estas reglas). Aquí también se ajustan meses, días, hora y plantillas.
 */
function WaKioskTab() {
  const [rules, setRules] = useState([]);
  const [categories, setCategories] = useState([]);
  const [warranties, setWarranties] = useState([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(null);
  const [cfg, setCfg] = useState({});
  const [savingCfg, setSavingCfg] = useState(false);
  const [sendingId, setSendingId] = useState(null);
  const sendWarranty = async (w) => {
    if (!window.confirm(`¿Mandar la factura y la garantía de ${w.sale_number} al ${w.phone} por WhatsApp?`)) return;
    setSendingId(w.id);
    try {
      await sendWaWarranty(w.id);
      showSuccess("Quedó en cola. Revisa la bitácora en Resumen.");
    } catch (err) {
      showError(err.message);
    } finally {
      setSendingId(null);
    }
  };
  const [kiosks, setKiosks] = useState([]);

  const pickCfg = (res) => {
    const values = res?.values || {};
    const next = {};
    CFG_KEYS.forEach((k) => {
      next[k] = values[k] ?? "";
    });
    setCfg(next);
  };

  const load = async () => {
    try {
      const [r, c, w, s, k] = await Promise.all([
        getWaRules(),
        lookupWaCategories(),
        getWaWarranties(""),
        getWaSettings(),
        lookupWaKiosks(),
      ]);
      setKiosks(k || []);
      setRules(r || []);
      setCategories(c || []);
      setWarranties(w || []);
      pickCfg(s);
    } catch (err) {
      showError(err.message);
    }
  };

  const saveCfg = async () => {
    setSavingCfg(true);
    try {
      pickCfg(await saveWaSettings(cfg));
      showSuccess("Ajustes de kioscos guardados.");
    } catch (err) {
      showError(err.message);
    } finally {
      setSavingCfg(false);
    }
  };

  const ruleBody = (r, overrides) => ({
    name: r.name,
    sourceCategoryId: r.source_category_id || null,
    sourceAudience: r.source_audience || null,
    sourceProductId: r.source_product_id || null,
    targetProductId: r.target_product_id || null,
    targetCategoryId: r.target_product_id ? null : r.target_category_id || null,
    delayDays: r.delay_days,
    delayUnit: r.delay_unit,
    offerText: r.offer_text,
    templateName: r.template_name,
    priority: r.priority,
    active: r.active,
    ...overrides,
  });

  const toggleRule = async (r) => {
    try {
      setRules((await saveWaRule(r.id, ruleBody(r, { active: !r.active }))) || []);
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
    setForm({ name: "", sourceType: "CATEGORY", sourceCategoryId: "", sourceAudience: "", sourceProduct: null, sourceProductCategoryId: "", targetType: "CATEGORY", targetCategoryId: "", targetProduct: null, delayDays: "", delayUnit: "DIAS", offerText: "", templateName: "", priority: 100, active: true });

  const openEdit = (r) =>
    setForm({
      id: r.id,
      name: r.name || "",
      sourceType: r.source_product_id ? "PRODUCT" : r.source_category_id ? "CATEGORY" : "ANY",
      sourceCategoryId: r.source_category_id || "",
      sourceAudience: r.source_audience || "",
      sourceProduct: r.source_product_id ? { id: r.source_product_id, name: r.source_product_name } : null,
      sourceProductCategoryId: r.source_product_category_id || "",
      targetType: r.target_product_id ? "PRODUCT" : "CATEGORY",
      targetCategoryId: r.target_category_id || r.target_product_category_id || "",
      targetProduct: r.target_product_id ? {
        id: r.target_product_id, name: r.target_product_name, sale_price: r.target_price,
        audience_category: r.target_audience, cincho_for_kids: r.target_kids,
      } : null,
      delayDays: r.delay_days ?? "",
      delayUnit: r.delay_unit || "DIAS",
      offerText: r.offer_text || "",
      templateName: r.template_name || "",
      priority: r.priority ?? 100,
      active: r.active !== false,
    });

  const save = async () => {
    if (form.sourceType === "CATEGORY" && !form.sourceCategoryId) {
      showError("Elija la categoría de lo que compró.");
      return;
    }
    if (form.sourceType === "PRODUCT" && !form.sourceProduct) {
      showError("Elija el producto que compró.");
      return;
    }
    if (form.targetType === "PRODUCT" ? !form.targetProduct : !form.targetCategoryId) {
      showError(form.targetType === "PRODUCT" ? "Elija el producto a ofrecer." : "Elija la categoría a ofrecer.");
      return;
    }
    if (audienceConflict(form)) {
      showError("Ese producto no combina con el público de la regla. Elige otro o cambia «Para quién».");
      return;
    }
    try {
      const list = await saveWaRule(form.id, {
        name: form.name,
        sourceCategoryId: form.sourceType === "CATEGORY" ? form.sourceCategoryId || null : null,
        sourceAudience: form.sourceType === "PRODUCT" ? null : form.sourceAudience || null,
        sourceProductId: form.sourceType === "PRODUCT" ? form.sourceProduct?.id || null : null,
        targetProductId: form.targetType === "PRODUCT" ? form.targetProduct.id : null,
        targetCategoryId: form.targetType === "CATEGORY" ? form.targetCategoryId : null,
        delayDays: form.delayDays === "" ? null : form.delayDays,
        delayUnit: form.delayUnit,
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

  const pilotIds = String(cfg.KIOSK_PILOT_IDS || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const togglePilot = (id) => {
    const key = String(id);
    const next = pilotIds.includes(key) ? pilotIds.filter((x) => x !== key) : [...pilotIds, key];
    setCfg({ ...cfg, KIOSK_PILOT_IDS: next.join(",") });
  };
  const kv = (k) => ({ value: cfg[k] ?? "", onChange: (e) => setCfg({ ...cfg, [k]: e.target.value }) });
  const on = (k) => String(cfg[k]) === "true";
  const flip = (k) => setCfg({ ...cfg, [k]: on(k) ? "false" : "true" });

  return (
    <div>
      <div className="wa-steps">
        <div className="wa-step">
          <span className="n">1</span>
          <div>
            <div className="t">Venta con celular</div>
            <div className="d">El cajero escribe el celular en el cobro. Para recibir ofertas marca además el permiso del cliente.</div>
          </div>
        </div>
        <div className="wa-step">
          <span className="n ok">2</span>
          <div>
            <div className="t">FEL certificada → factura y garantía</div>
            <div className="d">Sale la plantilla {cfg.INVOICE_TEMPLATE || "de factura"} y la garantía queda activa {cfg.WARRANTY_MONTHS || 3} meses.</div>
          </div>
        </div>
        <div className="wa-step">
          <span className="n info">3</span>
          <div>
            <div className="t">Después → oferta «combina con»</div>
            <div className="d">Según las reglas de abajo. Si se anula la venta, se cancela lo que esté pendiente.</div>
          </div>
        </div>
      </div>

      <div className="wa-split mb-3">
        <section className="side">
          <div className="wa-card wa-stack">
            <h2 className="wa-card-title">Ajustes</h2>
            <div className="wa-switch-row">
              <span>Enviar factura y garantía al certificar</span>
              <button type="button" className={`wa-switch ${on("INVOICE_ENABLED") ? "is-on" : ""}`} aria-pressed={on("INVOICE_ENABLED")}
                aria-label="Enviar factura y garantía" onClick={() => flip("INVOICE_ENABLED")} />
            </div>
            <div className="wa-switch-row">
              <span>Programar oferta «combina con»</span>
              <button type="button" className={`wa-switch ${on("CROSS_SELL_ENABLED") ? "is-on" : ""}`} aria-pressed={on("CROSS_SELL_ENABLED")}
                aria-label="Programar oferta" onClick={() => flip("CROSS_SELL_ENABLED")} />
            </div>
            <div className="wa-grid">
              <div className="wa-field">
                <label htmlFor="wa-k-m">Meses de garantía</label>
                <Input id="wa-k-m" type="number" min={0} {...kv("WARRANTY_MONTHS")} />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-k-hrs">Horario de las encargadas</label>
                <Input id="wa-k-hrs" maxLength={60} {...kv("KIOSK_HOURS")} />
                <span className="wa-hint">El chatbot atiende 24/7 y le dice este horario al cliente.</span>
              </div>
              <div className="wa-field">
                <label htmlFor="wa-k-d">Oferta a los (días)</label>
                <Input id="wa-k-d" type="number" min={0} {...kv("CROSS_SELL_DELAY_DAYS")} />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-k-h">Hora de envío</label>
                <Input id="wa-k-h" type="number" min={8} max={20} {...kv("CROSS_SELL_SEND_HOUR")} />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-k-ti">Plantilla de factura</label>
                <Input id="wa-k-ti" {...kv("INVOICE_TEMPLATE")} />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-k-tc">Plantilla de oferta</label>
                <Input id="wa-k-tc" {...kv("CROSS_SELL_TEMPLATE")} />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-k-l">Idioma</label>
                <Input id="wa-k-l" {...kv("INVOICE_TEMPLATE_LANG")} />
              </div>
            </div>
            <div className="wa-template-hint">
              Factura: 1 nombre · 2 serie-número · 3 total · 4 garantía hasta · 5 código de cliente · botón: enlace a factura y garantía.{"\n"}
              Oferta: 1 nombre · 2 lo que compró · 3 lo que se le ofrece (categoría o producto) · 4 oferta (texto de la regla o precio).
            </div>
            <button type="button" className="wa-btn primary" onClick={saveCfg} disabled={savingCfg}>
              {savingCfg ? "Guardando…" : "Guardar"}
            </button>
          </div>

          <div className="wa-card wa-stack mt-3">
            <h2 className="wa-card-title">Código de cliente</h2>
            <div className="wa-hint">
              Cada cliente tiene un solo código (ej. {cfg.CODE_PREFIX || "FOS"}-7K3P), el de su celular: se crea en su
              primera compra y en las siguientes le llega el mismo. Con él reclama la garantía y cobra los «Descuentos
              programados». Solo vale con el mismo celular.
            </div>
            <div className="wa-switch-row">
              <span>Descuento fijo después de cada compra</span>
              <button type="button" className={`wa-switch ${on("CODE_DISCOUNT_ENABLED") ? "is-on" : ""}`}
                aria-pressed={on("CODE_DISCOUNT_ENABLED")} aria-label="Descuento con el código"
                onClick={() => flip("CODE_DISCOUNT_ENABLED")} />
            </div>
            <div className="wa-grid">
              <div className="wa-field">
                <label htmlFor="wa-c-t">Tipo</label>
                <Input id="wa-c-t" type="select" {...kv("CODE_DISCOUNT_TYPE")}>
                  <option value="PERCENT">Porcentaje</option>
                  <option value="AMOUNT">Monto fijo (Q)</option>
                </Input>
              </div>
              <div className="wa-field">
                <label htmlFor="wa-c-v">{cfg.CODE_DISCOUNT_TYPE === "AMOUNT" ? "Monto (Q)" : "Porcentaje (%)"}</label>
                <Input id="wa-c-v" inputMode="decimal" {...kv("CODE_DISCOUNT_VALUE")} />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-c-m">Compra mínima (Q)</label>
                <Input id="wa-c-m" inputMode="decimal" {...kv("CODE_MIN_PURCHASE")} />
                <span className="wa-hint">0 = sin mínimo.</span>
              </div>
              <div className="wa-field">
                <label htmlFor="wa-c-d">Vale por (días)</label>
                <Input id="wa-c-d" type="number" min={0} {...kv("CODE_VALID_DAYS")} />
                <span className="wa-hint">Desde su última compra. 0 = no vence.</span>
              </div>
              <div className="wa-field">
                <label htmlFor="wa-c-u">Usos por compra</label>
                <Input id="wa-c-u" type="number" min={0} {...kv("CODE_MAX_USES")} />
                <span className="wa-hint">0 = sin límite.</span>
              </div>
              <div className="wa-field">
                <label htmlFor="wa-c-p">Prefijo</label>
                <Input id="wa-c-p" maxLength={6} {...kv("CODE_PREFIX")} />
                <span className="wa-hint">Solo para códigos nuevos.</span>
              </div>
            </div>
            <div className="wa-switch-row">
              <span>Se suma a las promociones del POS</span>
              <button type="button" className={`wa-switch ${on("CODE_COMBINES_PROMOS") ? "is-on" : ""}`}
                aria-pressed={on("CODE_COMBINES_PROMOS")} aria-label="Se suma a las promociones"
                onClick={() => flip("CODE_COMBINES_PROMOS")} />
            </div>
            <div className="wa-hint">
              Apagado: se aplica lo que dé más descuento (la promoción o el código). El descuento sale por línea en la factura.
              Por ahora solo se aplica en kioscos; en ventas en línea el bot lo reconoce pero no lo descuenta.
            </div>
            <button type="button" className="wa-btn primary" onClick={saveCfg} disabled={savingCfg}>
              {savingCfg ? "Guardando…" : "Guardar"}
            </button>
          </div>

          <div className="wa-card wa-stack mt-3">
            <h2 className="wa-card-title">Kioscos habilitados</h2>
            <div className="d">
              Solo en estos kioscos el cobro pide el celular para WhatsApp y se crean garantía, código y mensajes. Sin
              ninguno marcado funciona en todos.
            </div>
            <div className="small" style={{ fontWeight: 600 }}>
              {pilotIds.length === 0 ? "Hoy: todos los kioscos" : `Hoy: ${pilotIds.length} kiosco(s)`}
            </div>
            <div style={{ maxHeight: 240, overflowY: "auto" }}>
              {kiosks.map((k) => (
                <label key={k.id} className="small d-flex align-items-center mb-1" style={{ gap: 8, cursor: "pointer" }}>
                  <input type="checkbox" checked={pilotIds.includes(String(k.id))} onChange={() => togglePilot(k.id)} />
                  <span>{k.name}</span>
                </label>
              ))}
            </div>
            <button type="button" className="wa-btn primary" onClick={saveCfg} disabled={savingCfg}>
              {savingCfg ? "Guardando…" : "Guardar"}
            </button>
          </div>

          <div className="wa-card wa-stack mt-3">
            <h2 className="wa-card-title">Descuento de cumpleaños</h2>
            <div className="wa-hint">
              La encargada anota el cumpleaños del cliente en el cobro. En esos días el cliente recibe un saludo por WhatsApp
              y tiene descuento en kioscos presentando su código, una vez por cumpleaños y con el mismo celular. Vale aunque
              su código ya esté usado o vencido.
            </div>
            <div className="wa-switch-row">
              <span>Dar descuento de cumpleaños</span>
              <button type="button" className={`wa-switch ${on("BIRTHDAY_ENABLED") ? "is-on" : ""}`}
                aria-pressed={on("BIRTHDAY_ENABLED")} aria-label="Dar descuento de cumpleaños"
                onClick={() => flip("BIRTHDAY_ENABLED")} />
            </div>
            <div className="wa-grid">
              <div className="wa-field">
                <label htmlFor="wa-b-v">Porcentaje (%)</label>
                <Input id="wa-b-v" inputMode="decimal" {...kv("BIRTHDAY_DISCOUNT_VALUE")} />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-b-b">Vale desde (días antes)</label>
                <Input id="wa-b-b" type="number" min={0} {...kv("BIRTHDAY_DAYS_BEFORE")} />
                <span className="wa-hint">0 = desde el día del cumpleaños.</span>
              </div>
              <div className="wa-field">
                <label htmlFor="wa-b-a">Vale hasta (días después)</label>
                <Input id="wa-b-a" type="number" min={0} {...kv("BIRTHDAY_DAYS_AFTER")} />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-b-h">Hora del saludo</label>
                <Input id="wa-b-h" type="number" min={0} max={23} {...kv("BIRTHDAY_SEND_HOUR")} />
                <span className="wa-hint">Hora de Guatemala (0 a 23). Sale el primer día en que vale.</span>
              </div>
              <div className="wa-field">
                <label htmlFor="wa-b-t">Plantilla de Meta</label>
                <Input id="wa-b-t" {...kv("BIRTHDAY_TEMPLATE")} />
                <span className="wa-hint">Marketing, 4 variables: nombre, descuento, código y hasta cuándo vale.</span>
              </div>
            </div>
            <div className="wa-hint">
              El saludo solo sale a clientes que aceptaron ofertas y que tienen un código activo. Si ese día hay una promoción
              del POS mayor, se aplica la que dé más descuento (o se suman, según el interruptor de arriba).
            </div>
            <button type="button" className="wa-btn primary" onClick={saveCfg} disabled={savingCfg}>
              {savingCfg ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </section>

        <section className="main">
          <WaCodeDiscounts />
          <div className="wa-card flush">
            <div className="wa-card-head">
              <h2 className="wa-card-title">Reglas «combina con»</h2>
              <button type="button" className="wa-btn outline sm" onClick={openNew}>Agregar regla</button>
            </div>
            <div className="wa-table-wrap">
              <table className="wa-table">
                <thead>
                  <tr>
                    <th>Si compró</th>
                    <th>Ofrecer</th>
                    <th>Texto de la oferta</th>
                    <th className="num">Espera</th>
                    <th className="num">Prioridad</th>
                    <th>Activa</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rules.length === 0 && (
                    <tr><td colSpan={7} className="empty">Sin reglas: no se programan ofertas. Ej.: compró Billeteras → ofrecer un cincho.</td></tr>
                  )}
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.name && <div className="sub">{r.name}</div>}
                        {r.source_product_name || (r.source_category_name ? `${r.source_category_name} (categoría)` : "Cualquier producto")}
                        {r.source_audience && <div className="sub">Para {AUDIENCE_NAME[r.source_audience] || r.source_audience}</div>}
                      </td>
                      <td>
                        {r.target_product_id ? (
                          <>
                            <strong>{r.target_product_name}</strong>
                            <div className="sub">{[r.target_product_code, money(r.target_price), audienceText({ audience_category: r.target_audience, cincho_for_kids: r.target_kids })].filter(Boolean).join(" · ")}</div>
                          </>
                        ) : (
                          <>
                            <strong>{r.target_category_name || "Categoría"}</strong>
                            <div className="sub">La categoría en general, según lo que compró (dama, caballero o niño)</div>
                          </>
                        )}
                      </td>
                      <td className="sub" style={{ whiteSpace: "normal" }}>{r.offer_text || (r.target_product_id ? "Se manda el precio" : "Tenemos varios estilos para elegir")}</td>
                      <td className="num">{delayText(r, cfg.CROSS_SELL_DELAY_DAYS)}</td>
                      <td className="num">{r.priority}</td>
                      <td>
                        <button type="button" className={`wa-switch ${r.active ? "is-on" : ""}`} aria-pressed={Boolean(r.active)}
                          aria-label={`Regla ${r.target_product_name || r.target_category_name} activa`} onClick={() => toggleRule(r)} />
                      </td>
                      <td className="text-nowrap">
                        <button type="button" className="wa-link mr-3" onClick={() => openEdit(r)}>Editar</button>
                        <button type="button" className="wa-link danger" onClick={() => remove(r)}>Borrar</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      <div className="wa-card flush">
        <div className="wa-card-head">
          <div>
            <h2 className="wa-card-title">Garantías</h2>
            <div className="wa-hint">Se crean solas con la venta y se activan al certificar la factura.</div>
          </div>
          <div className="d-flex" style={{ gap: 6 }}>
            <label htmlFor="wa-w-q" className="wa-sr">Buscar garantía</label>
            <Input id="wa-w-q" placeholder="Código, cliente, teléfono o factura" value={search} onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && searchWarranties()} />
            <button type="button" className="wa-btn" onClick={searchWarranties}>Buscar</button>
          </div>
        </div>
        <div className="wa-table-wrap">
          <table className="wa-table">
            <thead>
              <tr>
                <th>Factura</th>
                <th>Código</th>
                <th>Cliente</th>
                <th>Kiosco</th>
                <th>Vigencia</th>
                <th className="num">Total</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {warranties.length === 0 && <tr><td colSpan={8} className="empty">Sin garantías todavía.</td></tr>}
              {warranties.map((w) => {
                const st = WARRANTY_STATUS[w.status] || [w.status, ""];
                return (
                  <tr key={w.id}>
                    <td>{w.invoice_label || "—"}<div className="sub">venta {w.sale_number}</div></td>
                    <td>
                      <strong>{w.code || "—"}</strong>
                      {Number(w.code_uses) > 0 && <div className="sub">usado {w.code_uses} {Number(w.code_uses) === 1 ? "vez" : "veces"}</div>}
                    </td>
                    <td>{w.customer_name || "—"}<div className="sub">{formatWaPhone(w.phone)}</div></td>
                    <td>{w.kiosk_name}</td>
                    <td>{w.starts_on ? `${w.starts_on} → ${w.ends_on}` : "—"}</td>
                    <td className="num">{w.total_amount != null ? money(w.total_amount) : ""}</td>
                    <td><span className={`wa-pill ${st[1]}`}>{st[0]}</span></td>
                    <td>
                      <a href={`${(process.env.REACT_APP_API_URL || "http://localhost:8080/api").replace(/\/api$/, "")}/api/public/whatsapp/garantia/${w.token}`}
                        target="_blank" rel="noopener noreferrer" className="wa-link">Ver página</a>
                      {w.status === "ACTIVA" && (
                        <button type="button" className="wa-btn outline sm ml-2" disabled={sendingId === w.id} onClick={() => sendWarranty(w)}>
                          {sendingId === w.id ? "Enviando…" : "Enviar factura y garantía"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={Boolean(form)} toggle={() => setForm(null)} size="lg" className="wa-center">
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
              {form.sourceType === "CATEGORY" && (
                <Col md={4}>
                  <FormGroup>
                    <Label>Categoría</Label>
                    <Input type="select" value={form.sourceCategoryId} onChange={set("sourceCategoryId")}>
                      <option value="">Elegir categoría…</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Input>
                  </FormGroup>
                </Col>
              )}
              {form.sourceType === "PRODUCT" && (
                <CategoryProductSelect idPrefix="wa-rule-src" categories={categories} categoryId={form.sourceProductCategoryId}
                  onCategory={(id) => setForm({ ...form, sourceProductCategoryId: id, sourceProduct: null })}
                  value={form.sourceProduct} onChange={(p) => setForm({ ...form, sourceProduct: p })} />
              )}
              {form.sourceType !== "PRODUCT" && (
                <Col md={form.sourceType === "ANY" ? 8 : 4}>
                  <FormGroup>
                    <Label>Para quién</Label>
                    <Input type="select" value={form.sourceAudience} onChange={set("sourceAudience")}>
                      <option value="">Cualquiera (según lo que compró)</option>
                      <option value="DAMA">Dama</option>
                      <option value="CABALLERO">Caballero</option>
                      <option value="NIÑO">Niño</option>
                      <option value="NIÑA">Niña</option>
                    </Input>
                  </FormGroup>
                </Col>
              )}
              <Col md={4}>
                <FormGroup>
                  <Label for="wa-rule-target-type">Ofrecer</Label>
                  <Input id="wa-rule-target-type" type="select" value={form.targetType} onChange={set("targetType")}>
                    <option value="CATEGORY">Una categoría</option>
                    <option value="PRODUCT">Un producto específico</option>
                  </Input>
                </FormGroup>
              </Col>
              {form.targetType === "CATEGORY" ? (
                <Col md={8}>
                  <FormGroup>
                    <Label for="wa-rule-target-cat">Categoría</Label>
                    <Input id="wa-rule-target-cat" type="select" value={form.targetCategoryId} onChange={set("targetCategoryId")}>
                      <option value="">Elegir categoría…</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Input>
                    <small className="text-muted">
                      El mensaje ofrece la categoría en general, sin nombrar un estilo: «Cinchos para dama», «Billeteras para caballero». A dama lo de dama, a caballero lo de caballero, a niño lo de niño.
                    </small>
                  </FormGroup>
                </Col>
              ) : (
                <CategoryProductSelect idPrefix="wa-rule-target" categories={categories} categoryId={form.targetCategoryId}
                  onCategory={(id) => setForm({ ...form, targetCategoryId: id, targetProduct: null })}
                  value={form.targetProduct} onChange={(p) => setForm({ ...form, targetProduct: p })}
                  audience={sourceAudienceOf(form)} />
              )}
              {audienceConflict(form) && form.targetProduct && (
                <Col md={12}>
                  <small className="text-danger">
                    No combina: la regla es para {AUDIENCE_NAME[sourceAudienceOf(form)] || "todos"} y este producto es de {audienceText(form.targetProduct)}.
                  </small>
                </Col>
              )}
              <Col md={8}>
                <FormGroup>
                  <Label>Texto de la oferta ({"{{4}}"}, opcional)</Label>
                  <Input value={form.offerText} onChange={set("offerText")} placeholder="El cincho que hace juego con tu billetera" />
                  <small className="text-muted">
                    Vacío = se manda el precio (con categoría: «Tenemos varios estilos para elegir»). No escribas el descuento: se cobra en kiosco con el código del cliente y el
                    mensaje lo agrega solo cuando el descuento por código está encendido.
                  </small>
                </FormGroup>
              </Col>
              <Col md={4}>
                <FormGroup>
                  <Label>Cuándo mandar la oferta</Label>
                  <Input type="select" value={form.delayUnit} aria-label="Cuándo mandar la oferta" className="mb-1"
                    onChange={(e) => setForm({ ...form, delayUnit: e.target.value, delayDays: "" })}>
                    <optgroup label="Un tiempo después de la compra">
                      {Object.entries(DELAY_UNITS).map(([key, label]) => <option key={key} value={key}>Después de… {label}</option>)}
                    </optgroup>
                    <optgroup label="Un día del mes (días de pago)">
                      {Object.entries(MONTH_DAY_UNITS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </optgroup>
                  </Input>
                  <Input type="number" min={0} value={form.delayDays} onChange={set("delayDays")}
                    placeholder={MONTH_DAY_UNITS[form.delayUnit] ? "días mínimos desde la compra (1)" : form.delayUnit === "DIAS" ? "cuántos días (por defecto)" : `cuántos ${DELAY_UNITS[form.delayUnit]}`}
                    aria-label={MONTH_DAY_UNITS[form.delayUnit] ? "Días mínimos desde la compra" : "Cantidad a esperar"} />
                  <small className="text-muted">
                    {MONTH_DAY_UNITS[form.delayUnit]
                      ? "Sale el próximo de esos días a la hora de envío, si ya pasaron los días mínimos. En febrero el 30 es el último día."
                      : form.delayUnit === "DIAS"
                        ? "Sale ese día a la hora de envío."
                        : "Cuenta desde que se certifica la factura (se revisa cada 30 segundos). Con el envío en vivo no sale de noche."}
                  </small>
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
          <button type="button" className="wa-btn" onClick={() => setForm(null)}>Cerrar</button>
          <button type="button" className="wa-btn primary" onClick={save}>Guardar regla</button>
        </ModalFooter>
      </Modal>
    </div>
  );
}

export default WaKioskTab;
