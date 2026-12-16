import { getAuthHeader } from "./authService";

/** Marketing > Tienda en línea: qué productos y colores se publican en la web. Base: /api/product-web. */
const BASE = `${process.env.REACT_APP_API_URL || "http://localhost:8080/api"}/product-web`;

const request = async (path, method, body, fallback) => {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) return response.json();
  const error = await response.json().catch(() => ({}));
  throw new Error(error.message || error.error || fallback);
};

export const getStoreProducts = () => request("", "GET", undefined, "No se pudieron cargar los productos de la tienda.");

/** Reemplaza la ficha completa del producto. */
export const saveStoreProduct = (productId, data) =>
  request(`/${productId}`, "PUT", data, "No se pudo guardar el producto.");

/** Publica o quita varios. Devuelve { changed, skipped: ["CÓDIGO Nombre: falta …"] }. */
export const publishStoreProducts = (productIds, published) =>
  request("/publish", "POST", { productIds, published }, "No se pudo cambiar la publicación.");

/** Descuento web a varios: scope ALL | DEPARTMENT | SECTION | PRODUCTS; percent 0 = quitar. Devuelve { changed }. */
export const discountStoreProducts = (data) =>
  request("/discount", "POST", data, "No se pudo aplicar el descuento.");
