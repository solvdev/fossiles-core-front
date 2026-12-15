import { getAuthHeader } from "./authService";

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:8080/api";

const headers = () => ({
  "Content-Type": "application/json",
  ...getAuthHeader(),
});

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      query.append(key, String(value));
    }
  });
  const raw = query.toString();
  return raw ? `?${raw}` : "";
};

const parseJson = async (response, fallbackMessage) => {
  if (response.ok) {
    return response.status === 204 ? null : response.json();
  }
  const errorData = await response.json().catch(() => ({ message: fallbackMessage }));
  throw new Error(errorData.message || fallbackMessage);
};

export const getKioskPosContext = async (kioskLocationId, filters = {}) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/context${toQuery({
      kioskLocationId,
      search: filters.search,
      categoryId: filters.categoryId,
      colorName: filters.colorName,
    })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el contexto POS del kiosko.");
};

export const createKioskPosSale = async (payload) => {
  const response = await fetch(`${API_URL}/kiosk-pos/sales`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "No se pudo registrar la venta de kiosko.");
};

/** Restaura venta eliminada con el mismo saleNumber. Solo admin; no mueve inventario. */
export const restoreKioskPosSale = async (payload) => {
  const response = await fetch(`${API_URL}/kiosk-pos/sales/restore`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "No se pudo restaurar la venta de kiosko.");
};

export const getKioskSaleById = async (saleId, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/sales/${saleId}${toQuery({ kioskLocationId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el detalle de la venta.");
};

/** Venta COMPLETED más antigua sin FEL; null si no hay pendientes. */
export const getOldestPendingFelSale = async (kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/sales/pending-fel${toQuery({ kioskLocationId })}`,
    { headers: headers() }
  );
  if (response.status === 204) return null;
  return parseJson(response, "No se pudo consultar ventas pendientes de FEL.");
};

export const updateKioskSalePayment = async (saleId, payload, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/sales/${saleId}/payment${toQuery({ kioskLocationId })}`,
    {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify(payload),
    }
  );
  return parseJson(response, "No se pudo actualizar la forma de pago.");
};

export const updateKioskSaleInvoiceContact = async (saleId, kioskLocationId, payload) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/sales/${saleId}/invoice-contact${toQuery({ kioskLocationId })}`,
    {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify(payload || {}),
    }
  );
  return parseJson(response, "No se pudo actualizar los datos de facturación.");
};

export const voidKioskSale = async (saleId, payload, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/sales/${saleId}/void${toQuery({ kioskLocationId })}`,
    {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(payload),
    }
  );
  return parseJson(response, "No se pudo anular la venta.");
};

