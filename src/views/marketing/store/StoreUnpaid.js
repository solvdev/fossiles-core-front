import React, { useCallback, useEffect, useState } from "react";
import { Spinner } from "reactstrap";
import { getUnpaidCarts, sendCartReminder, setCartContacted } from "services/storeOrderService";
import { showError, showSuccess } from "utils/notificationHelper";
import { count, money } from "./storeHelpers";

const day = (iso) => (iso ? `${iso.slice(0, 10).split("-").reverse().join("/")} ${iso.slice(11, 16)}` : "Sin fecha");

/** Pedidos que llegaron al pago en la página y no se pagaron, para escribirle al cliente. */
function StoreUnpaid() {
  const [carts, setCarts] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try {
      setCarts(await getUnpaidCarts());
    } catch (e) {
      setCarts([]);
      showError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const mark = async (cart, contacted) => {
    setBusy(cart.id);
    try {
      await setCartContacted(cart.id, contacted);
      await load();
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const send = async (cart) => {
    if (!window.confirm(`¿Enviar el mensaje de WhatsApp a ${cart.customerName} (${cart.phone})?`)) return;
    setBusy(cart.id);
    try {
      await sendCartReminder(cart.id);
      showSuccess("Mensaje enviado. Lo ves en Conversaciones.");
      await load();
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(null);
    }
  };

  if (!carts) return <div className="wa-card"><Spinner size="sm" /> Cargando…</div>;
  const waiting = carts.filter((c) => !c.contactedAt);

  return (
    <div className="wa-card">
      <div className="st-tools mb-3">
        <strong>{count(waiting.length, "cliente por escribir", "clientes por escribir")}</strong>
        <span className="wa-hint">Llegaron a pagar en la página y no terminaron. El botón les manda la plantilla «Dejaste tu pedido sin terminar» desde el WhatsApp de la empresa. Si después pagan, salen solos de esta lista. Se guardan 30 días.</span>
      </div>
      {carts.length === 0 && <div className="wa-empty">Nadie ha dejado un pedido sin terminar.</div>}
      {carts.length > 0 && (
        <div className="wa-table-wrap">
          <table className="wa-table">
            <thead>
              <tr><th>Fecha</th><th>Cliente</th><th>Lo que quería</th><th className="num">Total</th><th /></tr>
            </thead>
            <tbody>
              {carts.map((c) => (
                <tr key={c.id}>
                  <td>{day(c.date)}<div className="sub">{c.orderNumber}</div></td>
                  <td>{c.customerName}<div className="sub">{c.phone}</div></td>
                  <td>
                    {c.items.map((i) => `${i.quantity} × ${i.name}${i.color ? `, ${i.color}` : ""}`).join(" · ") || <span className="sub">Sin detalle</span>}
                  </td>
                  <td className="num">{money(c.total)}</td>
                  <td>
                    <div className="st-actions">
                      {!c.contactedAt && (
                        <button type="button" className="wa-btn sm primary" disabled={busy === c.id} onClick={() => send(c)}>Enviar WhatsApp</button>
                      )}
                      {c.contactedAt
                        ? <button type="button" className="wa-btn sm" disabled={busy === c.id} onClick={() => mark(c, false)}>Ya le escribí ✓</button>
                        : <button type="button" className="wa-btn sm" disabled={busy === c.id} onClick={() => mark(c, true)}>Marcar como escrito</button>}
                    </div>
                    {c.contactedAt && <div className="sub">Escrito el {day(c.contactedAt)}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default StoreUnpaid;
