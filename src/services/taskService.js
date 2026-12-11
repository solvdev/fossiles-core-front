/**
 * Servicio para gestión de tareas de producción por mesa
 */

import { getAuthHeader } from './authService';
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080/api';

const headers = () => ({
  'Content-Type': 'application/json',
  ...getAuthHeader()
});

export const getTasks = async () => {
  const response = await fetch(`${API_URL}/tasks`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener tareas' }));
    throw new Error(err.message || 'Error al obtener tareas');
  }
  return response.json();
};

export const getTaskById = async (id) => {
  const response = await fetch(`${API_URL}/tasks/${id}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener tarea' }));
    throw new Error(err.message || 'Error al obtener tarea');
  }
  return response.json();
};

export const getTasksByProductionOrder = async (productionOrderId) => {
  const response = await fetch(`${API_URL}/tasks/production-order/${productionOrderId}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener tareas' }));
    throw new Error(err.message || 'Error al obtener tareas');
  }
  return response.json();
};

export const getTasksByDesk = async (desk) => {
  const response = await fetch(`${API_URL}/tasks/desk/${desk}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener tareas por mesa' }));
    throw new Error(err.message || 'Error al obtener tareas por mesa');
  }
  return response.json();
};

/**
 * Tablero del día en una sola consulta liviana: las tareas activas de la fecha, las que siguen
 * sin mesa y los conteos de «Por cortar» y «Atrasadas». Si el servidor todavía no lo tiene
 * (404/405) el error trae `status` para que la pantalla caiga al listado completo.
 */
export const getBoardTasks = async (date) => {
  const response = await fetch(`${API_URL}/tasks/board?date=${encodeURIComponent(date)}`, { headers: headers() });
  if (!response.ok) {
    const err = new Error('No se pudo cargar el tablero');
    err.status = response.status;
    throw err;
  }
  return response.json();
};

export const getTasksByDate = async (date) => {
  const response = await fetch(`${API_URL}/tasks/date/${date}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener tareas por fecha' }));
    throw new Error(err.message || 'Error al obtener tareas por fecha');
  }
  return response.json();
};

export const updateTaskStatus = async (id, status, reason) => {
  const response = await fetch(`${API_URL}/tasks/${id}/status`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(reason ? { status, reason } : { status })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al actualizar estado' }));
    throw new Error(err.message || 'Error al actualizar estado');
  }
  return response.json();
};

const putOrPostTask = async (path, method, body, fallback) => {
  const response = await fetch(`${API_URL}/tasks/${path}`, {
    method,
    headers: headers(),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: fallback }));
    throw new Error(err.message || fallback);
  }
  return response.json();
};

/** Pausa una tarea en proceso. El motivo es obligatorio; el reloj se detiene. */
export const pauseTask = (id, reason) =>
  putOrPostTask(`${id}/pause`, 'PUT', { reason }, 'No se pudo pausar la tarea');

/** Reanuda una tarea pausada. */
export const resumeTask = (id, reason) =>
  putOrPostTask(`${id}/resume`, 'PUT', { reason }, 'No se pudo reanudar la tarea');

/** Cancela una tarea con motivo: sus unidades vuelven a «no asignado». */
export const cancelTask = (id, reason) => updateTaskStatus(id, 'CANCELLED', reason);

/** El jefe perdona el atraso de una tarea (vuelve a ser comisionable). Motivo obligatorio. */
export const forgiveTaskDelay = (id, reason) =>
  putOrPostTask(`${id}/forgive-delay`, 'POST', { reason }, 'No se pudo perdonar el atraso');

/** Agrega productos [{ productionOrderItemId, quantity }] a una tarea abierta. */
export const addTaskItems = (id, items) =>
  putOrPostTask(`${id}/items`, 'POST', items, 'No se pudieron agregar los productos');

/** Historial de la tarea: qué le pasó, cuándo, quién y por qué. */
export const getTaskHistory = async (id) => {
  const response = await fetch(`${API_URL}/tasks/${id}/history`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'No se pudo cargar el historial' }));
    throw new Error(err.message || 'No se pudo cargar el historial');
  }
  return response.json();
};

export const getTaskTicket = async (id) => {
  const response = await fetch(`${API_URL}/tasks/${id}/ticket`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener boleta' }));
    throw new Error(err.message || 'Error al obtener boleta');
  }
  return response.json();
};

