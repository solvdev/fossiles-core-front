import { getAuthHeader } from "./authService";

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:8080/api";
const BASE = "/employee-discounts";

async function apiRequest(path, { method = "GET", body } = {}) {
  const response = await fetch(`${API_URL}${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const detail = errorData.message || errorData.error || errorData.detail;
    throw new Error(detail || `Error en descuentos a empleados (${response.status})`);
  }
  return response.json();
}

/** Descuentos de una quincena de cobro: half 1 = del 1 al 15, 2 = del 16 a fin de mes. */
export const getDiscounts = (year, month, half) => apiRequest(`?year=${year}&month=${month}&half=${half}`);

export const createDiscount = (discount) => apiRequest("", { method: "POST", body: discount });

export const updateDiscount = (id, discount) => apiRequest(`/${id}`, { method: "PUT", body: discount });

export const deleteDiscount = (id) => apiRequest(`/${id}`, { method: "DELETE" });

/** Diferencias de los conteos cerrados entre from y to (AAAA-MM-DD): solo consulta. */
export const getDiscountReference = (from, to) =>
  apiRequest(`/reference?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
