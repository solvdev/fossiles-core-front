/**
 * Servicio para gestión de ventas online
 */

import { getAuthHeader } from './authService';
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080/api';

const headers = () => ({
  'Content-Type': 'application/json',
  ...getAuthHeader()
});

// ─── CRUD ────────────────────────────────────────────────────────

export const createOnlineSale = async (data) => {
  const response = await fetch(`${API_URL}/online-sales`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(data)
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al crear venta' }));
    throw new Error(err.message || 'Error al crear venta');
  }
  return response.json();
};

export const getAllOnlineSales = async () => {
  const response = await fetch(`${API_URL}/online-sales`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener ventas' }));
    throw new Error(err.message || 'Error al obtener ventas');
  }
  return response.json();
};

export const getOnlineSaleById = async (id) => {
  const response = await fetch(`${API_URL}/online-sales/${id}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener venta' }));
    throw new Error(err.message || 'Error al obtener venta');
  }
  return response.json();
};

export const updateOnlineSale = async (id, data) => {
  const response = await fetch(`${API_URL}/online-sales/${id}`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(data)
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al actualizar venta' }));
    throw new Error(err.message || 'Error al actualizar venta');
  }
  return response.json();
};

export const deleteOnlineSale = async (id) => {
  const response = await fetch(`${API_URL}/online-sales/${id}`, {
    method: 'DELETE',
    headers: headers()
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al eliminar venta' }));
    throw new Error(err.message || 'Error al eliminar venta');
  }
  return true;
};

// ─── Filtros ─────────────────────────────────────────────────────

export const getOnlineSalesByDate = async (date) => {
  const response = await fetch(`${API_URL}/online-sales/by-date?date=${date}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al filtrar ventas' }));
    throw new Error(err.message || 'Error al filtrar ventas');
  }
  return response.json();
};

export const getOnlineSalesBySalesperson = async (salesperson) => {
  const response = await fetch(`${API_URL}/online-sales/by-salesperson?salesperson=${encodeURIComponent(salesperson)}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al filtrar ventas' }));
    throw new Error(err.message || 'Error al filtrar ventas');
  }
  return response.json();
};

export const getOnlineSalesByDateAndSalesperson = async (date, salesperson) => {
  const response = await fetch(`${API_URL}/online-sales/by-date-and-salesperson?date=${date}&salesperson=${encodeURIComponent(salesperson)}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al filtrar ventas' }));
    throw new Error(err.message || 'Error al filtrar ventas');
  }
  return response.json();
};

export const getEligibleForProduction = async (startDate, endDate) => {
  let url = `${API_URL}/online-sales/eligible-for-production`;
  const params = new URLSearchParams();
  if (startDate) params.append('startDate', startDate);
  if (endDate) params.append('endDate', endDate);
  const query = params.toString();
  if (query) url += `?${query}`;

  const response = await fetch(url, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener ventas elegibles' }));
    throw new Error(err.message || 'Error al obtener ventas elegibles');
  }
  return response.json();
};

// ─── Rango de fechas (para resumen mensual) ─────────────────────

export const getOnlineSalesByShipment = async (shipmentNumber) => {
  const response = await fetch(
    `${API_URL}/online-sales/by-shipment?shipmentNumber=${encodeURIComponent(shipmentNumber)}`,
    { headers: headers() }
  );
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al buscar el envío' }));
    throw new Error(err.message || 'Error al buscar el envío');
  }
  return response.json();
};

