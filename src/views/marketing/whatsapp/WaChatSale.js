import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { createChatSale, getChatSalePrefill, getChatSaleProduct, PAYMENT_METHODS, quoteChatSale, SALESPERSONS, SHIPPING_CARRIERS, SOCIAL_NETWORKS } from "services/onlineSaleService";
import { formatWaShort, lookupWaProducts } from "services/whatsappService";
import { showError } from "utils/notificationHelper";

const SALESPERSON_KEY = "wa-chat-salesperson";
const q = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const uid = () => `${Date.now()}-${Math.random()}`;

const ORIGIN = {
  REMARKETING: "una oferta de remarketing",
  CAMPANA: "una campaña",
  CUMPLE: "la felicitación de cumpleaños",
};

const emptyForm = () => ({
  paymentMethod: "CONTRA_ENTREGA",
  paymentAuthorization: "",
  customerCode: "",
  customerName: "",
  phone: "",
  phone2: "",
  address: "",
  nit: "",
  email: "",
  packaging: false,
  shippingCost: "",
  socialNetwork: "WHATSAPP",
  shippingCarrier: "FORZA_DELIVERY",
  salesperson: localStorage.getItem(SALESPERSON_KEY) || "",
  notes: "",
});

/** Lo que espera el servidor: los campos vacíos no se mandan y cada renglón lleva solo lo que se guarda. */
const toRequest = (form, lines) => ({
  ...form,
  customerCode: form.customerCode.trim() || null,
  shippingCost: form.shippingCost === "" ? null : Number(form.shippingCost),
  items: lines.map((l) => ({
    productId: l.product.id,
    colorId: l.colorId ? Number(l.colorId) : null,
    size: l.size || null,
    quantity: Number(l.quantity) || 1,
    unitPrice: l.unitPrice === "" ? null : Number(l.unitPrice),
  })),
});

