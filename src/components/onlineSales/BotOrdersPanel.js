import React, { useCallback, useEffect, useState } from "react";
import { askBotOrderPayment, confirmBotOrder, discardBotOrder, getBotOrders } from "../../services/onlineSaleService";
import "./BotOrdersPanel.css";

const METHODS = [
  ["DEPOSITO", "Depósito o transferencia"],
  ["VISALINK", "Tarjeta por VisaLink"],
  ["CONTRA_ENTREGA", "Contra entrega"],
];
const METHOD_LABEL = Object.fromEntries(METHODS);
const REFERENCE_LABEL = {
  DEPOSITO: "No. de boleta o transferencia",
  VISALINK: "No. de autorización VisaLink",
};
// Lo que el botón le pide al cliente, según la forma de pago con la que quedó el pedido.
const ASK_LABEL = {
  DEPOSITO: "Pedir la boleta al cliente",
  VISALINK: "Pedir la autorización al cliente",
};
const REFRESH_MS = 60000;

const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const when = (v) => {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString("es-GT", { dateStyle: "short", timeStyle: "short" });
};

const waLink = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits ? `https://wa.me/${digits.length === 8 ? `502${digits}` : digits}` : null;
};

function BotOrderCard({ order, canConfirm, onDone }) {
  const data = order.data || {};
  const [method, setMethod] = useState(order.payment_method);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(order.error || "");
  const [askedAt, setAskedAt] = useState(order.asked_at || null);
  const needsRef = method !== "CONTRA_ENTREGA";
  const refId = `bo-ref-${order.id}`;
  const link = waLink(order.phone);

  const confirm = async () => {
    if (needsRef && !reference.trim()) {
      setError(`Escribe el ${REFERENCE_LABEL[method].toLowerCase()}.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await confirmBotOrder(order.id, { reference: reference.trim(), paymentMethod: method });
      onDone(`Venta #${r.saleNumber} creada desde el pedido del bot de ${order.customer_name || "WhatsApp"}. ${
        r.customerTold ? "Al cliente ya le llegó el aviso de pedido confirmado." : "No se le pudo avisar por el chat: escríbele tú."}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  // Recordatorio: el pedido se queda igual, solo sale el mensaje por WhatsApp.
  const ask = async () => {
    setBusy(true);
    setError("");
    try {
      await askBotOrderPayment(order.id);
      setAskedAt(new Date().toISOString());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    const reason = window.prompt(`¿Por qué se descarta el pedido de ${order.customer_name || "este cliente"}? (no se crea venta)`);
    if (reason === null) return;
    setBusy(true);
    try {
      await discardBotOrder(order.id, reason);
      onDone("Pedido del bot descartado.");
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <article className="bo-card" aria-labelledby={`bo-name-${order.id}`}>
      <header className="bo-card-head">
        <div>
          <div className="bo-name" id={`bo-name-${order.id}`}>{order.customer_name || "Sin nombre"}</div>
          <div className="bo-sub">
            {link ? <a href={link} target="_blank" rel="noopener noreferrer">{order.phone}</a> : order.phone} · {when(order.created_at)} · pedido #{order.id}
          </div>
        </div>
        <div className="bo-tags">
          {order.test_mode && <span className="bo-tag warn" title="Se tomó con el modo de envío en Prueba">Prueba</span>}
          <span className="bo-tag">{METHOD_LABEL[order.payment_method] || order.payment_method}</span>
          <span className="bo-total">{money(order.total)}</span>
        </div>
      </header>

      <ul className="bo-items">
        {(data.items || []).map((it) => (
          <li key={`${it.productId}-${it.colorName}-${it.size}`}>
            <span>{it.quantity} × {it.name}{it.colorName ? ` · ${it.colorName}` : ""}{it.size ? ` · talla ${it.size}` : ""}</span>
            <span className="bo-num">{money(Number(it.unitPrice) * Number(it.quantity))}</span>
          </li>
        ))}
        <li className="bo-ship">
          <span>Envío</span>
          <span className="bo-num">{money(data.shipping)}</span>
        </li>
      </ul>

      <dl className="bo-facts">
        <div><dt>Dirección</dt><dd>{[data.address, data.department].filter(Boolean).join(", ") || "—"}</dd></div>
        {data.directions && <div><dt>Indicaciones</dt><dd>{data.directions}</dd></div>}
        <div>
          <dt>NIT</dt>
          <dd>
            {data.nit || "CF"}
            {data.nitStatus === "VERIFICADO" && data.invoiceName && <> · {data.invoiceName} <span className="bo-ok">✓ SAT</span></>}
            {data.nitStatus === "SIN_VERIFICAR" && <span className="bo-warn"> · sin verificar en SAT, revísalo antes de facturar</span>}
            {data.email ? ` · ${data.email}` : ""}
          </dd>
        </div>
        {data.giftWrap && <div><dt>Empaque</dt><dd>De regalo</dd></div>}
        {data.notes && <div><dt>Notas</dt><dd>{data.notes}</dd></div>}
      </dl>

      {canConfirm ? (
        <div className="bo-actions">
          <div className="bo-field">
            <label htmlFor={`bo-m-${order.id}`}>Forma de pago</label>
            <select id={`bo-m-${order.id}`} value={method} onChange={(e) => setMethod(e.target.value)} disabled={busy}>
              {METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          {needsRef && (
            <div className="bo-field grow">
              <label htmlFor={refId}>{REFERENCE_LABEL[method]}</label>
              <input id={refId} value={reference} onChange={(e) => setReference(e.target.value)} disabled={busy}
                autoComplete="off" maxLength={80} onKeyDown={(e) => { if (e.key === "Enter") confirm(); }} />
            </div>
          )}
          <button type="button" className="ol-btn primary" onClick={confirm} disabled={busy}>
            {busy ? "Guardando…" : "Confirmar y crear venta"}
          </button>
          {ASK_LABEL[order.payment_method] && (
            <button type="button" className="ol-btn" onClick={ask} disabled={busy}
              title="Le escribe por WhatsApp pidiéndole el número para confirmar su pago">
              {ASK_LABEL[order.payment_method]}
            </button>
          )}
          <button type="button" className="ol-btn quiet" onClick={discard} disabled={busy}>Descartar</button>
        </div>
      ) : (
        <p className="bo-sub">Necesitas permiso para crear ventas en línea para confirmarlo.</p>
      )}
      {askedAt && <p className="bo-sub" role="status">Se le pidió por WhatsApp el {when(askedAt)}.</p>}
      {error && <p className="bo-error" role="alert">{error}</p>}
    </article>
  );
}

/**
 * Ventas en línea: pedidos que tomó el bot de WhatsApp con depósito o VisaLink (o en modo de prueba). No son ventas
 * todavía: al confirmarlos con la boleta o la autorización se crean como venta normal. Contra entrega también se confirma aquí.
 */
function BotOrdersPanel({ canConfirm, onCreated }) {
  const [orders, setOrders] = useState([]);
  const [open, setOpen] = useState(true);

  const load = useCallback(async () => {
    try {
      setOrders((await getBotOrders()) || []);
    } catch (e) {
      // Sin la tabla del bot o sin conexión el panel simplemente no aparece.
      setOrders([]);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const done = (message) => {
    load();
    if (onCreated) onCreated(message);
  };

  if (orders.length === 0) return null;

  return (
    <section className="bo-panel" aria-label="Pedidos del bot por confirmar">
      <button type="button" className="bo-bar" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="bo-dot" aria-hidden="true" />
        <strong>{orders.length} {orders.length === 1 ? "pedido del bot de WhatsApp espera" : "pedidos del bot de WhatsApp esperan"} confirmar el pago</strong>
        <span className="bo-hint">Pon la boleta o la autorización y se crea la venta</span>
        <span className="bo-toggle">{open ? "Ocultar" : "Ver"}</span>
      </button>
      {open && (
        <div className="bo-list">
          {orders.map((o) => <BotOrderCard key={o.id} order={o} canConfirm={canConfirm} onDone={done} />)}
        </div>
      )}
    </section>
  );
}

export default BotOrdersPanel;
