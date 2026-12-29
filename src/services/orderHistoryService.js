import { getAuthHeader } from './authService';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080/api';

const getJson = async (path, fallback) => {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: fallback }));
    throw new Error(err.message || fallback);
  }
  return response.json();
};

/** Historial de una orden de producción: pasos, qué la detiene y línea de tiempo. */
export const getProductionOrderHistory = (productionOrderId) =>
  getJson(`/order-history/production-order/${productionOrderId}`, 'No se pudo cargar el historial de la orden');

/** Historial de una venta en línea (incluye su orden de producción, si tiene). */
export const getOnlineSaleHistory = (onlineSaleId) =>
  getJson(`/order-history/online-sale/${onlineSaleId}`, 'No se pudo cargar el historial de la venta');

/** Ventas en línea sin enviar y órdenes con rechazos recientes; primero las detenidas. */
export const getOrdersNeedingAttention = (days = 7) =>
  getJson(`/order-history/attention?days=${days}`, 'No se pudieron cargar las órdenes detenidas');