export const getTicketsByProductionOrder = async (productionOrderId) => {
  const response = await fetch(`${API_URL}/tasks/production-order/${productionOrderId}/tickets`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener boletas' }));
    throw new Error(err.message || 'Error al obtener boletas');
  }
  return response.json();
};

export const scheduleTask = async (id, data) => {
  const response = await fetch(`${API_URL}/tasks/${id}/schedule`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(data)
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al programar tarea' }));
    throw new Error(err.message || 'Error al programar tarea');
  }
  return response.json();
};

/**
 * Pide mesa al backend con la regla única del sistema: día de la tarea, mesa con menos carga
 * que tenga cupo y desempate al azar. Solo acepta tareas pendientes y troqueladas.
 */
export const autoAssignTaskDesk = async (id) => {
  const response = await fetch(`${API_URL}/tasks/${id}/auto-desk`, {
    method: 'POST',
    headers: headers(),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al asignar mesa' }));
    throw new Error(err.message || 'Error al asignar mesa');
  }
  return response.json();
};

export const moveTaskItem = async (taskItemId, targetDesk, targetDate) => {
  const response = await fetch(`${API_URL}/tasks/move-item`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({
      taskItemId,
      targetDesk: targetDesk != null ? Number(targetDesk) : null,
      targetDate: targetDate || null,
    }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al mover producto entre mesas' }));
    throw new Error(err.message || 'Error al mover producto entre mesas');
  }
  // { taskItemId, sourceTask, sourceTaskDeletedId, targetTask }
  return response.json();
};


export const toggleDieCut = async (id, dieCutReady) => {
  const response = await fetch(`${API_URL}/tasks/${id}/die-cut`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ dieCutReady })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al actualizar troquelado' }));
    throw new Error(err.message || 'Error al actualizar troquelado');
  }
  return response.json();
};

export const setLeatherDelivery = async (id, delivered) => {
  const response = await fetch(`${API_URL}/tasks/${id}/leather-delivery`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ delivered })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al actualizar entrega de cuero' }));
    throw new Error(err.message || 'Error al actualizar entrega de cuero');
  }
  return response.json();
};

export const setTaskItemLeatherDelivery = async (taskId, taskItemId, delivered) => {
  const response = await fetch(`${API_URL}/tasks/${taskId}/leather-delivery/item/${taskItemId}`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ delivered })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al actualizar entrega de cuero por producto' }));
    throw new Error(err.message || 'Error al actualizar entrega de cuero por producto');
  }
  return response.json();
};

// ==================== TROQUELADO POR PRODUCTO ====================

/**
 * Marca o desmarca el troquelado de un producto. El backend exige cuero, y lo acepta del
 * producto o de la tarea.
 *
 * @returns {Promise<Object>} la tarea completa, con su troquelado ya consolidado
 */
export const setTaskItemDieCut = async (taskId, taskItemId, dieCutReady) => {
  const response = await fetch(`${API_URL}/tasks/${taskId}/die-cut/item/${taskItemId}`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ dieCutReady }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al marcar el troquelado' }));
    throw new Error(err.message || 'Error al marcar el troquelado');
  }
  return response.json();
};

/**
 * Marca el corte de todos los productos de la tarea que falten, de una vez. Con
 * `deliverLeather` entrega antes el cuero de los que no lo tienen; sin él, esos se saltan.
 * Devuelve { task, cutItems, leatherDeliveredItems, skippedWithoutLeather }.
 */
export const setTaskDieCutAll = async (taskId, deliverLeather) => {
  const response = await fetch(`${API_URL}/tasks/${taskId}/die-cut/all`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ deliverLeather: Boolean(deliverLeather) }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al marcar el corte de la tarea' }));
    throw new Error(err.message || 'Error al marcar el corte de la tarea');
  }
  return response.json();
};

/**
 * Fija cuándo toca troquelar un producto. Solo acepta días hábiles.
 *
 * @param {string|null} plannedDate yyyy-MM-dd, o null para quitarla
 */
export const setTaskItemDieCutPlannedDate = async (taskId, taskItemId, plannedDate) => {
  const response = await fetch(`${API_URL}/tasks/${taskId}/die-cut/item/${taskItemId}/planned-date`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ plannedDate: plannedDate || null }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al fijar la fecha de troquelado' }));
    throw new Error(err.message || 'Error al fijar la fecha de troquelado');
  }
  return response.json();
};

