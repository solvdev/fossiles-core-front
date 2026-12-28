import React, { useCallback, useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { discountStoreProducts } from "services/productWebService";
import { getSettings, saveSettings } from "services/storeSiteService";
import { showError, showSuccess } from "utils/notificationHelper";
import { CATEGORIES, capital, count } from "./storeHelpers";
import StoreNotices from "./StoreNotices";

const FIELDS = [
  ["ANNOUNCEMENT", "Anuncio de arriba", 160, "Sale en la barra de arriba de todas las páginas."],
  ["DELIVERY_TEXT", "Tiempo de entrega", 120, "Sale en cada producto, junto al costo de envío."],
  ["RETURNS_TEXT", "Garantía y cambios", 160, "Sale en cada producto."],
  ["CART_DISABLED_TEXT", "Aviso con el carrito apagado", 200, "Lo que ve el cliente si intenta comprar con el carrito apagado."],
];

/** Ajustes de la tienda (carrito, envío, textos, WhatsApp) y descuento web a varios productos a la vez. */
function StoreSettings({ onDiscounted }) {
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [discount, setDiscount] = useState({ scope: "ALL", department: "DAMAS", section: "", percent: "" });

  const load = useCallback(async () => {
    try {
      const s = (await getSettings()) || {};
      setSaved(s);
      setForm(s);
    } catch (e) {
      showError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (values) => {
    setBusy(true);
    try {
      const s = await saveSettings(values);
      setSaved(s);
      setForm(s);
      showSuccess("Ajustes guardados. La página los toma en un minuto.");
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const applyDiscount = async () => {
    const percent = Number(discount.percent) || 0;
    const where = discount.scope === "ALL" ? "todos los productos publicados"
      : discount.scope === "DEPARTMENT" ? CATEGORIES[discount.department][0]
        : `${CATEGORIES[discount.department][0]} › ${capital(discount.section)}`;
    if (!window.confirm(percent ? `¿Poner ${percent} % de descuento web a ${where}?` : `¿Quitar el descuento web a ${where}?`)) return;
    setBusy(true);
    try {
      const r = await discountStoreProducts({ ...discount, percent });
      showSuccess(`${count(r.changed, "producto cambió", "productos cambiaron")}.`);
      onDiscounted?.();
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!form) return <div className="wa-card"><Spinner size="sm" /> Cargando…</div>;
  const cartOn = form.CART_ENABLED !== "false";
  const codOn = form.COD_ENABLED === "true";
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const sections = CATEGORIES[discount.department][1];

  return (
    <div className="st-settings">
      <div className="wa-card st-form">
        <h5>Carrito y formas de pago</h5>
        <div className="wa-switch-row">
          <div>
            <span className="wa-label">Carrito {cartOn ? "encendido" : "apagado"}</span>
            <div className="wa-hint">Apagado, la página se sigue viendo pero no deja pagar.</div>
          </div>
          <button type="button" className={`wa-switch ${cartOn ? "is-on" : ""}`} aria-pressed={cartOn} aria-label="Carrito" disabled={busy}
            onClick={() => {
              if (cartOn && !window.confirm("¿Apagar el carrito? Nadie va a poder pagar en la página.")) return;
              save({ CART_ENABLED: cartOn ? "false" : "true" });
            }} />
        </div>
        <div className="wa-switch-row">
          <div>
            <span className="wa-label">Pago contra entrega {codOn ? "encendido" : "apagado"}</span>
            <div className="wa-hint">Al pagar, el cliente puede elegir «Contra entrega». El pedido entra a Ventas en línea como Contra Entrega, sin cobro con tarjeta.</div>
          </div>
          <button type="button" className={`wa-switch ${codOn ? "is-on" : ""}`} aria-pressed={codOn} aria-label="Pago contra entrega" disabled={busy}
            onClick={() => save({ COD_ENABLED: codOn ? "false" : "true" })} />
        </div>
      </div>

      <div className="wa-card st-form">
        <h5>Envío y textos</h5>
        <div className="st-two">
          <div className="wa-field">
            <label htmlFor="se-ship">Costo de envío (Q)</label>
            <Input id="se-ship" type="number" min="0" max="500" step="0.01" value={form.SHIPPING_COST || ""} disabled={busy} onChange={set("SHIPPING_COST")} />
            <span className="wa-hint">Se suma a cada pedido pagado con tarjeta en la página.</span>
          </div>
          <div className="wa-field">
            <label htmlFor="se-cod-ship">Envío contra entrega (Q)</label>
            <Input id="se-cod-ship" type="number" min="0" max="500" step="0.01" value={form.COD_SHIPPING_COST || ""} disabled={busy} onChange={set("COD_SHIPPING_COST")} />
            <span className="wa-hint">Se suma a los pedidos contra entrega. Vacío = el mismo de tarjeta.</span>
          </div>
          <div className="wa-field">
            <label htmlFor="se-wa">WhatsApp</label>
            <Input id="se-wa" value={form.WHATSAPP_NUMBER || ""} maxLength={15} disabled={busy} onChange={set("WHATSAPP_NUMBER")} placeholder="50242748850" />
            <span className="wa-hint">Con código de país, sin espacios. Es el botón «Preguntar» de cada producto.</span>
          </div>
        </div>
        {FIELDS.map(([key, label, max, hint]) => (
          <div className="wa-field" key={key}>
            <label htmlFor={`se-${key}`}>{label}</label>
            <Input id={`se-${key}`} value={form[key] || ""} maxLength={max} disabled={busy} onChange={set(key)} />
            <span className="wa-hint">{hint} {(form[key] || "").length}/{max}</span>
          </div>
        ))}
        <div className="st-actions">
          <button type="button" className="wa-btn primary" disabled={busy || !dirty}
            onClick={() => save(Object.fromEntries(["SHIPPING_COST", "WHATSAPP_NUMBER", ...(form.COD_SHIPPING_COST ? ["COD_SHIPPING_COST"] : []), ...FIELDS.map((f) => f[0])].map((k) => [k, form[k] || ""])))}>
            Guardar
          </button>
          {dirty && <button type="button" className="wa-btn" disabled={busy} onClick={() => setForm(saved)}>Deshacer</button>}
          {busy && <Spinner size="sm" />}
        </div>
      </div>

      <div className="wa-card st-form">
        <h5>Descuento web</h5>
        <div className="wa-hint">Solo cambia el precio en la página, no en kioscos. Cada producto también lo tiene en su ficha. 0 = quitar.</div>
        <div className="st-two">
          <div className="wa-field">
            <label htmlFor="dc-scope">A qué productos</label>
            <Input id="dc-scope" type="select" value={discount.scope} disabled={busy} onChange={(e) => setDiscount({ ...discount, scope: e.target.value })}>
              <option value="ALL">Todos los publicados</option>
              <option value="DEPARTMENT">Una categoría</option>
              <option value="SECTION">Una sección</option>
            </Input>
          </div>
          <div className="wa-field">
            <label htmlFor="dc-pct">Descuento (%)</label>
            <Input id="dc-pct" type="number" min="0" max="90" value={discount.percent} disabled={busy}
              onChange={(e) => setDiscount({ ...discount, percent: e.target.value })} />
          </div>
        </div>
        {discount.scope !== "ALL" && (
          <div className="st-two">
            <div className="wa-field">
              <label htmlFor="dc-dep">Categoría</label>
              <Input id="dc-dep" type="select" value={discount.department} disabled={busy}
                onChange={(e) => setDiscount({ ...discount, department: e.target.value, section: "" })}>
                {Object.entries(CATEGORIES).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}
              </Input>
            </div>
            {discount.scope === "SECTION" && (
              <div className="wa-field">
                <label htmlFor="dc-sec">Sección</label>
                <Input id="dc-sec" type="select" value={discount.section} disabled={busy} onChange={(e) => setDiscount({ ...discount, section: e.target.value })}>
                  <option value="">Elige…</option>
                  {sections.map((s) => <option key={s} value={s}>{capital(s)}</option>)}
                </Input>
              </div>
            )}
          </div>
        )}
        <div className="st-actions">
          <button type="button" className="wa-btn primary" onClick={applyDiscount}
            disabled={busy || discount.percent === "" || (discount.scope === "SECTION" && !discount.section)}>
            Aplicar
          </button>
        </div>
      </div>

      <StoreNotices />

      <div className="wa-card st-form">
        <h5>Medición de visitas y ventas</h5>
        <div className="wa-hint">
          Con estos códigos la página le avisa a Google y a Meta qué se ve, qué se agrega al carrito y qué se compra. Nunca en la pantalla
          donde se escribe la tarjeta, y nunca con el nombre, teléfono o dirección del cliente. Vacío = apagado.
        </div>
        <div className="st-two">
          <div className="wa-field">
            <label htmlFor="se-ga">Google Analytics</label>
            <Input id="se-ga" value={form.GA_ID || ""} maxLength={16} disabled={busy} placeholder="G-AB12CD34EF"
              onChange={(e) => setForm({ ...form, GA_ID: e.target.value.trim().toUpperCase() })} />
            <span className="wa-hint">El «ID de medición», empieza con G-.</span>
          </div>
          <div className="wa-field">
            <label htmlFor="se-pixel">Píxel de Meta (Facebook e Instagram)</label>
            <Input id="se-pixel" value={form.META_PIXEL_ID || ""} maxLength={20} disabled={busy} placeholder="123456789012345"
              onChange={(e) => setForm({ ...form, META_PIXEL_ID: e.target.value.replace(/\D/g, "") })} />
            <span className="wa-hint">Solo el número del píxel.</span>
          </div>
          <div className="wa-field">
            <label htmlFor="se-ga-property">ID de la propiedad de Analytics (para el dashboard)</label>
            <Input id="se-ga-property" value={form.GA_PROPERTY_ID || ""} maxLength={15} disabled={busy} placeholder="123456789"
              onChange={(e) => setForm({ ...form, GA_PROPERTY_ID: e.target.value.replace(/\D/g, "") })} />
            <span className="wa-hint">
              Solo números; está en Analytics &gt; Administrar &gt; Detalles de la propiedad. Con esto Core lee las visitas y las
              muestra en Dashboard de ventas &gt; Online. No cambia nada en la página.
            </span>
          </div>
        </div>
        <div className="st-actions">
          <button type="button" className="wa-btn primary"
            disabled={busy || ((form.GA_ID || "") === (saved.GA_ID || "") && (form.META_PIXEL_ID || "") === (saved.META_PIXEL_ID || "")
              && (form.GA_PROPERTY_ID || "") === (saved.GA_PROPERTY_ID || ""))}
            onClick={() => save({ GA_ID: form.GA_ID || "", META_PIXEL_ID: form.META_PIXEL_ID || "", GA_PROPERTY_ID: form.GA_PROPERTY_ID || "" })}>
            Guardar códigos
          </button>
        </div>
      </div>
    </div>
  );
}

export default StoreSettings;
