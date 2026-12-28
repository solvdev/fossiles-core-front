import React, { useState } from "react";
import { confirmBotOrder } from "services/onlineSaleService";

const METHODS = [
  ["DEPOSITO", "Depósito o transferencia"],
  ["VISALINK", "Tarjeta por VisaLink"],
  ["CONTRA_ENTREGA", "Contra entrega"],
];
const REFERENCE_LABEL = {
  DEPOSITO: "No. de boleta o transferencia",
  VISALINK: "No. de autorización VisaLink",
};

const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Pedido que tomó el bot y sigue sin confirmar. El asesor valida el número del pago y lo confirma aquí mismo (o en
 * Ventas en línea): hasta entonces se crea la venta y al cliente le llega el mensaje de «pedido confirmado».
 */
export default function WaPendingOrder({ order, canConfirm, onDone }) {
  const [method, setMethod] = useState(order.payment_method);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(order.error || "");
  const needsRef = method !== "CONTRA_ENTREGA";
  const refId = `wa-po-ref-${order.id}`;
  const methodId = `wa-po-method-${order.id}`;

  const confirm = async () => {
    if (needsRef && !reference.trim()) {
      setError(`Escribe el ${REFERENCE_LABEL[method].toLowerCase()}.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await confirmBotOrder(order.id, { reference: reference.trim(), paymentMethod: method });
      onDone(r);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="wa-banner warn wa-pending-order">
      <div className="wa-po-text">
        <b>Pedido del bot por confirmar · {money(order.total)}</b>
        {order.test_mode && <span> (modo de prueba)</span>}
        {(order.items || []).length > 0 && <div>{order.items.join(" · ")}</div>}
        <div>Al cliente todavía no se le ha dicho «confirmado»: se le avisa cuando lo confirmes.</div>
        {error && <div className="wa-po-error" role="alert">{error}</div>}
      </div>
      {canConfirm ? (
        <div className="wa-po-form">
          <label className="sr-only" htmlFor={methodId}>Forma de pago</label>
          <select id={methodId} value={method} onChange={(e) => setMethod(e.target.value)} disabled={busy}>
            {METHODS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
          {needsRef && (
            <>
              <label className="sr-only" htmlFor={refId}>{REFERENCE_LABEL[method]}</label>
              <input id={refId} value={reference} onChange={(e) => setReference(e.target.value)} disabled={busy}
                placeholder={REFERENCE_LABEL[method]} maxLength={80} />
            </>
          )}
          <button type="button" className="wa-btn sm primary" onClick={confirm} disabled={busy}>
            {busy ? "Confirmando…" : needsRef ? "Validar pago y confirmar" : "Confirmar pedido"}
          </button>
        </div>
      ) : (
        <div>Tu usuario no tiene permiso para crear ventas en línea: lo confirma quien lo tenga.</div>
      )}
    </div>
  );
}
