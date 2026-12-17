import { getAuthHeader } from "./authService";

/** Pedidos de la tienda en línea: los de la página nueva y los de la anterior. Base: /api/store-orders. */
const BASE = `${process.env.REACT_APP_API_URL || "http://localhost:8080/api"}/store-orders`;

const request = async (path, options, fallback) => {
  const response = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
  });
  if (response.ok) return response.json();
  const error = await response.json().catch(() => ({}));
  throw new Error(error.message || error.error || fallback);
};

export const getStoreOrders = ({ legacy, search, from, to, page }) => {
  const q = new URLSearchParams({ page: String(page || 0) });
  if (search) q.set("search", search);
  if (from) q.set("from", from);
  if (to) q.set("to", to);
  return request(`${legacy ? "/legacy" : ""}?${q}`, { method: "GET" }, "No se pudieron cargar los pedidos.");
};

export const importLegacyOrders = (orders) =>
  request("/legacy/import", { method: "POST", body: JSON.stringify({ orders }) }, "No se pudieron importar los pedidos.");
