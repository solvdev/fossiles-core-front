import { getAuthHeader } from "./authService";

/** Partidas contables manuales y catálogo de cuentas. Base: /api/manual-journal-entries. */

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:8080/api";
const BASE = `${API_URL}/manual-journal-entries`;

const request = async (path, { method = "GET", body } = {}, fallback = "No se pudo completar la operación.") => {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || fallback);
  }
  return response.json();
};

export const getJournalEntries = (from, to) => {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const query = params.toString();
  return request(query ? `?${query}` : "", {}, "No se pudieron cargar las partidas.");
};

export const createJournalEntry = (body) =>
  request("", { method: "POST", body }, "No se pudo guardar la partida.");

export const voidJournalEntry = (id, reason) =>
  request(`/${id}/void`, { method: "POST", body: { reason } }, "No se pudo anular la partida.");

export const getLedgerAccounts = () => request("/accounts", {}, "No se pudo cargar el catálogo de cuentas.");

export const createLedgerAccount = (body) =>
  request("/accounts", { method: "POST", body }, "No se pudo crear la cuenta.");

export const updateLedgerAccount = (id, body) =>
  request(`/accounts/${id}`, { method: "PUT", body }, "No se pudo guardar la cuenta.");
