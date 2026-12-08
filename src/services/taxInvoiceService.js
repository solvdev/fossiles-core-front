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

export const listTaxInvoices = async (filters = {}) => {
  const response = await fetch(`${API_URL}/tax-invoices${toQuery(filters)}`, {
    headers: headers(),
  });
  return parseJson(response, "No se pudieron cargar las facturas.");
};

export const getTaxInvoiceSummary = async (filters = {}) => {
  const response = await fetch(`${API_URL}/tax-invoices/summary${toQuery({
    sourceType: filters.sourceType,
    documentType: filters.documentType,
    customerTaxId: filters.customerTaxId,
    internalNumber: filters.internalNumber,
    search: filters.search,
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    includeTests: filters.includeTests,
  })}`, {
    headers: headers(),
  });
  return parseJson(response, "No se pudo cargar el resumen de facturas.");
};

export const getTaxInvoiceById = async (id) => {
  const response = await fetch(`${API_URL}/tax-invoices/${id}`, {
    headers: headers(),
  });
  return parseJson(response, "No se pudo cargar la factura.");
};

export const getTaxInvoiceAttempts = async (id) => {
  const response = await fetch(`${API_URL}/tax-invoices/${id}/attempts`, {
    headers: headers(),
  });
  return parseJson(response, "No se pudo cargar la bitácora de la factura.");
};

export const createManualTaxInvoice = async (payload) => {
  const response = await fetch(`${API_URL}/tax-invoices/manual`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "No se pudo crear la factura manual.");
};

export const issueTaxInvoiceFromKioskSale = async (saleId) => {
  const response = await fetch(`${API_URL}/tax-invoices/from-kiosk-sale/${saleId}`, {
    method: "POST",
    headers: headers(),
  });
  return parseJson(response, "No se pudo emitir la factura POS.");
};

export const createDraftTaxInvoiceFromKioskSale = async (saleId) => {
  const response = await fetch(`${API_URL}/tax-invoices/draft-from-kiosk-sale/${saleId}`, {
    method: "POST",
    headers: headers(),
  });
  return parseJson(response, "No se pudo crear el borrador de factura POS.");
};

export const countMissingKioskSaleTaxInvoices = async ({
  kioskLocationId,
  fromDate,
  toDate,
} = {}) => {
  const response = await fetch(
    `${API_URL}/tax-invoices/kiosk-sales/missing-count${toQuery({
      kioskLocationId,
      fromDate,
      toDate,
    })}`,
    {
      method: "GET",
      headers: headers(),
    }
  );
  return parseJson(response, "No se pudo contar las ventas POS sin factura.");
};

export const backfillKioskSaleTaxInvoices = async ({
  kioskLocationId,
  fromDate,
  toDate,
} = {}) => {
  const response = await fetch(
    `${API_URL}/tax-invoices/kiosk-sales/backfill${toQuery({
      kioskLocationId,
      fromDate,
      toDate,
    })}`,
    {
      method: "POST",
      headers: headers(),
    }
  );
  return parseJson(response, "No se pudieron generar los borradores de factura POS.");
};

export const issueTaxInvoiceFromOnlineSale = async (saleId) => {
  const response = await fetch(`${API_URL}/tax-invoices/from-online-sale/${saleId}`, {
    method: "POST",
    headers: headers(),
  });
  return parseJson(response, "No se pudo emitir la factura de venta online.");
};

export const retryTaxInvoice = async (id) => {
  const response = await fetch(`${API_URL}/tax-invoices/${id}/retry`, {
    method: "POST",
    headers: headers(),
  });
  return parseJson(response, "No se pudo reintentar la certificación FEL.");
};

export const voidTaxInvoice = async (id, reason) => {
  const response = await fetch(`${API_URL}/tax-invoices/${id}/void`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ reason }),
  });
  return parseJson(response, "No se pudo anular la factura FEL.");
};

/** Emite NCRE/NDEB ligada a la factura {id}. payload: { documentType, reason, notes, lines[] } */
export const issueTaxInvoiceNote = async (id, payload) => {
  const response = await fetch(`${API_URL}/tax-invoices/${id}/notes`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "No se pudo emitir la nota FEL.");
};

export const listTaxInvoiceNotes = async (id) => {
  const response = await fetch(`${API_URL}/tax-invoices/${id}/notes`, {
    headers: headers(),
  });
  return parseJson(response, "No se pudieron cargar las notas de la factura.");
};

export const updateTaxInvoiceFelMetadata = async (id, payload) => {
  const response = await fetch(`${API_URL}/tax-invoices/${id}/fel-metadata`, {
    method: "PATCH",
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return parseJson(response, "No se pudieron actualizar los datos FEL.");
};

const FEL_INVOICE_REPORT_BASE_URL =
  "https://report.feel.com.gt/ingfacereport/ingfacereport_documento";

/** Facturas de ejemplo del kiosco de prueba: nunca pasaron por INFILE (UUID DEMO-…). */
export const isDemoFelUuid = (felUuid) => String(felUuid || "").trim().startsWith("DEMO-");

export const getFelInvoiceReportUrl = (felUuid) => {
  const uuid = String(felUuid || "").trim();
  if (!uuid) return null;
  if (isDemoFelUuid(uuid)) {
    return `${API_URL}/public/whatsapp/factura-prueba/${encodeURIComponent(uuid)}`;
  }
  return `${FEL_INVOICE_REPORT_BASE_URL}?uuid=${encodeURIComponent(uuid)}`;
};

export const openFelInvoiceReport = (felUuid) => {
  const url = getFelInvoiceReportUrl(felUuid);
  if (!url) {
    throw new Error("No hay UUID FEL para descargar la factura.");
  }
  const popup = window.open(url, "_blank", "noopener,noreferrer");
  if (!popup) {
    throw new Error("Permite ventanas emergentes para descargar la factura.");
  }
  return url;
};

export const downloadTaxInvoiceCertifiedXml = async (id, suggestedFilename) => {
  const response = await fetch(`${API_URL}/tax-invoices/${id}/certified-xml`, {
    headers: getAuthHeader(),
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ message: "No se pudo descargar el XML certificado." }));
    throw new Error(errorData.message || "No se pudo descargar el XML certificado.");
  }
  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") || "";
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || suggestedFilename || `factura-${id}.xml`;
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
  return filename;
};

/** Establecimientos FEL configurados (código, nombre y etiqueta "1 - CUEROGLAM"). */
export const getFelEstablishments = async () => {
  const response = await fetch(`${API_URL}/tax-invoices/establishments`, {
    headers: headers(),
  });
  return parseJson(response, "No se pudieron cargar los establecimientos.");
};

/**
 * Reporte de facturas por establecimiento (una fila por documento emitido o anulado, sin detalle).
 * establishmentCodes vacío = todos.
 */
export const getEstablishmentInvoiceReport = async ({
  fromDate,
  toDate,
  establishmentCodes = [],
} = {}) => {
  const query = new URLSearchParams();
  if (fromDate) query.append("fromDate", fromDate);
  if (toDate) query.append("toDate", toDate);
  (establishmentCodes || []).forEach((code) => query.append("establishmentCodes", String(code)));
  const raw = query.toString();
  const response = await fetch(
    `${API_URL}/tax-invoices/establishment-report${raw ? `?${raw}` : ""}`,
    { headers: headers() }
  );
  return parseJson(response, "No se pudo generar el reporte de facturas.");
};
