import { getAuthHeader } from './authService';
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080/api';

const headers = () => ({ 'Content-Type': 'application/json', ...getAuthHeader() });

const handleResponse = async (response, fallbackMsg) => {
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: fallbackMsg }));
    throw new Error(err.message || fallbackMsg);
  }
  return response.json();
};

// ─── Inventario ────────────────────────────────────────────────
export const getLeatherInventory = async () => {
  const res = await fetch(`${API_URL}/leather/inventory`, { headers: headers() });
  return handleResponse(res, 'Error al obtener inventario de cuero');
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