/**
 * Saca los productos sin troquelar a una tarea hermana, para que el resto pueda bajar a
 * mesa. No hace nada si están todos cortados o ninguno lo está.
 *
 * @returns {Promise<{split: boolean, movedItems: number, siblingTaskCode: string, message: string}>}
 */
export const splitUncutDieCutItems = async (taskId) => {
  const response = await fetch(`${API_URL}/tasks/${taskId}/die-cut/split-uncut`, {
    method: 'POST',
    headers: headers(),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al separar los productos sin troquelar' }));
    throw new Error(err.message || 'Error al separar los productos sin troquelar');
  }
  return response.json();
};

/**
 * Tareas pendientes con algún producto sin cortar, con sus productos. Excluye cinchos,
 * igual que el resto del Organizador.
 */
export const getDieCutPending = async () => {
  const response = await fetch(`${API_URL}/tasks/organizer/die-cut-pending`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener la lista por troquelar' }));
    throw new Error(err.message || 'Error al obtener la lista por troquelar');
  }
  return response.json();
};

export const setMaterialsDelivery = async (id, delivered, force = false) => {
  const response = await fetch(`${API_URL}/tasks/${id}/materials-delivery`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ delivered, force: Boolean(force) })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al actualizar entrega de materiales' }));
    throw new Error(err.message || 'Error al actualizar entrega de materiales');
  }
  return response.json();
};

export const setTaskItemMaterialsDelivery = async (taskId, taskItemId, delivered, force = false) => {
  const response = await fetch(`${API_URL}/tasks/${taskId}/materials-delivery/item/${taskItemId}`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ delivered, force: Boolean(force) })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al actualizar entrega de materiales por producto' }));
    throw new Error(err.message || 'Error al actualizar entrega de materiales por producto');
  }
  return response.json();
};

export const bulkDieCut = async (productionOrderId, dieCutReady) => {
  const response = await fetch(`${API_URL}/tasks/production-order/${productionOrderId}/die-cut`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ dieCutReady })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al actualizar troquelado masivo' }));
    throw new Error(err.message || 'Error al actualizar troquelado masivo');
  }
  return response.json();
};

// ==================== MATERIALS VIEW ====================

/**
 * Vista materiales del día.
 * options: {} = pendientes; { includeDelivered: true } = entregadas; { scheduleDay: true } = todas.
 */
export const getMaterialsView = async (date, options = {}) => {
  const params = new URLSearchParams();
  if (date) params.append('date', date);
  if (options.includeDelivered) params.append('includeDelivered', 'true');
  if (options.scheduleDay) params.append('scheduleDay', 'true');
  const qs = params.toString() ? `?${params.toString()}` : '';
  const response = await fetch(`${API_URL}/tasks/materials-view${qs}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener vista de materiales' }));
    throw new Error(err.message || 'Error al obtener vista de materiales');
  }
  return response.json();
};

export const getMaterialsViewByOrder = async (productionOrderId, options = {}) => {
  const params = new URLSearchParams();
  if (options.includeDelivered) params.append('includeDelivered', 'true');
  const qs = params.toString() ? `?${params.toString()}` : '';
  const response = await fetch(`${API_URL}/tasks/materials-view/production-order/${productionOrderId}${qs}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener vista de materiales' }));
    throw new Error(err.message || 'Error al obtener vista de materiales');
  }
  return response.json();
};

export const setTaskItemMaterialPick = async (taskId, taskItemId, materialId, picked) => {
  const response = await fetch(
    `${API_URL}/tasks/${taskId}/materials-pick/item/${taskItemId}/material/${materialId}`,
    {
      method: 'PUT',
      headers: headers(),
      body: JSON.stringify({ picked: Boolean(picked) }),
    }
  );
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al actualizar línea de receta' }));
    throw new Error(err.message || 'Error al actualizar línea de receta');
  }
  return response.json();
};

export const updateTaskWaste = async (id, wasteQuantity, wasteNotes) => {
  const response = await fetch(`${API_URL}/tasks/${id}/waste`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ wasteQuantity, wasteNotes })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al registrar desperdicio' }));
    throw new Error(err.message || 'Error al registrar desperdicio');
  }
  return response.json();
};

