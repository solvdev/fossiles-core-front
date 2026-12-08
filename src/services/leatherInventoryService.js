import { getAuthHeader } from './authService';
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080/api';

const headers = () => ({ 'Content-Type': 'application/json', ...getAuthHeader() });

const handleResponse = async (response, fallbackMsg) => {
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: fallbackMsg }));
    throw new Error(err.message || err.error || err.detail || fallbackMsg);
  }
  return response.json();
};

// ─── Inventario ────────────────────────────────────────────────
export const getLeatherInventory = async () => {
  const res = await fetch(`${API_URL}/leather/inventory`, { headers: headers() });
  return handleResponse(res, 'Error al obtener inventario de cuero');
};

export const getLeatherInventoryItem = async (materialId) => {
  const res = await fetch(`${API_URL}/leather/inventory/${materialId}`, { headers: headers() });
  return handleResponse(res, 'Error al obtener el inventario de cuero');
};

// ─── Movimientos ───────────────────────────────────────────────
export const getLeatherMovements = async (params = {}) => {
  const query = new URLSearchParams();
  if (params.materialId) query.set('materialId', params.materialId);
  if (params.from) query.set('from', params.from);
  if (params.to) query.set('to', params.to);
  const qs = query.toString();
  const res = await fetch(`${API_URL}/leather/movements${qs ? '?' + qs : ''}`, { headers: headers() });
  return handleResponse(res, 'Error al obtener movimientos de cuero');
};

export const getLeatherKardex = async (materialId, from, to) => {
  const res = await fetch(
    `${API_URL}/leather/kardex/${materialId}?from=${from}&to=${to}`,
    { headers: headers() }
  );
  return handleResponse(res, 'Error al obtener kardex de cuero');
};

export const getLeatherMovementsByPO = async (productionOrderId) => {
  const res = await fetch(
    `${API_URL}/leather/movements/production-order/${productionOrderId}`,
    { headers: headers() }
  );
  return handleResponse(res, 'Error al obtener consumos de cuero por orden');
};

// ─── Inicializar inventario faltante ────────────────────────────
export const initializeLeatherInventory = async () => {
  const res = await fetch(`${API_URL}/leather/inventory/initialize`, {
    method: 'POST', headers: headers()
  });
  return handleResponse(res, 'Error al inicializar inventario de cuero');
};

// ─── Recepción ─────────────────────────────────────────────────
export const createLeatherReception = async (data) => {
  const res = await fetch(`${API_URL}/leather/reception`, {
    method: 'POST', headers: headers(), body: JSON.stringify(data)
  });
  return handleResponse(res, 'Error al registrar recepción de cuero');
};

// ─── Entrega a Producción ──────────────────────────────────────
export const createLeatherDelivery = async (data) => {
  const res = await fetch(`${API_URL}/leather/delivery`, {
    method: 'POST', headers: headers(), body: JSON.stringify(data)
  });
  return handleResponse(res, 'Error al registrar entrega de cuero');
};

// ─── Editar movimiento (datos descriptivos) ────────────────────
export const updateLeatherMovement = async (id, data) => {
  const res = await fetch(`${API_URL}/leather/movements/${id}`, {
    method: 'PUT', headers: headers(), body: JSON.stringify(data)
  });
  return handleResponse(res, 'Error al editar movimiento');
};

// ─── Anular movimiento ─────────────────────────────────────────
export const cancelLeatherMovement = async (id, reason) => {
  const res = await fetch(`${API_URL}/leather/movements/${id}/cancel`, {
    method: 'POST', headers: headers(), body: JSON.stringify({ reason })
  });
  return handleResponse(res, 'Error al anular movimiento');
};


// ─── Requisición de cuero (Materiales entrega por tarea) ───────
export const getLeatherRequisitionQueue = async () => {
  const res = await fetch(`${API_URL}/leather/requisitions/queue`, { headers: headers() });
  return handleResponse(res, 'Error al obtener el cuero por entregar');
};

export const createLeatherRequisition = async (data) => {
  const res = await fetch(`${API_URL}/leather/requisitions`, {
    method: 'POST', headers: headers(), body: JSON.stringify(data),
  });
  return handleResponse(res, 'Error al registrar la requisición de cuero');
};

export const getLeatherRequisitions = async (from, to) => {
  const params = new URLSearchParams();
  if (from) params.append('from', from);
  if (to) params.append('to', to);
  const res = await fetch(`${API_URL}/leather/requisitions?${params}`, { headers: headers() });
  return handleResponse(res, 'Error al obtener las requisiciones de cuero');
};

let leatherModeCache = null;
/** ¿El cuero de las tareas ya solo lo entrega Materiales? Se pide una vez por carga de página. */
export const getLeatherRequisitionMode = () => {
  if (!leatherModeCache) {
    leatherModeCache = Promise.resolve()
      .then(() => fetch(`${API_URL}/leather/requisitions/mode`, { headers: headers() }))
      .then((res) => handleResponse(res, 'Error al consultar la entrega de cuero'))
      .catch(() => {
        leatherModeCache = null;
        return { materialsOwnsLeather: false, canDeliver: true };
      });
  }
  return leatherModeCache;
};

// ─── Control de Cuero: lecturas agregadas y valorizadas ─────────
const qs = (params = {}) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  });
  const s = q.toString();
  return s ? `?${s}` : '';
};

/** Existencias por cuero con valor al precio promedio, entradas/salidas del periodo y lo pendiente. */
export const getLeatherControlOverview = async ({ from, to } = {}) => {
  const res = await fetch(`${API_URL}/leather/control/overview${qs({ from, to })}`, { headers: headers() });
  return handleResponse(res, 'Error al obtener el resumen de cuero');
};

/** Movimientos paginados con totales del filtro. type: ENTRADA, SALIDA, ANULADO o VIGENTES. */
export const getLeatherControlMovements = async (params = {}) => {
  const res = await fetch(`${API_URL}/leather/control/movements${qs(params)}`, { headers: headers() });
  return handleResponse(res, 'Error al obtener movimientos de cuero');
};

/** Kardex valorizado de un cuero, con saldo inicial y saldo por línea. */
export const getLeatherControlKardex = async (materialId, { from, to } = {}) => {
  const res = await fetch(`${API_URL}/leather/control/kardex/${materialId}${qs({ from, to })}`, { headers: headers() });
  return handleResponse(res, 'Error al obtener kardex de cuero');
};

/** Órdenes activas con tareas aún sin cuero (para la entrega a producción). */
export const getLeatherDeliveryOrders = async () => {
  const res = await fetch(`${API_URL}/leather/control/delivery-orders`, { headers: headers() });
  return handleResponse(res, 'Error al obtener las órdenes pendientes de cuero');
};
