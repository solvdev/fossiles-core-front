import React, { useCallback, useEffect, useState } from "react";
import { askStoreOrder, confirmStoreOrder, discardStoreOrder, getStoreOrdersToConfirm } from "../../services/onlineSaleService";
import "./BotOrdersPanel.css";

const REFRESH_MS = 60000;

const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const when = (v) => {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString("es-GT", { dateStyle: "short", timeStyle: "short" });
};

/** Mensaje ya escrito para WhatsApp: confirmar el pedido o pedir el número de autorización del pago. */
const waLink = (order) => {
  const digits = String(order.phone || "").replace(/\D/g, "");
  if (!digits) return null;
  const name = String(order.customer_name || "").trim().split(/\s+/)[0] || "";
  const hello = `Hola${name ? ` ${name}` : ""}, te escribimos de Fossiles.`;
  const text = order.paid
    ? `${hello} Recibimos tu pedido ${order.store_order_id} y tu pago por ${money(order.total)}. Para confirmarlo, ¿nos compartes el número de autorización que aparece en tu comprobante de pago?`
    : `${hello} Recibimos tu pedido ${order.store_order_id} contra entrega por ${money(order.total)}. ¿Nos confirmas que lo enviemos a: ${order.address || "tu dirección"}?`;
  return `https://wa.me/${digits.length === 8 ? `502${digits}` : digits}?text=${encodeURIComponent(text)}`;
};

const WA_STATUS = {
  EN_COLA: "por salir", ENVIADO: "enviado", ENTREGADO: "entregado", LEIDO: "leído",
  FALLIDO: "no se pudo entregar", OMITIDO: "no se envió", CANCELADO: "no se envió",
};

/** Lo que el bot ya le escribió al cliente por WhatsApp y lo que contestó. Sin mensaje del bot no se muestra nada. */
function WhatsAppReply({ order }) {
  if (!order.waStatus) return null;
  const failed = ["FALLIDO", "OMITIDO", "CANCELADO"].includes(order.waStatus);
  const replies = order.waReplies || [];
  const asked = order.waAsked
    ? (order.paid ? "El bot le pidió el número de autorización" : "El bot le pidió confirmar su dirección")
    : "El bot le avisó que recibimos su pedido";
  return (
    <div className={`bo-wa ${failed ? "bad" : ""}`}>
      <div className="bo-wa-head">WhatsApp · {asked} ({WA_STATUS[order.waStatus] || order.waStatus})</div>
      {replies.length === 0 && (
        <div className="bo-wa-wait">{failed ? "Escríbele tú con el botón de abajo." : "El cliente aún no contesta."}</div>
      )}
      {replies.map((r, n) => <div className="bo-wa-msg" key={`${n}-${r.slice(0, 12)}`}>{r}</div>)}
      {order.paid && order.waAuthorization && (
        <div className={`bo-wa-check ${order.waMatches ? "ok" : "no"}`}>
          {order.waMatches
            ? `Autorización ${order.waAuthorization}: coincide con el cobro.`
            : `Mandó ${order.waAuthorization}, pero no coincide con el cobro. Pídele que lo revise.`}
        </div>
      )}
    </div>
  );
}

