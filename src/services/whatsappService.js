import { getAuthHeader } from "./authService";

/**
 * Marketing > WhatsApp y Chatbot. Base: /api/whatsapp.
 * Kioscos: factura + garantía y remarketing por reglas. Venta en línea: campañas y chatbot de IA (OpenAI / Claude).
 */

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:8080/api";
const BASE = `${API_URL}/whatsapp`;

const parseJson = async (response, fallbackMessage) => {
  if (response.ok) {
    if (response.status === 204) return null;
    return response.json().catch(() => null);
  }
  const errorData = await response.json().catch(() => ({}));
  throw new Error(errorData.message || errorData.error || errorData.detail || fallbackMessage);
};

const qs = (params = {}) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") search.append(key, value);
  });
  const text = search.toString();
  return text ? `?${text}` : "";
};

const get = async (path, params, message) => {
  const response = await fetch(`${BASE}${path}${qs(params)}`, { headers: getAuthHeader() });
  return parseJson(response, message);
};

const send = async (method, path, body, message) => {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return parseJson(response, message);
};

export const getWaOverview = () => get("/overview", {}, "No se pudo cargar el resumen.");
/** Ventas generadas por los mensajes (embudo por tipo y campañas) y costo de la IA. params: from, to, days, includeTest. */
export const getWaResults = (params) => get("/results", params, "No se pudieron cargar los resultados.");
/** Sexo y edad de quienes compran en kiosco (solo agregados). params: from, to, kioskId, includeTest. */
export const getWaDemographics = (params) => get("/results/demographics", params, "No se pudo cargar el perfil de compradores.");

// Configuración
export const getStoreTemplates = () => get("/store-templates", {}, "No se pudo consultar las plantillas en Meta.");
export const createStoreTemplate = (key) => send("POST", `/store-templates/${key}`, undefined, "No se pudo crear la plantilla en Meta.");
export const getWaTemplates = () => get("/templates", {}, "No se pudieron cargar las plantillas.");
export const saveWaTemplateDraft = (draft) => send("PUT", "/templates/drafts", draft, "No se pudo guardar el borrador.");
export const deleteWaTemplateDraft = (id) => send("DELETE", `/templates/drafts/${id}`, undefined, "No se pudo borrar el borrador.");
export const submitWaTemplateDraft = (id) => send("POST", `/templates/drafts/${id}/submit`, undefined, "No se pudo enviar la plantilla a Meta.");
export const getWaSettings = () => get("/settings", {}, "No se pudo cargar la configuración.");
export const saveWaSettings = (values) => send("PUT", "/settings", values, "No se pudo guardar la configuración.");
export const clearWaSecret = (key) => send("DELETE", `/settings/secret/${key}`, undefined, "No se pudo quitar el secreto.");
export const waTestSend = (body) => send("POST", "/test-send", body, "No se pudo enviar la prueba.");
export const waTestBot = (body) => send("POST", "/bot/test", body, "No se pudo probar el bot.");
export const syncWaCatalog = () => send("POST", "/catalog/sync", undefined, "No se pudo sincronizar el catálogo.");
export const getWaCatalogStatus = () => get("/catalog/status", {}, "No se pudo consultar el catálogo en Meta.");

