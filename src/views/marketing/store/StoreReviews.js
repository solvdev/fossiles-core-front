import React, { useCallback, useEffect, useState } from "react";
import { Spinner } from "reactstrap";
import { getReviews, setReviewStatus } from "services/storeOrderService";
import { showError } from "utils/notificationHelper";
import { count } from "./storeHelpers";

const FILTERS = [
  ["PENDING", "Por revisar"],
  ["APPROVED", "Publicadas"],
  ["REJECTED", "Ocultas"],
];
const day = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

/** Opiniones que dejan los clientes de la página. Ninguna sale publicada hasta que alguien la aprueba aquí. */
function StoreReviews() {
  const [status, setStatus] = useState("PENDING");
  const [reviews, setReviews] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try {
      setReviews(await getReviews(status));
    } catch (e) {
      setReviews([]);
      showError(e.message);
    }
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const change = async (review, next) => {
    setBusy(review.id);
    try {
      await setReviewStatus(review.id, next);
      await load();
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="st-list-head">
        <div className="wa-chips">
          {FILTERS.map(([key, label]) => (
            <button type="button" key={key} className={`wa-chip round ${status === key ? "is-on" : ""}`} aria-pressed={status === key}
              onClick={() => { setReviews(null); setStatus(key); }}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="wa-card">
        {!reviews && <><Spinner size="sm" /> Cargando…</>}
        {reviews && (
          <div className="st-tools mb-3">
            <strong>{count(reviews.length, "opinión", "opiniones")}</strong>
            <span className="wa-hint">Solo opinan clientes que compraron ese producto en la página. Al publicar, sale en el producto en un minuto.</span>
          </div>
        )}
        {reviews && reviews.length === 0 && <div className="wa-empty">No hay opiniones aquí.</div>}
        {reviews && reviews.length > 0 && (
          <div className="wa-table-wrap">
            <table className="wa-table">
              <thead>
                <tr><th>Fecha</th><th>Producto</th><th>Estrellas</th><th>Opinión</th><th /></tr>
              </thead>
              <tbody>
                {reviews.map((r) => (
                  <tr key={r.id}>
                    <td>{day(r.date)}<div className="sub">{r.orderNumber}</div></td>
                    <td>{r.productName || `Producto ${r.productId}`}</td>
                    <td><span className="st-stars" aria-label={`${r.rating} de 5`}>{"★".repeat(r.rating)}</span><span className="sub"> {r.rating}/5</span></td>
                    <td className="wa-body-cell">{r.comment || <span className="sub">Sin comentario</span>}<div className="sub">{r.customerName}</div></td>
                    <td>
                      <div className="st-actions">
                        {r.status !== "APPROVED" && <button type="button" className="wa-btn sm primary" disabled={busy === r.id} onClick={() => change(r, "APPROVED")}>Publicar</button>}
                        {r.status !== "REJECTED" && <button type="button" className="wa-btn sm" disabled={busy === r.id} onClick={() => change(r, "REJECTED")}>{r.status === "APPROVED" ? "Quitar de la página" : "No publicar"}</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

export default StoreReviews;