export const getDesksCount = async () => {
  const response = await fetch(`${API_URL}/tasks/desks-count`, { headers: headers() });
  if (!response.ok) return { count: 12 };
  return response.json();
};

export const deleteTask = async (id) => {
  const response = await fetch(`${API_URL}/tasks/${id}`, {
    method: 'DELETE',
    headers: headers()
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al eliminar tarea' }));
    throw new Error(err.message || 'Error al eliminar tarea');
  }
  return true;
};

export const getDaySaleCandidates = async (taskId) => {
  const response = await fetch(`${API_URL}/tasks/${taskId}/day-sale-candidates`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener productos de venta del dia' }));
    throw new Error(err.message || 'Error al obtener productos de venta del dia');
  }
  return response.json();
};

export const addDaySaleItemsToTask = async (taskId, productionOrderItemIds) => {
  const response = await fetch(`${API_URL}/tasks/${taskId}/day-sale-items`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ productionOrderItemIds })
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al agregar productos de venta del dia' }));
    throw new Error(err.message || 'Error al agregar productos de venta del dia');
  }
  return response.json();
};

// ==================== ORGANIZADOR DE TAREAS ====================

/** Tareas PENDING atrasadas (fecha pasada) o sin fecha, con o sin mesa. */
export const getBacklogTasks = async () => {
  const response = await fetch(`${API_URL}/tasks/organizer/backlog`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener tareas pendientes' }));
    throw new Error(err.message || 'Error al obtener tareas pendientes');
  }
  return response.json();
};

/**
 * Tareas que se empezaron un día anterior y siguen abiertas (IN_PROGRESS atrasadas).
 * El backlog filtra PENDING en igualdad estricta, así que éstas no salían en ningún lado.
 */
export const getUnfinishedTasks = async () => {
  const response = await fetch(`${API_URL}/tasks/organizer/unfinished`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener tareas no terminadas' }));
    throw new Error(err.message || 'Error al obtener tareas no terminadas');
  }
  return response.json();
};

/**
 * Distribuye las tareas pendientes entre las mesas a partir de un día.
 *
 * El humano manda el día y, opcionalmente, el orden de las órdenes; la mesa la elige
 * el servidor. No se manda desksCount a propósito: el backend resuelve cuántas mesas
 * hay ese día desde su propia configuración.
 *
 * Va con `requireDieCut`: deja fuera las tareas con algún producto sin cortar. El backend
 * lo trae apagado por defecto para no cambiarle el reparto a otros clientes de la API.
 *
 * @param {string} startDate YYYY-MM-DD
 * @param {number} [horizonDays] días hacia adelante que puede usar
 * @param {Object} [schedulingPriorities] mapa { idDeOrden: prioridad } — rango 2..99
 * @returns {Promise<{placedTasks:number, notPlacedTasks:number, notPlaced:Array, message:string}>}
 */