export const getOnlineSalesByDateRange = async (startDate, endDate) => {
  const response = await fetch(`${API_URL}/online-sales/by-date-range?startDate=${startDate}&endDate=${endDate}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener ventas del rango' }));
    throw new Error(err.message || 'Error al obtener ventas del rango');
  }
  return response.json();
};

// ─── Resumen ─────────────────────────────────────────────────────

/** Resumen agregado: un día (`startDate` solo) o rango inclusive (`startDate`–`endDate`). */
export const getDailySummary = async (startDate, endDate) => {
  const from = startDate || endDate;
  const to = endDate || startDate;
  const params = new URLSearchParams();
  if (from === to) {
    params.set("date", from);
  } else {
    params.set("startDate", from);
    params.set("endDate", to);
  }
  const response = await fetch(`${API_URL}/online-sales/daily-summary?${params.toString()}`, {
    headers: headers(),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: "Error al obtener resumen" }));
    throw new Error(err.message || "Error al obtener resumen");
  }
  return response.json();
};

// ─── Producción ──────────────────────────────────────────────────

/**
 * Nuevo flujo: bodega PT revisa inventario primero.
 * - Ventas con stock → despachadas desde inventario (status PRODUCIDO)
 * - Ventas sin stock → se crean órdenes de producción
 * Retorna: { message, fulfilledFromInventory, productionOrdersCreated, fulfilledCount, productionCount, bodegaPtFound }
 * warehouses (opcional): { [saleItemId]: 'DEVOLUCIONES' | 'BODEGA_PT' }; lo que no venga sale primero de Devoluciones.
 */
export const processFulfillment = async (saleIds, warehouses = {}) => {
  const response = await fetch(`${API_URL}/online-sales/process-fulfillment`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ saleIds, warehouses })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al procesar ventas' }));
    throw new Error(err.message || 'Error al procesar ventas');
  }
  return response.json();
};

/** Preview: revisa si cada venta se puede cumplir desde inventario de BODEGA_PT */
export const previewFulfillment = async (saleIds) => {
  const response = await fetch(`${API_URL}/online-sales/fulfillment-preview`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ saleIds })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al previsualizar inventario' }));
    throw new Error(err.message || 'Error al previsualizar inventario');
  }
  return response.json();
};

/**
 * Preview por item: stock por bodega (Devoluciones / BODEGA_PT) y accion sugerida.
 * Retorna: { saleId, saleNumber, customerName, overallStatus, items: [{...}] }
 */
export const getSaleItemsPreview = async (saleId) => {
  const response = await fetch(`${API_URL}/online-sales/${saleId}/items-preview`, {
    headers: headers()
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener preview de items' }));
    throw new Error(err.message || 'Error al obtener preview de items');
  }
  return response.json();
};

/**
 * Resuelve venta mixta: items DISPATCH se despachan, items PRODUCE se mueven a sub-pedido y crean OP.
 * items: [{ saleItemId, action: 'DISPATCH' | 'PRODUCE', warehouse: 'DEVOLUCIONES' | 'BODEGA_PT' | null }]
 * warehouse: de dónde sale la línea DISPATCH; se guarda y manda al despachar.
 */
export const resolveMixedSale = async (saleId, items) => {
  const response = await fetch(`${API_URL}/online-sales/${saleId}/resolve-mixed`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ items })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al resolver venta mixta' }));
    throw new Error(err.message || 'Error al resolver venta mixta');
  }
  return response.json();
};

/** Flujo legado: crea orden de producción directamente sin revisar inventario */
export const createProductionOrderFromSales = async (saleIds) => {
  const response = await fetch(`${API_URL}/online-sales/create-production-order`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ saleIds })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al crear orden de producción' }));
    throw new Error(err.message || 'Error al crear orden de producción');
  }
  return response.json();
};

// ─── Importación CSV ─────────────────────────────────────────────

export const importOnlineSales = async (sales) => {
  const response = await fetch(`${API_URL}/online-sales/import`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(sales)
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al importar ventas' }));
    throw new Error(err.message || 'Error al importar ventas');
  }
  return response.json();
};

// ─── Constantes compartidas ──────────────────────────────────────

export const PAYMENT_METHODS = [
  { value: 'CONTRA_ENTREGA', label: 'Contra Entrega', shipping: 30 },
  { value: 'CONTRA_ENTREGA_DEPOSITO', label: 'Contra Entrega Depósito', shipping: 30 },
  // Pago web: siempre pagado (TARJETA_PAGADO). Visalink = transferencia/chat.
  { value: 'TARJETA_PAGADO', label: 'Tarjeta', shipping: 15 },
  { value: 'VISALINK_PAGADO', label: 'Visalink Pagado', shipping: 15 },
  { value: 'VISALINK_PENDIENTE', label: 'Visalink Pendiente', shipping: 15 },
  { value: 'DEPOSITO_LISTO', label: 'Depósito Listo', shipping: 15 },
  { value: 'DEPOSITO_PENDIENTE', label: 'Depósito Pendiente', shipping: 15 },
];

export const SALESPERSONS = [
  { value: 'Anthony Ixcajo', label: 'Anthony Ixcajo' },
  { value: 'Eduardo Ramirez', label: 'Eduardo Ramirez' },
  { value: 'Luisa Marquez', label: 'Luisa Marquez' },
];

export const SOCIAL_NETWORKS = [
  // Dos líneas de WhatsApp: WHATSAPP es la de siempre (WhatsApp 1).
  { value: 'WHATSAPP', label: 'WhatsApp 1', icon: '💬', tag: '1', color: '#25D366' },
  { value: 'WHATSAPP_2', label: 'WhatsApp 2', icon: '💬', tag: '2', color: '#128C7E' },
  { value: 'FACEBOOK', label: 'Facebook', icon: '📘', color: '#1877F2' },
  { value: 'INSTAGRAM', label: 'Instagram', icon: '📷', color: '#E4405F' },
  { value: 'WEB', label: 'Página Web', icon: '🌐', color: '#555' },
];

export const SHIPPING_CARRIERS = [
  { value: 'FORZA_DELIVERY', label: 'FORZA DELIVERY' },
  { value: 'GUATEX', label: 'GUATEX' },
  { value: 'MOTORISTA', label: 'MOTORISTA' },
];

export const SALE_STATUSES = [
  { value: 'PENDIENTE', label: 'Pendiente', color: 'warning' },
  { value: 'EN_PRODUCCION', label: 'En Producción', color: 'info' },
  { value: 'PRODUCIDO', label: 'Producido', color: 'primary' },
  { value: 'ENVIADO', label: 'Enviado', color: 'secondary' },
  { value: 'ENTREGADO', label: 'Entregado', color: 'success' },
  { value: 'CANCELADO', label: 'Cancelado', color: 'danger' },
  { value: 'DEVOLUCION', label: 'Devolución', color: 'dark' },
  { value: 'ANULADA', label: 'Anulada', color: 'danger' },
];

// ─── Devolver / Anular venta ─────────────────────────────────────

export const returnOnlineSale = async (id, data) => {
  const response = await fetch(`${API_URL}/online-sales/${id}/return`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(data)
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al devolver venta' }));
    throw new Error(err.message || 'Error al devolver venta');
  }
  return response.json();
};

/**
 * Antes de anular: qué salió de bodega, qué se produjo y qué no, y si hay que elegir
 * a qué bodega regresa (PT o DEVOLUCIONES).
 */
export const previewVoidOnlineSale = async (id) => {
  const response = await fetch(`${API_URL}/online-sales/${id}/void-preview`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'No se pudo revisar la venta' }));
    throw new Error(err.message || 'No se pudo revisar la venta');
  }
  return response.json();
};

/** destination: 'PT' | 'DEVOLUCIONES' — a dónde regresa lo que ya existe físicamente. */
export const voidOnlineSale = async (id, reason, destination) => {
  const response = await fetch(`${API_URL}/online-sales/${id}/void`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ reason, destination: destination || null })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al anular venta' }));
    throw new Error(err.message || 'Error al anular venta');
  }
  return response.json();
};

/** Anula despacho ENVIADO: stock a bodega devoluciones. */
export const cancelOnlineSaleDispatch = async (id, reason) => {
  const response = await fetch(`${API_URL}/online-sales/${id}/cancel-dispatch`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ reason: reason || null })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al anular envío' }));
    throw new Error(err.message || 'Error al anular envío');
  }
  return response.json();
};

export const registerOnlineSaleShipment = async (id, data) => {
  const response = await fetch(`${API_URL}/online-sales/${id}/shipment`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(data || {})
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al registrar envio' }));
    throw new Error(err.message || 'Error al registrar envio');
  }
  return response.json();
};

// ─── Inventario de devoluciones ──────────────────────────────────

export const getReturnInventory = async (startDate, endDate) => {
  let url = `${API_URL}/online-sales/returns`;
  if (startDate && endDate) url += `?startDate=${startDate}&endDate=${endDate}`;
  const response = await fetch(url, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener devoluciones' }));
    throw new Error(err.message || 'Error al obtener devoluciones');
  }
  return response.json();
};

export const getReturnEvents = async (startDate, endDate) => {
  let url = `${API_URL}/online-sales/return-events`;
  if (startDate && endDate) url += `?startDate=${startDate}&endDate=${endDate}`;
  const response = await fetch(url, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener eventos de devolución' }));
    throw new Error(err.message || 'Error al obtener eventos de devolución');
  }
  return response.json();
};

export const getReturnForPrint = async (returnId) => {
  const response = await fetch(`${API_URL}/online-sales/returns/${returnId}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener devolución para impresión' }));
    throw new Error(err.message || 'Error al obtener devolución para impresión');
  }
  return response.json();
};