/** Imagen (JPEG) como URL de objeto; quien la usa la libera con URL.revokeObjectURL. */
const imageUrl = async (response, message) => {
  if (!response.ok) throw new Error(message);
  return URL.createObjectURL(await response.blob());
};
export const previewWaMenuImage = async (spec) =>
  imageUrl(
    await fetch(`${BASE}/menu/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify(spec),
    }),
    "No se pudo dibujar el menú."
  );
export const getWaMessageMenuImage = async (id) =>
  imageUrl(await fetch(`${BASE}/messages/${id}/menu`, { headers: getAuthHeader() }), "No se pudo cargar el menú.");
// Documentos del bot (preguntas frecuentes y habilidades)
export const getWaBotDocuments = () => get("/bot-documents", {}, "No se pudieron cargar los documentos del bot.");
/** Lee el archivo (Excel, .docx, .pdf, .md, .txt) y devuelve { title, file_name, content, structured, skippedSheets }; no guarda. */
export const extractWaBotDocument = async (file) => {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(`${BASE}/bot-documents/extract`, { method: "POST", headers: getAuthHeader(), body: form });
  return parseJson(response, `No se pudo leer «${file.name}».`);
};
export const saveWaBotDocument = (body) => send("PUT", "/bot-documents", body, "No se pudo guardar el documento.");
export const deleteWaBotDocument = (id) => send("DELETE", `/bot-documents/${id}`, undefined, "No se pudo borrar el documento.");

export const getWaInfoTopics = () => get("/info-topics", {}, "No se pudieron cargar los temas de la tienda.");
export const saveWaInfoTopic = (body) => send("PUT", "/info-topics", body, "No se pudo guardar el tema.");
export const deleteWaInfoTopic = (id) => send("DELETE", `/info-topics/${id}`, undefined, "No se pudo borrar el tema.");

// Facebook e Instagram
export const checkWaSocial = () => get("/social/check", {}, "No se pudo probar la conexión con la página.");

// Reglas del bot
export const getWaBotRules = () => get("/bot-rules", {}, "No se pudieron cargar las reglas del bot.");
export const saveWaBotRule = (body) => send("PUT", "/bot-rules", body, "No se pudo guardar la regla.");
export const deleteWaBotRule = (id) => send("DELETE", `/bot-rules/${id}`, undefined, "No se pudo borrar la regla.");
export const previewWaBotRule = (body) => send("POST", "/bot-rules/preview", body, "No se pudo calcular qué toca la regla.");

// Bitácora / cola
export const getWaMessages = (params) => get("/messages", params, "No se pudo cargar la bitácora.");
export const retryWaMessage = (id) => send("POST", `/messages/${id}/retry`, undefined, "No se pudo reintentar.");
export const sendWaMessageNow = (id) => send("POST", `/messages/${id}/send-now`, undefined, "No se pudo enviar el mensaje.");
export const cancelWaMessage = (id) => send("POST", `/messages/${id}/cancel`, undefined, "No se pudo cancelar.");
export const processWaQueue = () => send("POST", "/queue/process", undefined, "No se pudo procesar la cola.");

// Conversaciones
export const getWaConversations = (params) => get("/conversations", params, "No se pudieron cargar las conversaciones.");
/** Contadores de las pestañas de la bandeja: { pending, bot, advisor }. */
export const getWaConversationCounts = () => get("/conversations/counts", {}, "No se pudieron cargar los contadores.");
/** Etiquetas del chat: las fijas del sistema y las que creó el equipo ({ id, tag, name, color, fixed }). */
export const getWaChatLabels = () => get("/chat-labels", {}, "No se pudieron cargar las etiquetas.");
export const saveWaChatLabel = (body) => send("PUT", "/chat-labels", body, "No se pudo guardar la etiqueta.");
export const deleteWaChatLabel = (id) => send("DELETE", `/chat-labels/${id}`, null, "No se pudo borrar la etiqueta.");
export const getWaThread = (contactId) => get(`/conversations/${contactId}`, {}, "No se pudo cargar la conversación.");
export const replyWaThread = (contactId, text) =>
  send("POST", `/conversations/${contactId}/reply`, { text }, "No se pudo enviar el mensaje.");
/** Foto del asesor (JPG o PNG) con texto opcional como pie. Devuelve la conversación actualizada. */
export const replyWaImage = async (contactId, file, text) => {
  const form = new FormData();
  form.append("file", file, file.name || "foto.jpg");
  if (text) form.append("text", text);
  const response = await fetch(`${BASE}/conversations/${contactId}/reply-image`, {
    method: "POST",
    headers: getAuthHeader(),
    body: form,
  });
  return parseJson(response, "No se pudo enviar la foto.");
};
/** Foto de una respuesta rápida: ya está subida, se manda por su enlace. Devuelve la conversación actualizada. */
export const replyWaImageLink = (contactId, url, text) =>
  send("POST", `/conversations/${contactId}/reply-image-link`, { url, text }, "No se pudo enviar la foto.");
/** Chat en vivo: id del último mensaje guardado. Si cambia, hay algo nuevo que cargar. */
export const getWaConversationsPulse = () => get("/conversations/pulse", {}, "No se pudo consultar si hay mensajes nuevos.");
/** Pone o quita una etiqueta del chat (Venta en línea, Kiosco, Seguimiento, Requiere asesor). Devuelve la conversación. */
export const setWaChatLabel = (contactId, tag, on) =>
  send("POST", `/conversations/${contactId}/label`, { tag, on }, "No se pudo cambiar la etiqueta.");

/** «Que conteste el bot» en uno o varios chats (on = false se lo quita). Devuelve { taken, skipped, results }. */
export const waBotTake = (contactIds, on = true) =>
  send("POST", "/conversations/bot-take", { contactIds, on }, "No se pudo pasar el chat al bot.");

export const setWaBotPaused = (contactId, paused) =>
  send("POST", `/conversations/${contactId}/bot`, { paused }, "No se pudo cambiar el bot.");

/** Bloquea o desbloquea. La respuesta es la conversación más «metaError» si Meta no lo aceptó. */
export const setWaContactBlocked = (contactId, blocked) =>
  send("POST", `/conversations/${contactId}/block`, { blocked }, "No se pudo cambiar el bloqueo.");

// Respuestas rápidas: en el chat se escribe /nombre. Guardar y borrar devuelven la lista completa.
export const getWaQuickReplies = () => get("/quick-replies", {}, "No se pudieron cargar las respuestas rápidas.");
export const saveWaQuickReply = (body) => send("PUT", "/quick-replies", body, "No se pudo guardar la respuesta rápida.");
/** Sube una foto (JPG o PNG) para una respuesta rápida. Devuelve { url }. */
export const uploadWaQuickReplyPhoto = async (file) => {
  const form = new FormData();
  form.append("file", file, file.name || "foto.jpg");
  const response = await fetch(`${BASE}/quick-replies/photo`, { method: "POST", headers: getAuthHeader(), body: form });
  return parseJson(response, "No se pudo subir la foto.");
};
export const deleteWaQuickReply = (id) => send("DELETE", `/quick-replies/${id}`, undefined, "No se pudo borrar la respuesta rápida.");

// Contactos
export const getWaContacts = (params) => get("/contacts", params, "No se pudieron cargar los contactos.");
export const updateWaContact = (id, body) => send("PUT", `/contacts/${id}`, body, "No se pudo guardar el contacto.");
export const importWaContacts = (months, optInOnlineWhatsapp) =>
  send("POST", `/contacts/import${qs({ months, optInOnlineWhatsapp })}`, undefined, "No se pudieron importar los contactos.");
export const getWaTags = () => get("/tags", {}, "No se pudieron cargar las etiquetas.");

// Kioscos: reglas y garantías
export const getWaRules = () => get("/rules", {}, "No se pudieron cargar las reglas.");
export const saveWaRule = (id, body) =>
  id ? send("PUT", `/rules/${id}`, body, "No se pudo guardar la regla.") : send("POST", "/rules", body, "No se pudo crear la regla.");
export const deleteWaRule = (id) => send("DELETE", `/rules/${id}`, undefined, "No se pudo borrar la regla.");
export const sendWaWarranty = (id) => send("POST", `/warranties/${id}/send`, undefined, "No se pudo enviar la garantía.");
export const getWaCodeDiscounts = () => get("/code-discounts", {}, "No se pudieron cargar los descuentos programados.");
export const saveWaCodeDiscount = (id, body) =>
  send(id ? "PUT" : "POST", id ? `/code-discounts/${id}` : "/code-discounts", body, "No se pudo guardar el descuento.");
export const deleteWaCodeDiscount = (id) =>
  send("DELETE", `/code-discounts/${id}`, undefined, "No se pudo quitar el descuento.");
export const getWaWarranties = (search) => get("/warranties", { search }, "No se pudieron cargar las garantías.");
// Fotos por color (Marketing > Tienda en línea); son las que manda el bot
export const getWaProductPhotos = (productId) => get(`/product-photos/${productId}`, {}, "No se pudieron cargar las fotos.");
export const addWaProductPhoto = (body) => send("POST", "/product-photos", body, "No se pudo guardar la foto.");
export const setWaProductPhotoSide = (id, side) =>
  send("PUT", `/product-photos/photo/${id}/side`, { side }, "No se pudo marcar el lado de la foto.");
export const reorderWaProductPhotos = (ids) => send("PUT", "/product-photos/order", { ids }, "No se pudo cambiar el orden de las fotos.");
export const deleteWaProductPhoto = (id) => send("DELETE", `/product-photos/photo/${id}`, undefined, "No se pudo borrar la foto.");
export const lookupWaProducts = (q, categoryId) =>
  get("/lookup/products", categoryId ? { q, categoryId } : { q }, "No se pudieron buscar productos.");
export const lookupWaCategories = () => get("/lookup/categories", {}, "No se pudieron cargar las categorías.");
// Anuncios y publicaciones de Meta que traen clientes al chat
export const getWaAds = () => get("/ads", {}, "No se pudieron cargar los anuncios.");
export const updateWaAd = (id, body) => send("PUT", `/ads/${id}`, body, "No se pudo guardar el anuncio.");
export const lookupWaKiosks = () => get("/lookup/kiosks", {}, "No se pudieron cargar los kioscos.");

// Campañas
export const getWaCampaigns = () => get("/campaigns", {}, "No se pudieron cargar las campañas.");
export const saveWaCampaign = (id, body) =>
  id
    ? send("PUT", `/campaigns/${id}`, body, "No se pudo guardar la campaña.")
    : send("POST", "/campaigns", body, "No se pudo crear la campaña.");
export const getWaAudience = (tags, mode) => get("/campaigns/audience", { tags, mode }, "No se pudo calcular la audiencia.");
export const launchWaCampaign = (id) => send("POST", `/campaigns/${id}/launch`, undefined, "No se pudo lanzar la campaña.");
export const scheduleWaCampaign = (id, scheduledAt) =>
  send("POST", `/campaigns/${id}/schedule`, { scheduledAt }, "No se pudo programar la campaña.");
export const cancelWaCampaign = (id) => send("POST", `/campaigns/${id}/cancel`, undefined, "No se pudo cancelar la campaña.");

// Utilidades de presentación
/** Marca que pone el servidor a los errores que no se reintentan (experimento de Meta, opt-out). */
export const WA_NO_RETRY_MARK = "[NO_REINTENTAR]";

/**
 * Traduce el error guardado de Meta a un motivo que se entiende sin conocer la API, y dice si sirve reintentar.
 * 130472: experimento de Meta · 131050: el cliente no quiere marketing · 131049: límite de marketing por persona ·
 * 131026: no entregable (casi siempre número sin WhatsApp).
 */
export const waErrorInfo = (error) => {
  const raw = String(error || "");
  const text = raw.replace(WA_NO_RETRY_MARK, "").trim();
  const lower = text.toLowerCase();
  let reason = null;
  let noRetry = raw.includes(WA_NO_RETRY_MARK);
  if (text.includes("130472") || lower.includes("part of an experiment")) {
    reason = "Meta no entregó esta promoción: el número cayó en un experimento de Meta que retiene las plantillas de marketing. No depende de nosotros y reintentar no sirve.";
    noRetry = true;
  } else if (text.includes("131050")) {
    reason = "El cliente pidió en WhatsApp no recibir promociones de este número. Reintentar no sirve.";
    noRetry = true;
  } else if (text.includes("131049")) {
    reason = "Meta no entregó esta promoción por su límite de mensajes de marketing por persona. Se puede reintentar otro día.";
  } else if (text.includes("131026") || lower.includes("message undeliverable")) {
    reason = "Meta no pudo entregarlo. Lo más común: el número no tiene WhatsApp o está mal escrito. Confírmalo con el cliente antes de reintentar.";
  }
  return { text, reason, noRetry };
};

export const WA_STATUS_LABEL = {
  EN_COLA: "En cola",
  ENVIADO: "Enviado",
  ENTREGADO: "Entregado",
  LEIDO: "Leído",
  FALLIDO: "Fallido",
  OMITIDO: "Omitido",
  CANCELADO: "Cancelado",
  RECIBIDO: "Recibido",
  NOTA: "Nota interna",
};

/** Tono de la pastilla de estado (clases wa-pill del módulo). */
export const WA_STATUS_TONE = {
  EN_COLA: "warn",
  ENVIADO: "",
  ENTREGADO: "info",
  LEIDO: "ok",
  FALLIDO: "bad",
  OMITIDO: "",
  CANCELADO: "",
  RECIBIDO: "auto",
  NOTA: "warn",
};

/** Hora si es de hoy; si no, día y mes. Para listas compactas. */
export const formatWaShort = (value) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) {
    return d.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("es-GT", { day: "2-digit", month: "2-digit" });
};

export const WA_PURPOSE_LABEL = {
  FACTURA: "Factura + garantía",
  REMARKETING: "Remarketing",
  CAMPANA: "Campaña",
  CUMPLE: "Cumpleaños",
  CHATBOT: "Chatbot",
  MANUAL: "Asesor",
  ASESORA_APP: "Asesor (app)",
  ENTRANTE: "Cliente",
};

/** Por dónde escribe el contacto: WhatsApp, Facebook Messenger o Instagram (por el prefijo fb: / ig: de su dirección). */
export const waNetworkOf = (phone) => {
  const p = String(phone || "");
  if (p.startsWith("fb:")) return "FACEBOOK";
  if (p.startsWith("ig:")) return "INSTAGRAM";
  return "WHATSAPP";
};

export const WA_NETWORK_LABEL = { WHATSAPP: "WhatsApp", FACEBOOK: "Facebook", INSTAGRAM: "Instagram" };

/** Etiqueta del canal de un mensaje o contacto (last_channel). */
export const waChannelLabel = (channel) =>
  ({ KIOSCO: "Kioscos", VENTA_LINEA: "Venta en línea", MESSENGER: "Facebook", INSTAGRAM: "Instagram" }[channel] || "Venta en línea");

export const formatWaPhone = (phone) => {
  const p = String(phone || "");
  if (p.startsWith("fb:") || p.startsWith("ig:")) {
    const id = p.slice(3);
    return `${p.startsWith("ig:") ? "Instagram" : "Facebook"} · id ${id}`;
  }
  if (p.startsWith("502") && p.length === 11) return `+502 ${p.slice(3, 7)} ${p.slice(7)}`;
  return p ? `+${p}` : "";
};

export const formatWaDate = (value) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("es-GT", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
};

export const splitWaTags = (tags) =>
  String(tags || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

/** Cola de «esperan asesor» y mensajes nuevos que el bot no contesta, para el aviso con sonido. El error lleva status para dejar de consultar con 401/403. */
export const getWaAdvisorQueue = async () => {
  const response = await fetch(`${BASE}/advisor-queue`, { headers: getAuthHeader() });
  if (!response.ok) {
    const error = new Error("No se pudo leer la cola de asesor.");
    error.status = response.status;
    throw error;
  }
  return response.json();
};

// Pruebas del bot: preguntas guardadas que se vuelven a correr contra la configuración guardada.
export const getWaBotTests = () => get("/bot/tests", {}, "No se pudieron cargar las pruebas del bot.");
export const saveWaBotTest = (test) => send("POST", "/bot/tests", test, "No se pudo guardar la prueba.");
export const deleteWaBotTest = (id) => send("DELETE", `/bot/tests/${encodeURIComponent(id)}`, undefined, "No se pudo borrar la prueba.");
export const runWaBotTest = (id) => send("POST", `/bot/tests/${encodeURIComponent(id)}/run`, undefined, "No se pudo correr la prueba.");
export const resetWaBotTests = () => send("POST", "/bot/tests/reset", undefined, "No se pudieron restaurar las pruebas.");