export const planTasksWindow = async (startDate, horizonDays, schedulingPriorities) => {
  const params = new URLSearchParams();
  params.set('startDate', startDate);
  if (horizonDays != null) params.set('horizonDays', String(horizonDays));
  params.set('requireDieCut', 'true');
  const response = await fetch(`${API_URL}/tasks/plan-window?${params.toString()}`, {
    method: 'POST',
    headers: { ...headers(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ schedulingPriorities: schedulingPriorities || {} }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al distribuir el día' }));
    throw new Error(err.message || 'Error al distribuir el día');
  }
  return response.json();
};

/**
 * Error de la API que conserva el estado y el cuerpo: al confirmar, el 409 trae el motivo
 * (`PLAN_CHANGED`, `QTY_UNAVAILABLE`, `LOCK_TIMEOUT`) y, si cambió la carga, una vista previa nueva.
 */
const apiError = async (response, fallback) => {
  const body = await response.json().catch(() => null);
  const err = new Error((body && body.message) || fallback);
  err.status = response.status;
  err.body = body;
  return err;
};

/**
 * «Armar el día»: vista previa. No guarda nada: valida las tareas borrador, mide cada una
 * contra el límite y propone día y mesa orientativa para las que están por crearse.
 *
 * @param {Object} payload ver `buildDayPlanPayload` en utils/dayPlanHelper.js
 * @param {{signal?: AbortSignal}} [opts]
 */
export const previewDayPlan = async (payload, { signal } = {}) => {
  const response = await fetch(`${API_URL}/tasks/organizer/day-plan/preview`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(payload),
    signal,
  });
  if (!response.ok) throw await apiError(response, 'No se pudo calcular la propuesta del día');
  return response.json();
};

/**
 * «Armar el día»: confirma. Crea todas las tareas o ninguna. Lleva la huella de la vista
 * previa: si la carga cambió mientras tanto, el servidor responde 409 `PLAN_CHANGED`.
 */
export const confirmDayPlan = async (payload) => {
  const response = await fetch(`${API_URL}/tasks/organizer/day-plan/confirm`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await apiError(response, 'No se pudieron crear las tareas');
  return response.json();
};

export const getBlockedLeatherLines = async () => {
  const response = await fetch(`${API_URL}/tasks/blocked-leather`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al cargar cola sin cuero' }));
    throw new Error(err.message || 'Error al cargar cola sin cuero');
  }
  return response.json();
};

export const getDaySalesSummary = async (date) => {
  const query = date ? `?date=${encodeURIComponent(date)}` : '';
  const response = await fetch(`${API_URL}/tasks/day-sales-summary${query}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al cargar resumen del día' }));
    throw new Error(err.message || 'Error al cargar resumen del día');
  }
  return response.json();
};

export const getOplDispatchSummary = async (dispatchDate) => {
  const query = dispatchDate ? `?dispatchDate=${encodeURIComponent(dispatchDate)}` : '';
  const response = await fetch(`${API_URL}/tasks/opl-dispatch-summary${query}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al cargar resumen OPL' }));
    throw new Error(err.message || 'Error al cargar resumen OPL');
  }
  return response.json();
};


/** Ítems de UNA OP con su restante, paginados (para agregarlos a una tarea abierta). */
export const getDayPlanOrderItems = async (orderId, { page = 0, size = 50 } = {}) => {
  const response = await fetch(
    `${API_URL}/tasks/organizer/day-plan/orders/${orderId}/items?page=${page}&size=${size}`,
    { headers: headers() }
  );
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'No se pudieron cargar los productos de la orden' }));
    throw new Error(err.message || 'No se pudieron cargar los productos de la orden');
  }
  return response.json();
};

/**
 * Resumen de las OPs con restante (sin ítems): código, cliente, entrega, horas totales y
 * restantes, y cuántos ítems tiene. Los ítems se piden aparte, de una OP a la vez.
 */
export const getDayPlanOrders = async ({ type = 'ALL', search = '', page = 0, size = 200, withItems = false } = {}) => {
  const params = new URLSearchParams();
  if (type) params.set('type', type);
  if (search) params.set('search', search);
  params.set('page', String(page));
  params.set('size', String(size));
  // Con withItems cada OP trae sus productos con restante: una sola petición para toda la pantalla.
  if (withItems) params.set('withItems', 'true');
  const response = await fetch(`${API_URL}/tasks/organizer/day-plan/orders?${params.toString()}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'No se pudieron cargar las órdenes' }));
    throw new Error(err.message || 'No se pudieron cargar las órdenes');
  }
  return response.json();
};

/**
 * «Enviar a maquila» de Armar el día: crea una tarea por OP en la mesa de maquila del día,
 * sin tope de horas ni de productos.
 * @param {{ date: string, desk?: number, observations?: string,
 *   orders: { productionOrderId: number, items: { productionOrderItemId: number, quantity: number }[] }[] }} payload
 */
export const sendToMaquila = async (payload) => {
  const response = await fetch(`${API_URL}/tasks/organizer/day-plan/maquila`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await apiError(response, 'No se pudo mandar a maquila');
  return response.json();
};

/**
 * Historial de mesas: tareas (con su orden, mesa, horas y tiempos) entre dos fechas YYYY-MM-DD.
 * El back limita el rango a 93 días.
 */
export const getDeskHistory = async (from, to) => {
  const qs = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const response = await fetch(`${API_URL}/tasks/desk-history?${qs}`, { headers: headers() });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: 'Error al obtener el historial de mesas' }));
    throw new Error(err.message || 'Error al obtener el historial de mesas');
  }
  return response.json();
};