/** Cambios registrados cuyo producto todavía no llega a bodega. */
export const getPendingReturnReceptions = async () => {
  const response = await fetch(`${API_URL}/online-sales/returns/pending-reception`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'No se pudieron cargar los productos por recibir');
  }
  return response.json();
};

const postReturnReception = async (returnId, action, body) => {
  const response = await fetch(`${API_URL}/online-sales/returns/${returnId}/${action}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body || {})
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'No se pudo actualizar la recepción del cambio');
  }
};

/** El producto llegó: entra a inventario. data = { lines: [{ lineId, goodQuantity, damagedQuantity }], notes } */
export const receiveReturn = (returnId, data) => postReturnReception(returnId, "receive", data);

export const closeReturnNotReceived = (returnId, reason) => postReturnReception(returnId, "not-received", { reason });

/** Saca de inventario lo recibido y deja el cambio por recibir. */
export const undoReturnReception = (returnId, reason) => postReturnReception(returnId, "undo-reception", { reason });

export const createOnlineSaleExchange = async (onlineSaleId, data) => {
  const response = await fetch(`${API_URL}/online-sales/${onlineSaleId}/exchange`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(data || {})
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al registrar cambio' }));
    throw new Error(err.message || 'Error al registrar cambio');
  }
  return response.json();
};

/** Busca envíos existentes (ENVL) por número de envío, cliente o No. de pedido. */
export const searchOnlineSaleShipments = async (q) => {
  const qs = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
  const response = await fetch(`${API_URL}/online-sales/shipments/search${qs}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al buscar envíos' }));
    throw new Error(err.message || 'Error al buscar envíos');
  }
  return response.json();
};

