import { getAuthHeader } from "./authService";

/** Pedidos de la tienda en línea: los de la página nueva y los de la anterior. Base: /api/store-orders. */
const API = process.env.REACT_APP_API_URL || "http://localhost:8080/api";
const BASE = `${API}/store-orders`;

const request = async (path, options, fallback, base = BASE) => {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
  });
  if (response.status === 204) return null;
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

/** Opiniones de clientes y carritos sin pagar. Base: /api/store-customers. */
const CUSTOMERS = `${API}/store-customers`;

export const getReviews = (status) =>
  request(`/reviews?status=${encodeURIComponent(status)}`, { method: "GET" }, "No se pudieron cargar las opiniones.", CUSTOMERS);

export const setReviewStatus = (id, status) =>
  request(`/reviews/${id}`, { method: "PUT", body: JSON.stringify({ status }) }, "No se pudo cambiar la opinión.", CUSTOMERS);

export const sendCartReminder = (id) =>
  request(`/abandoned/${id}/whatsapp`, { method: "POST" }, "No se pudo enviar el mensaje.", CUSTOMERS);
export const getUnpaidCarts = () => request("/abandoned", { method: "GET" }, "No se pudieron cargar los pedidos sin terminar.", CUSTOMERS);

export const setCartContacted = (id, contacted) =>
  request(`/abandoned/${id}`, { method: "PUT", body: JSON.stringify({ contacted }) }, "No se pudo guardar.", CUSTOMERS);