function StoreOrderCard({ order, canConfirm, onDone }) {
  const [authorization, setAuthorization] = useState("");
  const [typed, setTyped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(order.error || "");
  const authId = `so-auth-${order.id}`;

  // El número que mandó el cliente se pone solo en la casilla, mientras el asesor no haya escrito otro.
  useEffect(() => {
    if (!typed && order.waAuthorization) setAuthorization(order.waAuthorization);
  }, [order.waAuthorization, typed]);
  const link = waLink(order);

  const confirm = async () => {
    if (order.paid && !authorization.trim()) {
      setError("Escribe el número de autorización que te dé el cliente.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await confirmStoreOrder(order.id, authorization.trim());
      onDone(`Venta #${r.saleNumber} creada desde el pedido ${order.store_order_id} de la página.`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const askWithBot = async () => {
    if (order.waAsked && !window.confirm("El bot ya se lo pidió. ¿Mandarle el mensaje otra vez?")) return;
    setBusy(true);
    setError("");
    try {
      await askStoreOrder(order.id);
      onDone(`El bot le escribió a ${order.customer_name || "el cliente"}. Su respuesta aparecerá en el pedido.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    const warning = order.paid ? " Este pedido YA ESTÁ COBRADO con tarjeta: si lo descartas hay que anular el cobro en BAC." : "";
    const reason = window.prompt(`¿Por qué se descarta el pedido de ${order.customer_name || "este cliente"}? (no se crea venta)${warning}`);
    if (reason === null) return;
    if (order.paid && !reason.trim()) {
      setError("Escribe el motivo: el pedido ya está cobrado.");
      return;
    }
    setBusy(true);
    try {
      await discardStoreOrder(order.id, reason);
      onDone("Pedido de la página descartado.");
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <article className="bo-card" aria-labelledby={`so-name-${order.id}`}>
      <header className="bo-card-head">
        <div>
          <div className="bo-name" id={`so-name-${order.id}`}>{order.customer_name || "Sin nombre"}</div>
          <div className="bo-sub">{order.phone} · {when(order.created_at)} · pedido {order.store_order_id}</div>
        </div>
        <div className="bo-tags">
          <span className={`bo-tag ${order.paid ? "" : "warn"}`}>
            {order.paid ? `Pagado con tarjeta${order.cardLast4 ? ` ·· ${order.cardLast4}` : ""}` : "Contra entrega"}
          </span>
          <span className="bo-total">{money(order.total)}</span>
        </div>
      </header>

      <ul className="bo-items">
        {(order.items || []).map((it, n) => (
          <li key={`${it.name}-${it.color}-${it.size}-${n}`}>
            <span>{it.quantity} × {it.name}{it.color ? ` · ${it.color}` : ""}{it.size ? ` · talla ${it.size}` : ""}</span>
            <span className="bo-num">{money(Number(it.unitPrice) * Number(it.quantity))}</span>
          </li>
        ))}
        <li className="bo-ship">
          <span>Envío</span>
          <span className="bo-num">{money(order.shipping)}</span>
        </li>
      </ul>

      <dl className="bo-facts">
        <div><dt>Dirección</dt><dd>{order.address || "—"}</dd></div>
        <div><dt>NIT</dt><dd>{order.nit || "CF"}{order.email ? ` · ${order.email}` : ""}</dd></div>
        {order.promotion && <div><dt>Descuento</dt><dd>{order.promotion}</dd></div>}
        {order.giftWrap && <div><dt>Empaque</dt><dd>De regalo</dd></div>}
        {order.notes && <div><dt>Indicaciones</dt><dd>{order.notes}</dd></div>}
      </dl>

      <WhatsAppReply order={order} />

      {canConfirm ? (
        <div className="bo-actions">
          <button type="button" className="ol-btn" onClick={askWithBot} disabled={busy}>
            {order.waAsked ? "Volver a pedir con el bot" : order.paid ? "Pedir autorización con el bot" : "Pedir confirmación con el bot"}
          </button>
          {link && (
            <a className="ol-btn" href={link} target="_blank" rel="noopener noreferrer">
              Escribirle yo por WhatsApp
            </a>
          )}
          {order.paid && (
            <div className="bo-field grow">
              <label htmlFor={authId}>No. de autorización que da el cliente</label>
              <input id={authId} value={authorization} onChange={(e) => { setTyped(true); setAuthorization(e.target.value); }} disabled={busy}
                autoComplete="off" maxLength={40} onKeyDown={(e) => { if (e.key === "Enter") confirm(); }} />
            </div>
          )}
          <button type="button" className="ol-btn primary" onClick={confirm} disabled={busy}>
            {busy ? "Guardando…" : "Confirmar y crear venta"}
          </button>
          <button type="button" className="ol-btn quiet" onClick={discard} disabled={busy}>Descartar</button>
        </div>
      ) : (
        <p className="bo-sub">Necesitas permiso para crear ventas en línea para confirmarlo.</p>
      )}
      {error && <p className="bo-error" role="alert">{error}</p>}
    </article>
  );
}

/**
 * Ventas en línea: pedidos de la página (con tarjeta o contra entrega) que esperan confirmación con el cliente.
 * No son ventas todavía: al confirmarlos se crean como venta normal. Con tarjeta se pide el número de autorización.
 */
function StoreOrdersPanel({ canConfirm, onCreated }) {
  const [orders, setOrders] = useState([]);
  const [open, setOpen] = useState(true);

  const load = useCallback(async () => {
    try {
      setOrders((await getStoreOrdersToConfirm()) || []);
    } catch (e) {
      // Sin la tabla o sin conexión el panel simplemente no aparece.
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
    <section className="bo-panel" aria-label="Pedidos de la página por confirmar">
      <button type="button" className="bo-bar" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="bo-dot" aria-hidden="true" />
        <strong>{orders.length} {orders.length === 1 ? "pedido de la página espera" : "pedidos de la página esperan"} confirmación</strong>
        <span className="bo-hint">Confirma con el cliente; con tarjeta se necesita el número de autorización</span>
        <span className="bo-toggle">{open ? "Ocultar" : "Ver"}</span>
      </button>
      {open && (
        <div className="bo-list">
          {orders.map((o) => <StoreOrderCard key={o.id} order={o} canConfirm={canConfirm} onDone={done} />)}
        </div>
      )}
    </section>
  );
}

export default StoreOrdersPanel;
