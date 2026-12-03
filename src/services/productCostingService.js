import { getAuthHeader } from "./authService";

/**
 * Costeo de productos (back: /api/product-costing).
 * Montos en quetzales; porcentajes como decimales (0.18 = 18 %).
 */

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:8080/api";
const BASE = `${API_URL}/product-costing`;

const jsonHeaders = () => ({ "Content-Type": "application/json", ...getAuthHeader() });

const parseJson = async (response, fallbackMessage) => {
  if (response.ok) {
    return response.status === 204 ? null : response.json();
  }
  const errorData = await response.json().catch(() => ({ message: fallbackMessage }));
  const error = new Error(errorData.message || fallbackMessage);
  error.status = response.status;
  throw error;
};

const get = async (path, fallback) => parseJson(await fetch(`${BASE}${path}`, { headers: jsonHeaders() }), fallback);

const send = async (method, path, body, fallback) =>
  parseJson(
    await fetch(`${BASE}${path}`, {
      method,
      headers: jsonHeaders(),
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    fallback
  );

export const getCostingSettings = () => get("/settings", "No se pudieron cargar los ajustes de costos.");

/** { pricePerSqft, isDefault, suppliers } */
export const getLeatherPrice = () => get("/leather-price", "No se pudo cargar el precio del cuero.");

/** body: { prices: [{ supplierId?, supplierName, pricePerSqft, active }], applyToMaterials } */
export const saveLeatherPrices = (body) =>
  send("PUT", "/leather-prices", body, "No se pudieron guardar los precios del cuero.");

/** body: { payrollMesas, payrollCinchos, payrollWarehouse, minutesMesas, minutesCinchos, tablesMesas } */
export const saveLabor = (body) => send("PUT", "/labor", body, "No se pudo guardar la mano de obra.");

/** { settings, products: [...] } */
export const getProductCosts = () => get("/products", "No se pudieron cargar los costos de productos.");

/** updates: [{ productId, prdTime?, manualCost?, clearManualCost?, manualNote? }] */
export const updateProductCosts = (updates) =>
  send("PUT", "/products", { updates }, "No se pudieron guardar los cambios de productos.");

export const getMaterialCosts = () => get("/materials", "No se pudieron cargar los materiales.");

/** body: { updates: [{ materialId, unitCost }] } o { materialIds, percent } */
export const updateMaterialCosts = (body) =>
  send("PUT", "/materials", body, "No se pudieron guardar los costos de materiales.");

export const getCostVersions = () => get("/versions", "No se pudieron cargar las versiones de costos.");

/** body: { effectiveFrom: "YYYY-MM-DD", note } */
export const saveCostVersion = (body) => send("POST", "/versions", body, "No se pudo guardar la versión de costos.");

export const deleteCostVersion = (id) => send("DELETE", `/versions/${id}`, undefined, "No se pudo borrar la versión.");

/** Costo de lo vendido de kioscos. params: { from, to, siteId? } (fechas YYYY-MM-DD). */
export const getCostOfSales = async ({ from, to, siteId } = {}) => {
  const q = new URLSearchParams();
  if (from) q.append("from", from);
  if (to) q.append("to", to);
  if (siteId !== undefined && siteId !== null && siteId !== "") q.append("siteId", String(siteId));
  const raw = q.toString();
  return get(`/cost-of-sales${raw ? `?${raw}` : ""}`, "No se pudo calcular el costo de lo vendido.");
};