export const getMyKioskSales = async (startDate, endDate, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/sales/my-kiosk${toQuery({ startDate, endDate, kioskLocationId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el historial de ventas del kiosko.");
};

export const getMyKioskReport = async (startDate, endDate, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/reports/my-kiosk${toQuery({ startDate, endDate, kioskLocationId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el reporte del kiosko.");
};

export const getKioskManagerDashboard = async (kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/dashboard/manager${toQuery({ kioskLocationId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el resumen del kiosko.");
};

export const getGeneralKioskReport = async (startDate, endDate, paymentKind) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/reports/general${toQuery({ startDate, endDate, paymentKind })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el reporte general de kioskos.");
};

export const getGeneralKioskSalesDetail = async (startDate, endDate, kioskLocationId, paymentKind) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/reports/general/sales${toQuery({
      startDate,
      endDate,
      kioskLocationId,
      paymentKind,
    })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudieron cargar las ventas para exportar.");
};

export const getConsolidatedKioskSalesReport = async (startDate, endDate, kioskLocationIds) => {
  const query = new URLSearchParams();
  if (startDate) query.append("startDate", startDate);
  if (endDate) query.append("endDate", endDate);
  (kioskLocationIds || []).forEach((id) => query.append("kioskLocationIds", id));
  const raw = query.toString();
  const response = await fetch(
    `${API_URL}/kiosk-pos/reports/consolidated-sales${raw ? `?${raw}` : ""}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el reporte de ventas consolidadas.");
};

export const getKioskSalesByProductColorReport = async (startDate, endDate, kioskLocationId, includeZeroSales = true) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/reports/sales-by-product-color${toQuery({
      startDate,
      endDate,
      kioskLocationId,
      includeZeroSales,
    })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el reporte de ventas por producto y color.");
};

export const getGeneralKioskDisbursements = async (startDate, endDate, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/reports/general/disbursements${toQuery({
      startDate,
      endDate,
      kioskLocationId,
    })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudieron cargar los desembolsos.");
};

export const getGeneralKioskBankDeposits = async (startDate, endDate, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/reports/general/bank-deposits${toQuery({
      startDate,
      endDate,
      kioskLocationId,
    })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudieron cargar los depósitos bancarios.");
};

export const getGeneralKioskVouchers = async (startDate, endDate, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/reports/general/vouchers${toQuery({
      startDate,
      endDate,
      kioskLocationId,
    })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudieron cargar los vouchers de tarjeta.");
};

export const getKioskMainSheetReport = async (physicalCountId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/reports/main-sheet${toQuery({ physicalCountId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar la hoja principal.");
};

export const certifyKioskMainSheetReport = async (physicalCountId, payload) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/reports/main-sheet/certify${toQuery({ physicalCountId })}`,
    {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(payload),
    }
  );
  return parseJson(response, "No se pudo certificar la hoja principal.");
};

export const getCurrentCashSession = async (kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/cash-session/current${toQuery({ kioskLocationId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el estado de caja.");
};

export const openCashSession = async (kioskLocationId) => {
  const response = await fetch(`${API_URL}/kiosk-pos/cash-session/open`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ kioskLocationId: kioskLocationId ? Number(kioskLocationId) : null }),
  });
  return parseJson(response, "No se pudo abrir la caja.");
};

export const closeCashSession = async (sessionId, payload) => {
  const response = await fetch(`${API_URL}/kiosk-pos/cash-session/${sessionId}/close`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload || {}),
  });
  return parseJson(response, "No se pudo cerrar la caja.");
};

export const listCashSessionExpenses = async (sessionId) => {
  const response = await fetch(`${API_URL}/kiosk-pos/cash-session/${sessionId}/expenses`, {
    headers: headers(),
  });
  return parseJson(response, "No se pudieron cargar los gastos de caja.");
};

export const addCashSessionExpense = async (sessionId, payload) => {
  const response = await fetch(`${API_URL}/kiosk-pos/cash-session/${sessionId}/expenses`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload || {}),
  });
  return parseJson(response, "No se pudo registrar el gasto.");
};

export const getCashSessionDailySummaries = async (startDate, endDate, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/cash-session/daily-summary${toQuery({
      startDate,
      endDate,
      kioskLocationId,
    })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el resumen de caja por día.");
};

export const getCashSessionHistory = async (startDate, endDate, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/cash-session/history${toQuery({
      startDate,
      endDate,
      kioskLocationId,
    })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el historial de cierres de caja.");
};

export const getCashCloseReport = async (sessionId) => {
  const response = await fetch(`${API_URL}/kiosk-pos/cash-session/${sessionId}/close-report`, {
    headers: headers(),
  });
  return parseJson(response, "No se pudo cargar el reporte de cierre de caja.");
};

export const getKioskProductAvailability = async (productId, colorId, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/availability${toQuery({
      productId,
      colorId,
      includeCurrentKiosk: false,
      kioskLocationId,
    })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo consultar disponibilidad en otros kioskos.");
};

export const lookupTaxpayerByNit = async (taxId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/taxpayers/lookup${toQuery({ taxId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo consultar el NIT en FEL.");
};

/** @deprecated Use lookupTaxpayerByNit */
export const getKioskCustomerByTaxId = async (taxId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/customers/by-tax-id${toQuery({ taxId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo consultar datos de cliente por NIT.");
};

export const getKioskPromotions = async (activeOnly = true, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/promotions${toQuery({ activeOnly, kioskLocationId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudieron cargar las promociones.");
};

/** Promociones que ya terminaron (solo administradores), para facturar ventas atrasadas. */
export const getPastKioskPromotions = async (kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/promotions/past${toQuery({ kioskLocationId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudieron cargar las promociones anteriores.");
};

export const createKioskPromotion = async (payload) => {
  const response = await fetch(`${API_URL}/kiosk-pos/promotions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "No se pudo crear la promoción.");
};

export const estimateKioskPromotionDiscount = async (payload) => {
  const response = await fetch(`${API_URL}/kiosk-pos/promotions/estimate`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "No se pudo estimar el descuento.");
};

/** Simulador: calcula una promoción (guardada, en borrador o sin guardar) sin vender. */
export const simulateKioskPromotion = async (payload) => {
  const response = await fetch(`${API_URL}/kiosk-pos/promotions/simulate`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "No se pudo simular la promoción.");
};

/** Aprueba la promoción: desde ahora el POS la usa. */
export const approveKioskPromotion = async (id) => {
  const response = await fetch(`${API_URL}/kiosk-pos/promotions/${id}/approve`, {
    method: "POST",
    headers: headers(),
  });
  return parseJson(response, "No se pudo aprobar la promoción.");
};

/** Vuelve la promoción a borrador: el POS deja de usarla. */
export const returnKioskPromotionToDraft = async (id) => {
  const response = await fetch(`${API_URL}/kiosk-pos/promotions/${id}/draft`, {
    method: "POST",
    headers: headers(),
  });
  return parseJson(response, "No se pudo pasar la promoción a borrador.");
};

export const updateKioskPromotion = async (id, payload) => {
  const response = await fetch(`${API_URL}/kiosk-pos/promotions/${id}`, {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "No se pudo actualizar la promoción.");
};

export const deleteKioskPromotion = async (id) => {
  const response = await fetch(`${API_URL}/kiosk-pos/promotions/${id}`, {
    method: "DELETE",
    headers: headers(),
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ message: "No se pudo eliminar la promoción." }));
    throw new Error(errorData.message || "No se pudo eliminar la promoción.");
  }
};

export const registerDepositSlip = async (saleId, payload, kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/sales/${saleId}/deposit-slip${toQuery({ kioskLocationId })}`,
    {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify(payload),
    }
  );
  return parseJson(response, "No se pudo registrar la boleta de depósito.");
};

export const getPendingDepositSummary = async (kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/deposits/pending-summary${toQuery({ kioskLocationId })}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el resumen de depósitos pendientes.");
};

export const startInternalCount = async (kioskLocationId, countDate) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/${kioskLocationId}/conteo-interno${toQuery({ countDate })}`,
    { method: "POST", headers: headers() }
  );
  return parseJson(response, "No se pudo iniciar el conteo interno.");
};

export const getInternalCountReport = async (internalCountId) => {
  const response = await fetch(`${API_URL}/kiosk-pos/conteo-interno/${internalCountId}`, {
    headers: headers(),
  });
  return parseJson(response, "No se pudo cargar el conteo interno.");
};

export const saveInternalCountItems = async (internalCountId, items) => {
  const response = await fetch(`${API_URL}/kiosk-pos/conteo-interno/${internalCountId}/items`, {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify(items),
  });
  return parseJson(response, "No se pudo guardar el conteo interno.");
};

export const saveInternalCountSnapshot = async (internalCountId, notes) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/conteo-interno/${internalCountId}/guardar${toQuery({ notes })}`,
    { method: "POST", headers: headers() }
  );
  return parseJson(response, "No se pudo guardar el snapshot del conteo interno.");
};

export const listInternalCountHistory = async (kioskLocationId) => {
  const response = await fetch(
    `${API_URL}/kiosk-pos/${kioskLocationId}/conteo-interno/historial`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo cargar el historial de conteos internos.");
};

/** Garantía por código de cliente (FOS-7K3P), celular o número de venta/factura. */
export const searchCustomerCodes = async (q) => {
  const response = await fetch(`${API_URL}/kiosk-pos/customer-codes/search?q=${encodeURIComponent(q || "")}`, {
    headers: headers(),
  });
  return parseJson(response, "No se pudo buscar la garantía.");
};

/** Registra el reclamo de una garantía (aceptada o no aplica) y devuelve el historial de reclamos de esa venta. */
export const registerWarrantyClaim = async (warrantyId, payload) => {
  const response = await fetch(`${API_URL}/kiosk-pos/customer-codes/${warrantyId}/claims`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJson(response, "No se pudo registrar el reclamo.");
};

/** Cliente que ya compró con ese celular: su código único y sus datos (el celular va en el cuerpo, no en la URL). */
export const getCustomerByPhone = async (phone) => {
  const response = await fetch(`${API_URL}/kiosk-pos/customer-codes/by-phone`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({ phone }),
  });
  return parseJson(response, "No se pudo consultar el cliente.");
};

/** Reglas vigentes del descuento con código de cliente. */
export const getCustomerCodeRules = async (kioskLocationId) => {
  const query = kioskLocationId ? `?kioskLocationId=${encodeURIComponent(kioskLocationId)}` : "";
  const response = await fetch(`${API_URL}/kiosk-pos/customer-codes/rules${query}`, { headers: headers() });
  return parseJson(response, "No se pudieron cargar las reglas del código.");
};