// ─── Libro de ventas en línea (Contabilidad) ─────────────────────

const ledgerError = async (response, fallback) => {
  const err = await response.json().catch(() => ({}));
  return new Error(err.message || err.error || fallback);
};

/** Ventas del rango con sus datos contables. Con `q` y sin fechas busca en todo el historial. */
export const getOnlineSalesLedger = async ({ from, to, q } = {}) => {
  const params = new URLSearchParams();
  if (from) params.append('from', from);
  if (to) params.append('to', to);
  if (q) params.append('q', q);
  const response = await fetch(`${API_URL}/online-sales-ledger?${params.toString()}`, { headers: headers() });
  if (!response.ok) throw await ledgerError(response, 'No se pudo cargar el libro de ventas en línea');
  return response.json();
};

/** Guarda campos contables de una venta. `changes`: { campo: valor } (vacío borra). Devuelve la fila actualizada. */
export const updateOnlineSaleLedger = async (saleId, changes) => {
  const response = await fetch(`${API_URL}/online-sales-ledger/${saleId}`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(changes)
  });
  if (!response.ok) throw await ledgerError(response, 'No se pudo guardar el cambio');
  return response.json();
};

/** Aplica los mismos campos a varias ventas. `onlyEmpty` evita pisar lo ya anotado. */
export const bulkUpdateOnlineSaleLedger = async (saleIds, changes, onlyEmpty = true) => {
  const response = await fetch(`${API_URL}/online-sales-ledger/bulk`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ saleIds, changes, onlyEmpty })
  });
  if (!response.ok) throw await ledgerError(response, 'No se pudo aplicar el cambio en lote');
  return response.json();
};

