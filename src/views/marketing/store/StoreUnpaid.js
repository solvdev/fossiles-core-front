import React, { useCallback, useEffect, useState } from "react";
import { Spinner } from "reactstrap";
import { getUnpaidCarts, setCartContacted } from "services/storeOrderService";
import { showError } from "utils/notificationHelper";
import { count, money } from "./storeHelpers";

const day = (iso) => (iso ? `${iso.slice(0, 10).split("-").reverse().join("/")} ${iso.slice(11, 16)}` : "Sin fecha");

/** Enlace de WhatsApp con el mensaje ya escrito. El número va con 502 si viene de 8 dígitos. */
const whatsapp = (cart) => {
  const digits = (cart.phone || "").replace(/\D/g, "");
  const number = digits.length === 8 ? `502${digits}` : digits;
  const first = (cart.customerName || "").trim().split(/\s+/)[0] || "";
  const products = cart.items.map((i) => i.name).filter(Boolean).slice(0, 3).join(", ");
  const text = `Hola ${first}, te escribimos de Fossiles. Vimos que dejaste un pedido sin terminar en nuestra página${products ? ` (${products})` : ""}. ¿Te ayudamos a completarlo?${cart.payUrl ? ` Tu carrito sigue aquí: ${cart.payUrl}` : ""}`;
  return `https://api.whatsapp.com/send?phone=${number}&text=${encodeURIComponent(text)}`;
};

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

  if (!carts) return <div className="wa-card"><Spinner size="sm" /> Cargando…</div>;
  const waiting = carts.filter((c) => !c.contactedAt);

  return (
    <div className="wa-card">
      <div className="st-tools mb-3">
        <strong>{count(waiting.length, "cliente por escribir", "clientes por escribir")}</strong>
        <span className="wa-hint">Llegaron a pagar en la página y no terminaron. Si después pagan, salen solos de esta lista. Se guardan 30 días.</span>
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
                      <a className="wa-btn sm primary" href={whatsapp(c)} target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>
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
