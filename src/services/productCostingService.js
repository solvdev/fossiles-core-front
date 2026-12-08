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

/** { pricePerSqft, isDefault, suppliers, materialId?, avgCost?, costSource? } */
export const getLeatherPrice = ({ materialId } = {}) => {
  const q = new URLSearchParams();
  if (materialId !== undefined && materialId !== null && materialId !== "") q.append("materialId", String(materialId));
  const raw = q.toString();
  return get(`/leather-price${raw ? `?${raw}` : ""}`, "No se pudo cargar el precio del cuero.");
};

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

/** Costo de lo vendido por producto (solo POS). params: { from, to, siteIds? } (fechas YYYY-MM-DD). */
export const getCostOfSalesByProduct = async ({ from, to, siteIds } = {}) => {
  const q = new URLSearchParams();
  if (from) q.append("from", from);
  if (to) q.append("to", to);
  if (siteIds && siteIds.length) q.append("siteIds", siteIds.join(","));
  return get(`/cost-of-sales/products?${q.toString()}`, "No se pudo cargar el costo por producto.");
};

// ------------------------------------------------------------------ recetas en lote

export const getRecipeLines = ({ materialId, productId }) => {
  const q = new URLSearchParams();
  if (materialId) q.append("materialId", String(materialId));
  if (productId) q.append("productId", String(productId));
  return get(`/recipes/lines?${q.toString()}`, "No se pudieron cargar las líneas de receta.");
};

export const getRecipeProducts = () => get("/recipes/products", "No se pudieron cargar los productos.");

export const replaceRecipeMaterial = (body) =>
  send("POST", "/recipes/replace-material", body, "No se pudo reemplazar el material.");

export const updateRecipeLines = (body) => send("PUT", "/recipes/lines", body, "No se pudieron cambiar las líneas.");

export const removeRecipeLines = (bomItemIds) =>
  send("POST", "/recipes/remove-lines", { bomItemIds }, "No se pudieron quitar las líneas.");

export const addRecipeMaterial = (body) =>
  send("POST", "/recipes/add-material", body, "No se pudo agregar el material.");

export const copyRecipe = (body) => send("POST", "/recipes/copy", body, "No se pudo copiar la receta.");

export const getLeatherRecipes = () => get("/recipes/leather", "No se pudo cargar la receta de cuero.");

export const updateLeatherRecipes = (updates) =>
  send("PUT", "/recipes/leather", { updates }, "No se pudo guardar la receta de cuero.");
