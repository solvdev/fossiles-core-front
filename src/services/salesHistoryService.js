import { getAuthHeader } from "./authService";

/**
 * Producción > Orden por historial. Base: /api/sales-history.
 * Historial de ventas de un mes subido por Excel y la orden de producción sugerida con él.
 */

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:8080/api";
const BASE = `${API_URL}/sales-history`;

const parseJson = async (response, fallbackMessage) => {
  if (response.ok) {
    if (response.status === 204) return null;
    return response.json().catch(() => null);
  }
  const errorData = await response.json().catch(() => ({}));
  throw new Error(errorData.message || errorData.error || errorData.detail || fallbackMessage);
};

/** Meses con historial subido: [{ id, periodYear, periodMonth, fileName, lineCount, totalUnits, createdAt }]. */
export const getSalesHistoryPeriods = async () => {
  const response = await fetch(`${BASE}/periods`, { headers: getAuthHeader() });
  return parseJson(response, "No se pudo cargar el historial subido.");
};

export const deleteSalesHistoryPeriod = async (id) => {
  const response = await fetch(`${BASE}/periods/${id}`, { method: "DELETE", headers: getAuthHeader() });
  return parseJson(response, "No se pudo borrar el historial.");
};

export const downloadSalesHistoryTemplate = async () => {
  const response = await fetch(`${BASE}/template`, { headers: getAuthHeader() });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || "No se pudo descargar la plantilla.");
  }
  const blob = await response.blob();
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "plantilla-ventas-del-mes.xlsx";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

/**
 * Revisa (apply = false) o guarda el Excel del mes. Guardar reemplaza lo que hubiera de ese mes.
 * corrections: { products: { clave: idProducto }, colors: { clave: idColor } } con lo elegido en la revisión
 * (0 = omitir esas filas). Al guardar, el back recuerda esas equivalencias para los próximos archivos.
 */
export const importSalesHistory = async (file, { year, month, apply = false, corrections = null }) => {
  const form = new FormData();
  form.append("file", file);
  if (corrections) form.append("corrections", JSON.stringify(corrections));
  const params = new URLSearchParams({ year: String(year), month: String(month), dryRun: apply ? "false" : "true" });
  const response = await fetch(`${BASE}/import?${params.toString()}`, {
    method: "POST",
    headers: getAuthHeader(),
    body: form,
  });
  return parseJson(response, "No se pudo leer el archivo.");
};

export const getSalesHistoryOrderSuggestion = async ({
  year,
  month,
  growthPercent,
  coverageMonths,
  useRecentWhenHigher,
  countKioskStock,
}) => {
  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
    growthPercent: String(growthPercent ?? 0),
    coverageMonths: String(coverageMonths ?? 1),
    useRecentWhenHigher: useRecentWhenHigher ? "true" : "false",
    countKioskStock: countKioskStock ? "true" : "false",
  });
  const response = await fetch(`${BASE}/order-suggestion?${params.toString()}`, { headers: getAuthHeader() });
  return parseJson(response, "No se pudo calcular la orden sugerida.");
};
