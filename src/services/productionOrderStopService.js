import { getAuthHeader } from "./authService";

/**
 * Parar una orden de producción y dejar un remanente. Base: /api/production-orders/{id}/stop.
 * Lo parado sale de la cantidad de la línea y queda guardado para reanudarlo después.
 */

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:8080/api";

const parseJson = async (response, fallbackMessage) => {
  if (response.ok) return response.json().catch(() => null);
  const errorData = await response.json().catch(() => ({}));
  throw new Error(errorData.message || errorData.error || errorData.detail || fallbackMessage);
};

const post = (url, body) =>
  fetch(url, {
    method: "POST",
    headers: { ...getAuthHeader(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** Líneas con lo pedido, el mínimo que debe seguir, lo parado y los movimientos. */
export const getOrderStopView = async (orderId) => {
  const response = await fetch(`${API_URL}/production-orders/${orderId}/stop`, { headers: getAuthHeader() });
  return parseJson(response, "No se pudo cargar la orden.");
};

/** lines: [{ itemId, keep: { talla: cantidadQueSigue } }]; la talla "" es la línea sin tallas. */
export const stopOrder = async (orderId, reason, lines) => {
  const response = await post(`${API_URL}/production-orders/${orderId}/stop`, { reason, lines });
  return parseJson(response, "No se pudo parar la orden.");
};

/** lines: [{ itemId, sizes: { talla: cantidadQueRegresa } }]. */
export const resumeOrder = async (orderId, reason, lines) => {
  const response = await post(`${API_URL}/production-orders/${orderId}/stop/resume`, { reason, lines });
  return parseJson(response, "No se pudo reanudar.");
};