/** Bloquea (`locked` true) o desbloquea líneas del libro. Devuelve las filas actualizadas. */
export const lockOnlineSaleLedger = async (saleIds, locked) => {
  const response = await fetch(`${API_URL}/online-sales-ledger/lock`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ saleIds, locked })
  });
  if (!response.ok) throw await ledgerError(response, locked ? 'No se pudo bloquear' : 'No se pudo desbloquear');
  return response.json();
};

// ── Periodos de revisión del libro: abrir, cerrar (bloquea el rango), reabrir (solo admin), borrar (si está abierto) ──

export const getOnlineLedgerPeriods = async () => {
  const response = await fetch(`${API_URL}/online-sales-ledger/periods`, { headers: headers() });
  if (!response.ok) throw await ledgerError(response, 'No se pudieron cargar los periodos de revisión');
  return response.json();
};

export const openOnlineLedgerPeriod = async (from, to, note) => {
  const response = await fetch(`${API_URL}/online-sales-ledger/periods`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ from, to, note })
  });
  if (!response.ok) throw await ledgerError(response, 'No se pudo abrir el periodo');
  return response.json();
};

const periodAction = async (id, action, fallback) => {
  const response = await fetch(`${API_URL}/online-sales-ledger/periods/${id}/${action}`, { method: 'POST', headers: headers() });
  if (!response.ok) throw await ledgerError(response, fallback);
  return response.json();
};
export const closeOnlineLedgerPeriod = (id) => periodAction(id, 'close', 'No se pudo cerrar el periodo');
export const reopenOnlineLedgerPeriod = (id) => periodAction(id, 'reopen', 'No se pudo reabrir el periodo');

export const deleteOnlineLedgerPeriod = async (id) => {
  const response = await fetch(`${API_URL}/online-sales-ledger/periods/${id}`, { method: 'DELETE', headers: headers() });
  if (!response.ok) throw await ledgerError(response, 'No se pudo borrar el periodo');
};

// ── Revisiones: listado con avance, detalle y bitácora de lo que se hizo ──

export const getOnlineLedgerReviews = async () => {
  const response = await fetch(`${API_URL}/online-sales-ledger/reviews`, { headers: headers() });
  if (!response.ok) throw await ledgerError(response, 'No se pudo cargar el listado de revisiones');
  return response.json();
};

export const getOnlineLedgerReviewDetail = async (id) => {
  const response = await fetch(`${API_URL}/online-sales-ledger/reviews/${id}`, { headers: headers() });
  if (!response.ok) throw await ledgerError(response, 'No se pudo cargar la revisión');
  return response.json();
};

/** kind: edits | locks | period | (vacío = todo). */
export const getOnlineLedgerReviewLog = async (id, { kind = '', q = '', page = 0, size = 50 } = {}) => {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  if (kind) params.set('kind', kind);
  if (q) params.set('q', q);
  const response = await fetch(`${API_URL}/online-sales-ledger/reviews/${id}/log?${params}`, { headers: headers() });
  if (!response.ok) throw await ledgerError(response, 'No se pudo cargar la bitácora de la revisión');
  return response.json();
};

