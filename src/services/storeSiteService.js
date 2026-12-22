import { getAuthHeader } from "./authService";

/** Marketing > Tienda en línea: portada, fotos de categorías, tiendas y ajustes. Base: /api/store-site. */
const BASE = `${process.env.REACT_APP_API_URL || "http://localhost:8080/api"}/store-site`;

const request = async (path, method, body, fallback) => {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return null;
  if (response.ok) return response.json();
  const error = await response.json().catch(() => ({}));
  throw new Error(error.message || error.error || fallback);
};

export const getStoreEmails = (q) => request(`/emails${q ? `?q=${encodeURIComponent(q)}` : ""}`, "GET", undefined, "No se pudieron cargar los correos.");
export const getStoreEmail = (id) => request(`/emails/${id}`, "GET", undefined, "No se pudo abrir el correo.");
export const resendStoreEmail = (id) => request(`/emails/${id}/resend`, "POST", undefined, "No se pudo reenviar el correo.");

export const getSlides = () => request("/slides", "GET", undefined, "No se pudo cargar la portada.");
export const saveSlide = (slide) =>
  slide.id ? request(`/slides/${slide.id}`, "PUT", slide, "No se pudo guardar la foto.")
    : request("/slides", "POST", slide, "No se pudo guardar la foto.");
export const deleteSlide = (id) => request(`/slides/${id}`, "DELETE", undefined, "No se pudo borrar la foto.");

export const getSectionImages = () => request("/section-images", "GET", undefined, "No se pudieron cargar las fotos.");
export const saveSectionImage = (data) => request("/section-images", "PUT", data, "No se pudo guardar la foto.");
export const deleteSectionImage = (department, section) =>
  request(`/section-images?department=${encodeURIComponent(department)}&section=${encodeURIComponent(section || "")}`,
    "DELETE", undefined, "No se pudo quitar la foto.");

export const getLocations = () => request("/locations", "GET", undefined, "No se pudieron cargar las tiendas.");
export const saveLocation = (store) =>
  store.id ? request(`/locations/${store.id}`, "PUT", store, "No se pudo guardar la tienda.")
    : request("/locations", "POST", store, "No se pudo guardar la tienda.");
export const deleteLocation = (id) => request(`/locations/${id}`, "DELETE", undefined, "No se pudo borrar la tienda.");

export const getSettings = () => request("/settings", "GET", undefined, "No se pudieron cargar los ajustes.");
export const saveSettings = (values) => request("/settings", "PUT", values, "No se pudieron guardar los ajustes.");
