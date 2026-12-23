import { getAuthHeader } from "./authService";

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:8080/api";
const BASE = "/special-outflows";

async function apiRequest(path, { method = "GET", body } = {}) {
  const response = await fetch(`${API_URL}${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const detail = errorData.message || errorData.error || errorData.detail;
    throw new Error(detail || `Error en salidas especiales (${response.status})`);
  }
  return response.json();
}

/** Salidas especiales entre from y to (AAAA-MM-DD). */
export const getSpecialOutflows = (from, to) =>
  apiRequest(`?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);

/** Motivos y existencia de Bodega PT y Devoluciones para registrar una salida. */
export const getSpecialOutflowOptions = () => apiRequest("/options");

export const createSpecialOutflow = (outflow) => apiRequest("", { method: "POST", body: outflow });

/** Reingresa a su bodega lo que regresó de una salida (muestra, fotos). */
export const returnSpecialOutflow = (id, quantity, note) =>
  apiRequest(`/${id}/return`, { method: "POST", body: { quantity, note } });