/** Descarga el Excel del periodo (Ventas, Comisiones, Moto, Faltantes). */
export const downloadOnlineSalesLedgerExcel = async (from, to) => {
  const response = await fetch(
    `${API_URL}/online-sales-ledger/export?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    { headers: getAuthHeader() }
  );
  if (!response.ok) throw await ledgerError(response, 'No se pudo descargar el Excel');
  const blob = await response.blob();
  const match = (response.headers.get('Content-Disposition') || '').match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || `ventas-en-linea-${from}_${to}.xlsx`;
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
  return filename;
};

// ─── Pedidos del bot de WhatsApp por confirmar ─────────────────────

const botOrderRequest = async (path, options, fallback) => {
  const response = await fetch(`${API_URL}/online-sales/bot-orders${path}`, { headers: headers(), ...options });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || err.error || fallback);
  }
  return response.status === 204 ? null : response.json();
};

/** Pedidos que tomó el bot y esperan que un asesor confirme el pago (status BORRADOR por defecto). */
export const getBotOrders = (status = 'BORRADOR') =>
  botOrderRequest(`?status=${encodeURIComponent(status)}`, {}, 'No se pudieron cargar los pedidos del bot.');

/** Crea la venta en línea con la referencia del depósito o la autorización de VisaLink. */
export const confirmBotOrder = (id, { reference, paymentMethod }) =>
  botOrderRequest(`/${id}/confirm`, { method: 'POST', body: JSON.stringify({ reference, paymentMethod }) },
    'No se pudo confirmar el pedido.');

/** Le escribe al cliente por WhatsApp pidiéndole el número de boleta, transferencia o autorización que falta. */
export const askBotOrderPayment = (id) =>
  botOrderRequest(`/${id}/ask`, { method: 'POST' }, 'No se pudo pedir el número al cliente.');

export const discardBotOrder = (id, reason) =>
  botOrderRequest(`/${id}/discard`, { method: 'POST', body: JSON.stringify({ reason }) }, 'No se pudo descartar el pedido.');

// ─── Pedidos de la página por confirmar ─────────────────────────────

const storeOrderRequest = async (path, options, fallback) => {
  const response = await fetch(`${API_URL}/online-sales/store-orders${path}`, { headers: headers(), ...options });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || err.error || fallback);
  }
  return response.status === 204 ? null : response.json();
};

/** Pedidos de la página (tarjeta o contra entrega) que esperan confirmación con el cliente. */
export const getStoreOrdersToConfirm = () => storeOrderRequest('', {}, 'No se pudieron cargar los pedidos de la página.');

/** Crea la venta en línea. Con tarjeta va el número de autorización que dio el cliente. */
export const confirmStoreOrder = (id, authorization) =>
  storeOrderRequest(`/${id}/confirm`, { method: 'POST', body: JSON.stringify({ authorization }) }, 'No se pudo confirmar el pedido.');

/** El bot le escribe al cliente pidiendo la autorización (tarjeta) o que confirme su dirección (contra entrega). */
export const askStoreOrder = (id) =>
  storeOrderRequest(`/${id}/ask`, { method: 'POST' }, 'No se pudo mandar el mensaje.');

export const discardStoreOrder = (id, reason) =>
  storeOrderRequest(`/${id}/discard`, { method: 'POST', body: JSON.stringify({ reason }) }, 'No se pudo descartar el pedido.');

// ─── Venta desde Conversaciones de WhatsApp ─────────────────────────

const chatSaleRequest = async (path, body, fallback) => {
  const response = await fetch(`${API_URL}/online-sales/from-chat${path}`, {
    headers: headers(),
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {})
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || err.error || fallback);
  }
  return response.json();
};

/** Lo que ya se sabe del cliente del chat y el mensaje de remarketing que está contestando (origin). */
export const getChatSalePrefill = (contactId) =>
  chatSaleRequest(`/contacts/${contactId}`, null, 'No se pudieron cargar los datos del cliente.');
/** Colores (common = los que se fabrican en ese producto) y tallas. */
export const getChatSaleProduct = (productId) =>
  chatSaleRequest(`/products/${productId}`, null, 'No se pudieron cargar los colores.');
/** Total con la promoción vigente y el código de cliente; no guarda nada. */
export const quoteChatSale = (contactId, form) =>
  chatSaleRequest(`/contacts/${contactId}/quote`, form, 'No se pudo calcular el total.');
export const createChatSale = (contactId, form) =>
  chatSaleRequest(`/contacts/${contactId}/sale`, form, 'No se pudo guardar la venta.');

// ─── Promociones en venta en línea ──────────────────────────────

/** Promociones vigentes marcadas «Venta en línea» en Kioscos > Promociones. */
export const getOnlinePromotions = async () => {
  const response = await fetch(`${API_URL}/online-sale-promotions`, { headers: headers() });
  if (!response.ok) throw new Error('No se pudieron cargar las promociones');
  return response.json();
};

/** Calcula la promoción sobre las líneas (precio normal). Sin promotionId usa la que dé más. */
export const estimateOnlinePromotion = async (data) => {
  const response = await fetch(`${API_URL}/online-sale-promotions/estimate`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(data)
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'No se pudo calcular la promoción');
  }
  return response.json();
};