/** Buscador de productos: al elegir uno se agrega un renglón. */
function ProductSearch({ onPick }) {
  const [text, setText] = useState("");
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (text.trim().length < 2) {
      setOptions([]);
      setLoading(false);
      return undefined;
    }
    let alive = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const rows = await lookupWaProducts(text.trim());
        if (alive) setOptions(rows || []);
      } catch (err) {
        if (alive) showError(err.message);
      } finally {
        if (alive) setLoading(false);
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [text]);

  const pick = (p) => {
    onPick(p);
    setText("");
    setOptions([]);
  };

  return (
    <div className="wa-sale-search">
      <label htmlFor="wa-sale-product" className="wa-sr">Buscar producto</label>
      <Input id="wa-sale-product" value={text} autoComplete="off" placeholder="Buscar producto por nombre o código"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && options.length > 0) {
            e.preventDefault();
            pick(options[0]);
          }
        }} />
      {text.trim().length >= 2 && (
        <div className="wa-sale-options">
          {loading && options.length === 0 && <div className="wa-hint p-2">Buscando…</div>}
          {!loading && options.length === 0 && <div className="wa-hint p-2">No hay productos con ese nombre.</div>}
          {options.map((p) => (
            <button key={p.id} type="button" onClick={() => pick(p)}>
              <span>{p.name}<small>{p.code}</small></span>
              <b>{q(p.sale_price)}</b>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Venta en línea desde el chat. El servidor pone la promoción vigente y el descuento del código; la venta queda ligada al
 * chat y al mensaje de remarketing que la originó, y por eso cuenta en Resultados.
 * draft / onDraft: lo escrito se conserva si el asesor cambia de chat y regresa.
 */
function WaChatSale({ contactId, draft, onDraft, onClose, onSaved }) {
  const [form, setForm] = useState(() => draft?.form || emptyForm());
  const [lines, setLines] = useState(() => draft?.lines || []);
  const [info, setInfo] = useState(null);
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    getChatSalePrefill(contactId)
      .then((data) => {
        if (!alive) return;
        setInfo(data || {});
        setForm((f) => ({
          ...f,
          customerName: f.customerName || data?.customerName || "",
          phone: f.phone || data?.phone || "",
          phone2: f.phone2 || data?.phone2 || "",
          address: f.address || data?.address || "",
          nit: f.nit || data?.nit || "",
          email: f.email || data?.email || "",
          socialNetwork: (!draft && data?.socialNetwork) || f.socialNetwork,
        }));
      })
      .catch((err) => {
        if (!alive) return;
        setInfo({});
        showError(err.message);
      });
    return () => {
      alive = false;
    };
  }, [contactId]);

  useEffect(() => {
    if (onDraft) onDraft(contactId, { form, lines });
  }, [form, lines]);

  // El total lo calcula el servidor (promoción + código). Se pide cada vez que cambia algo que lo mueve.
  const priceKey = JSON.stringify([
    lines.map((l) => [l.product.id, l.colorId, l.size, l.quantity, l.unitPrice]),
    form.paymentMethod, form.customerCode.trim(), form.shippingCost, form.phone,
  ]);
  useEffect(() => {
    if (lines.length === 0) {
      setQuote(null);
      setQuoteError("");
      setQuoting(false);
      return undefined;
    }
    let alive = true;
    setQuoting(true);
    const timer = setTimeout(async () => {
      try {
        const data = await quoteChatSale(contactId, toRequest(form, lines));
        if (!alive) return;
        setQuote(data);
        setQuoteError("");
      } catch (err) {
        if (!alive) return;
        setQuote(null);
        setQuoteError(err.message);
      } finally {
        if (alive) setQuoting(false);
      }
    }, 400);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [contactId, priceKey]);

  const set = (field) => (e) => {
    const { value } = e.target;
    setForm((f) => ({ ...f, [field]: value }));
  };

  const patchLine = (key, patch) => setLines((rows) => rows.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const addProduct = async (product) => {
    const key = uid();
    setLines((rows) => [...rows, { key, product, options: null, colorId: "", size: "", quantity: 1, unitPrice: "" }]);
    try {
      const options = await getChatSaleProduct(product.id);
      const common = (options?.colors || []).filter((c) => c.common);
      patchLine(key, { options, ...(common.length === 1 ? { colorId: String(common[0].id) } : {}) });
    } catch (err) {
      patchLine(key, { options: { colors: [], sizes: [] } });
      showError(err.message);
    }
  };

  const missing = [];
  if (lines.length === 0) missing.push("un producto");
  if (lines.some((l) => (l.options?.sizes || []).length > 0 && !l.size)) missing.push("la talla");
  if (lines.some((l) => (l.options?.colors || []).some((c) => c.common) && !l.colorId)) missing.push("el color");
  if (!form.customerName.trim()) missing.push("el nombre");
  if (form.phone.replace(/\D/g, "").length < 8) missing.push("el celular");
  if (!form.address.trim()) missing.push("la dirección");
  const badCode = quote?.codeStatus === "INVALID";
  const canSave = missing.length === 0 && quote && !quoting && !quoteError && !badCode && !saving && info?.ready !== false;

  /** Resumen para confirmarle el pedido al cliente; queda en la caja de texto y el asesor decide si lo manda. */
  const summaryOf = (sale) => {
    const items = lines.map((l, i) => {
      const color = (l.options?.colors || []).find((c) => String(c.id) === String(l.colorId));
      const detail = [color?.name?.toLowerCase(), l.size && `talla ${l.size}`].filter(Boolean).join(", ");
      const unit = sale.lines?.[i]?.unitPrice ?? l.product.sale_price;
      return `• ${l.quantity} × ${l.product.name}${detail ? ` (${detail})` : ""}: ${q(Number(unit) * Number(l.quantity))}`;
    });
    const pay = PAYMENT_METHODS.find((p) => p.value === form.paymentMethod)?.label || "";
    return [
      `¡Listo, ${form.customerName.trim().split(/\s+/)[0]}! Tu pedido quedó registrado ✅`,
      ...items,
      Number(sale.codeDiscount) > 0 ? `Ya incluye el descuento de tu código ${sale.code}.` : null,
      `Envío: ${q(sale.shipping)}`,
      `*Total: ${q(sale.total)}*`,
      `Pago: ${pay}`,
      `Entrega: ${form.address.trim()}`,
    ].filter(Boolean).join("\n");
  };

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const sale = await createChatSale(contactId, toRequest(form, lines));
      localStorage.setItem(SALESPERSON_KEY, form.salesperson);
      onSaved(contactId, sale, summaryOf(sale));
    } catch (err) {
      showError(err.message);
      setSaving(false);
    }
  };

  const origin = info?.origin;
  const defaultShipping = PAYMENT_METHODS.find((p) => p.value === form.paymentMethod)?.shipping ?? 15;
  const codeTone = quote?.codeStatus === "APPLIED" ? "ok" : badCode ? "bad" : "info";

  return (
    <aside className="wa-side wa-sale" aria-label="Registrar venta">
      <div className="wa-side-head">
        <div className="t">Registrar venta</div>
        <button type="button" className="wa-btn sm" onClick={onClose} disabled={saving}>Cerrar</button>
      </div>

      <div className="wa-side-body">
        {info?.ready === false && (
          <div className="wa-banner warn">Falta correr el script 10 de WhatsApp: todavía no se pueden guardar ventas desde aquí.</div>
        )}
        {origin && (
          <div className="wa-banner ok">
            Contesta a {ORIGIN[origin.purpose] || "un mensaje"}{origin.campaign ? ` «${origin.campaign}»` : ""} del {formatWaShort(origin.sent_at)}.
            La venta se cuenta como resultado de ese mensaje.
          </div>
        )}

        <section className="wa-sale-block">
          <h3>Productos</h3>
          <ProductSearch onPick={addProduct} />
          {lines.map((l, i) => {
            const colors = l.options?.colors || [];
            const common = colors.filter((c) => c.common);
            const others = colors.filter((c) => !c.common);
            const priced = quote?.lines?.length === lines.length ? quote.lines[i] : null;
            const cheaper = priced && Number(priced.unitPrice) < Number(priced.regularPrice);
            return (
              <div key={l.key} className="wa-sale-line">
                <div className="top">
                  <b>{l.product.name}</b>
                  <button type="button" className="wa-link danger" onClick={() => setLines((rows) => rows.filter((r) => r.key !== l.key))}>Quitar</button>
                </div>
                {!l.options ? <Spinner size="sm" /> : (
                  <div className="fields">
                    <div className="wa-field grow">
                      <label htmlFor={`wa-color-${l.key}`}>Color</label>
                      <Input id={`wa-color-${l.key}`} type="select" value={l.colorId} onChange={(e) => patchLine(l.key, { colorId: e.target.value })}>
                        <option value="">Elegir…</option>
                        {common.length > 0 && (
                          <optgroup label="De este producto">
                            {common.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </optgroup>
                        )}
                        <optgroup label={common.length > 0 ? "Otros colores" : "Colores"}>
                          {others.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </optgroup>
                      </Input>
                    </div>
                    {(l.options.sizes || []).length > 0 && (
                      <div className="wa-field">
                        <label htmlFor={`wa-size-${l.key}`}>Talla</label>
                        <Input id={`wa-size-${l.key}`} type="select" value={l.size} onChange={(e) => patchLine(l.key, { size: e.target.value })}>
                          <option value="">—</option>
                          {l.options.sizes.map((s) => <option key={s} value={s}>{s}</option>)}
                        </Input>
                      </div>
                    )}
                    <div className="wa-field narrow">
                      <label htmlFor={`wa-qty-${l.key}`}>Cant.</label>
                      <Input id={`wa-qty-${l.key}`} type="number" min="1" max="100" value={l.quantity}
                        onChange={(e) => patchLine(l.key, { quantity: e.target.value })} />
                    </div>
                    <div className="wa-field">
                      <label htmlFor={`wa-price-${l.key}`}>Precio c/u</label>
                      <Input id={`wa-price-${l.key}`} type="number" min="0" step="0.01" value={l.unitPrice}
                        placeholder={Number(l.product.sale_price || 0).toFixed(2)}
                        onChange={(e) => patchLine(l.key, { unitPrice: e.target.value })} />
                    </div>
                  </div>
                )}
                {cheaper && <div className="wa-hint">Con descuento: <b>{q(priced.unitPrice)}</b> c/u (normal {q(priced.regularPrice)})</div>}
              </div>
            );
          })}
        </section>

        <section className="wa-sale-block">
          <h3>Código de cliente</h3>
          <div className="wa-field">
            <label htmlFor="wa-sale-code" className="wa-sr">Código de cliente</label>
            <Input id="wa-sale-code" value={form.customerCode} maxLength={20} autoComplete="off" placeholder="FOS-XXXX (opcional)"
              onChange={(e) => setForm((f) => ({ ...f, customerCode: e.target.value.toUpperCase() }))} />
            {info?.customerCode && form.customerCode.trim() !== info.customerCode && (
              <div>
                <button type="button" className="wa-chip accent is-on" onClick={() => setForm((f) => ({ ...f, customerCode: info.customerCode }))}>
                  Usar {info.customerCode}
                </button>{" "}
                <span className="wa-hint">es el código de este cliente</span>
              </div>
            )}
            {(info?.discounts || []).length > 0 && <span className="wa-hint">Tiene vigente: {info.discounts.join(" · ")}</span>}
          </div>
          {quote?.codeStatus && (
            <div className={`wa-banner ${codeTone}`} role="status">
              {quote.codeStatus === "APPLIED" && <b>Descuento aplicado: {q(quote.codeDiscount)}. </b>}
              {quote.codeStatus === "REGISTERED" && <b>Queda registrado sin descuento. </b>}
              {quote.codeMessage}
            </div>
          )}
        </section>

        <section className="wa-sale-block">
          <h3>Cliente y entrega</h3>
          <div className="wa-field">
            <label htmlFor="wa-sale-name">Nombre</label>
            <Input id="wa-sale-name" value={form.customerName} maxLength={160} onChange={set("customerName")} />
          </div>
          <div className="wa-sale-two">
            <div className="wa-field">
              <label htmlFor="wa-sale-phone">Celular</label>
              <Input id="wa-sale-phone" value={form.phone} inputMode="tel" onChange={set("phone")} />
            </div>
            <div className="wa-field">
              <label htmlFor="wa-sale-phone2">Otro teléfono</label>
              <Input id="wa-sale-phone2" value={form.phone2} inputMode="tel" onChange={set("phone2")} />
            </div>
          </div>
          <div className="wa-field">
            <label htmlFor="wa-sale-address">Dirección completa</label>
            <Input id="wa-sale-address" type="textarea" rows={2} value={form.address} onChange={set("address")}
              placeholder="Calle, zona, municipio y departamento" />
          </div>
          <div className="wa-sale-two">
            <div className="wa-field">
              <label htmlFor="wa-sale-nit">NIT</label>
              <Input id="wa-sale-nit" value={form.nit} placeholder="CF" onChange={set("nit")} />
            </div>
            <div className="wa-field">
              <label htmlFor="wa-sale-email">Correo</label>
              <Input id="wa-sale-email" type="email" value={form.email} onChange={set("email")} />
            </div>
          </div>
        </section>

        <section className="wa-sale-block">
          <h3>Pago y envío</h3>
          <div className="wa-sale-two">
            <div className="wa-field">
              <label htmlFor="wa-sale-pay">Forma de pago</label>
              <Input id="wa-sale-pay" type="select" value={form.paymentMethod} onChange={set("paymentMethod")}>
                {PAYMENT_METHODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Input>
            </div>
            <div className="wa-field">
              <label htmlFor="wa-sale-ship">Envío (Q)</label>
              <Input id="wa-sale-ship" type="number" min="0" step="0.01" value={form.shippingCost}
                placeholder={defaultShipping.toFixed(2)} onChange={set("shippingCost")} />
            </div>
          </div>
          {!form.paymentMethod.startsWith("CONTRA_ENTREGA") && (
            <div className="wa-field">
              <label htmlFor="wa-sale-auth">Autorización o boleta</label>
              <Input id="wa-sale-auth" value={form.paymentAuthorization} maxLength={80} onChange={set("paymentAuthorization")} />
            </div>
          )}
          <div className="wa-sale-two">
            <div className="wa-field">
              <label htmlFor="wa-sale-seller">Vendedor</label>
              <Input id="wa-sale-seller" type="select" value={form.salesperson} onChange={set("salesperson")}>
                <option value="">Sin vendedor</option>
                {SALESPERSONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Input>
            </div>
            <div className="wa-field">
              <label htmlFor="wa-sale-net">Por dónde entró</label>
              <Input id="wa-sale-net" type="select" value={form.socialNetwork} onChange={set("socialNetwork")}>
                {SOCIAL_NETWORKS.filter((s) => s.value !== "WEB").map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Input>
            </div>
          </div>
          <div className="wa-field">
            <label htmlFor="wa-sale-carrier">Transporte</label>
            <Input id="wa-sale-carrier" type="select" value={form.shippingCarrier} onChange={set("shippingCarrier")}>
              {SHIPPING_CARRIERS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Input>
          </div>
          <label className="wa-sale-check">
            <input type="checkbox" checked={form.packaging} onChange={(e) => setForm((f) => ({ ...f, packaging: e.target.checked }))} />
            Lleva empaque de regalo
          </label>
          <div className="wa-field">
            <label htmlFor="wa-sale-notes">Notas</label>
            <Input id="wa-sale-notes" type="textarea" rows={2} maxLength={1400} value={form.notes} onChange={set("notes")} />
          </div>
        </section>
      </div>

      <div className="wa-sale-foot">
        {quoteError && <div className="wa-error" role="alert">{quoteError}</div>}
        {quote && (
          <dl className={quoting ? "is-busy" : ""}>
            <div><dt>Productos</dt><dd>{q(quote.subtotal)}</dd></div>
            {Number(quote.promotionDiscount) > 0 && <div className="off"><dt>{quote.promotionName || "Promoción"}</dt><dd>−{q(quote.promotionDiscount)}</dd></div>}
            {Number(quote.codeDiscount) > 0 && <div className="off"><dt>Código {quote.code}</dt><dd>−{q(quote.codeDiscount)}</dd></div>}
            <div><dt>Envío</dt><dd>{q(quote.shipping)}</dd></div>
            <div className="total"><dt>Total</dt><dd>{q(quote.total)}</dd></div>
          </dl>
        )}
        <button type="button" className="wa-btn primary" onClick={save} disabled={!canSave}>
          {saving || quoting ? <Spinner size="sm" /> : "Guardar venta"}
        </button>
        {missing.length > 0 && <div className="wa-hint">Falta {missing.join(", ")}.</div>}
      </div>
    </aside>
  );
}

export default WaChatSale;
