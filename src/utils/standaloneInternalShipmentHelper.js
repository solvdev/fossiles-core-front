/** Metadatos de envío interno ENVI sin orden de producción (notes en product_shipment). */

export function parseStandaloneInternalMeta(notes) {
  const lines = String(notes || "").split("\n");
  let recipientName = "";
  let recipientPhone = "";
  let recipientTaxId = "";
  let applyHalfPrice = true;
  let documentDate = "";
  let requestType = "PLANILLA";
  let discountPercent = null;
  let discountAmount = null;

  lines.forEach((raw) => {
    const line = String(raw || "").trim();
    const upper = line.toUpperCase();
    if (upper.startsWith("DESTINO:")) {
      const dest = line.slice(8).trim();
      const m = dest.match(/^(?:Personal interno|Externo)\s*[—-]\s*(.+?)(?:\s*\/\s*(?:Planilla|Defectos|Externo))?\s*$/i);
      recipientName = m ? m[1].trim() : dest;
    } else if (upper.startsWith("COLABORADOR_PHONE:")) {
      recipientPhone = line.slice(18).trim();
    } else if (upper.startsWith("COLABORADOR_NIT:")) {
      recipientTaxId = line.slice(16).trim();
    } else if (upper.startsWith("APPLY_HALF_PRICE:0")) {
      applyHalfPrice = false;
    } else if (upper.startsWith("REQUEST_TYPE:DEFECTOS")) {
      requestType = "DEFECTOS";
    } else if (upper.startsWith("REQUEST_TYPE:EXTERNO")) {
      requestType = "EXTERNO";
      applyHalfPrice = false;
    } else if (upper.startsWith("REQUEST_TYPE:PLANILLA")) {
      requestType = "PLANILLA";
    } else if (upper.startsWith("DOCUMENT_DATE:")) {
      documentDate = line.slice(14).trim();
    } else if (upper.startsWith("DISCOUNT_PERCENT:")) {
      const value = Number(line.slice(17).trim());
      if (Number.isFinite(value)) discountPercent = value;
    } else if (upper.startsWith("DISCOUNT_AMOUNT:")) {
      const value = Number(line.slice(16).trim());
      if (Number.isFinite(value)) discountAmount = value;
    }
  });

  if (requestType === "DEFECTOS" && discountPercent == null && discountAmount == null && applyHalfPrice) {
    discountPercent = 50;
  }

  return {
    recipientName,
    recipientPhone,
    recipientTaxId,
    applyHalfPrice,
    documentDate,
    requestType,
    discountPercent,
    discountAmount,
  };
}

/**
 * Precio unitario a cobrar según tipo de solicitud y descuento.
 * `employeeDiscountPercent` es el descuento propio del producto para colaboradores: solo cuenta en compras de planilla;
 * sin él se usa el 50 % general.
 */
export function computeInternalEnviUnitPrice(catalogPrice, meta, employeeDiscountPercent) {
  const ref = Number(catalogPrice);
  if (!Number.isFinite(ref) || ref <= 0) return null;

  const own = employeeDiscountPercent == null || employeeDiscountPercent === "" ? NaN : Number(employeeDiscountPercent);
  const isPurchase = !meta?.requestType || meta.requestType === "PLANILLA";
  if (isPurchase && Number.isFinite(own) && own >= 0 && own <= 100) {
    return ref * ((100 - own) / 100);
  }

  if (meta?.discountAmount != null && Number(meta.discountAmount) >= 0) {
    return Number(meta.discountAmount);
  }
  if (meta?.discountPercent != null && Number(meta.discountPercent) >= 0) {
    return ref * (Number(meta.discountPercent) / 100);
  }
  if (meta?.requestType === "EXTERNO") {
    return ref; // Externo sin descuento: precio de lista.
  }
  if (meta?.requestType === "PLANILLA" || meta?.applyHalfPrice !== false) {
    return ref * 0.5;
  }
  return ref;
}

export function getInternalEnviPriceNote(metaOrHalf) {
  const meta =
    metaOrHalf != null && typeof metaOrHalf === "object"
      ? metaOrHalf
      : { applyHalfPrice: metaOrHalf !== false };

  if (meta.requestType === "EXTERNO") {
    if (meta.discountAmount != null && Number(meta.discountAmount) > 0) {
      return `Precio unitario Q${Number(meta.discountAmount).toFixed(2)}`;
    }
    if (meta.discountPercent != null && Number(meta.discountPercent) > 0) {
      return `Precio con ${100 - Number(meta.discountPercent)}% de descuento sobre precio de lista`;
    }
    return "Precio de lista.";
  }
  if (meta.discountAmount != null && Number(meta.discountAmount) >= 0) {
    return `Precio unitario Q${Number(meta.discountAmount).toFixed(2)}`;
  }
  if (meta.discountPercent != null && Number(meta.discountPercent) >= 0) {
    return `Precio ${Number(meta.discountPercent)}% sobre precio de venta de catálogo`;
  }
  if (meta.applyHalfPrice !== false) {
    return "Precio 50% de descuento sobre precio de venta de catálogo";
  }
  return "Precios de referencia de catálogo.";
}

const REQUEST_TYPE_PRINT_LABELS = {
  PLANILLA: "Planilla",
  DEFECTOS: "Defectos",
  EXTERNO: "Externo",
};

export const EXTERNAL_PAYMENT_METHODS = [
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "DEPOSITO", label: "Depósito" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
  { value: "TARJETA", label: "Tarjeta" },
];

export function formatExternalPaymentMethod(method) {
  return EXTERNAL_PAYMENT_METHODS.find((m) => m.value === method)?.label || method || "—";
}

export function isExternalRequest(source) {
  return String(source?.requestType || "").toUpperCase() === "EXTERNO";
}

/** Total a cobrar de una solicitud (precio de catálogo de cada línea con el descuento del tipo de solicitud). */
export function computeInternalRequestTotal(request) {
  const meta = {
    requestType: request?.requestType,
    discountPercent: request?.discountPercent,
    discountAmount: request?.discountAmount,
  };
  return (request?.lines || []).reduce((sum, line) => {
    const unit = computeInternalEnviUnitPrice(line.catalogPrice, meta, line.employeeDiscountPercent);
    return sum + (unit != null ? unit * (Number(line.quantity) || 0) : 0);
  }, 0);
}

/** Texto legible para la sección Notas del ENVIO INTERNO impreso. */
export function buildInternalEnviPrintNotes(notes) {
  const meta = parseStandaloneInternalMeta(notes);
  const recipient = meta.recipientName || "Colaborador";
  const typeLabel = REQUEST_TYPE_PRINT_LABELS[meta.requestType] || "Planilla";
  const who = meta.requestType === "EXTERNO" ? "Externo" : "Personal interno";
  let text = `INTERNAL_ENVI:1 DESTINO: ${who} — ${recipient} / ${typeLabel}`;
  const userNotes = getStandaloneInternalUserNotes(notes);
  if (userNotes) {
    text += ` — ${userNotes}`;
  }
  return text;
}

export function isStandaloneInternalShipment(shipment) {
  if (!shipment) return false;
  if (shipment.productionOrderId != null || shipment.distributionId != null) {
    return false;
  }
  const notes = String(shipment.notes || "").toLowerCase();
  if (notes.includes("internal_envi") || notes.includes("personal interno")) {
    return true;
  }
  return /^ENVI-\d+$/i.test(String(shipment.shipmentNumber || "").trim());
}

/** Cualquier documento ENVI interno (standalone o ligado a OPI INTERNA). */
export function isInternalEnviShipment(shipment) {
  if (!shipment) return false;
  if (/^ENVI-\d+$/i.test(String(shipment.shipmentNumber || "").trim())) {
    return true;
  }
  return isStandaloneInternalShipment(shipment);
}

export function resolveInternalEnviCollaborator(shipment) {
  const meta = parseStandaloneInternalMeta(shipment?.notes);
  if (meta.recipientName) return meta.recipientName;
  const location = String(shipment?.locationName || "").trim();
  const fromLocation = location.match(/^(?:Personal interno|Externo)\s*[—-]\s*(.+?)(?:\s*\/\s*(?:Planilla|Defectos|Externo))?\s*$/i);
  if (fromLocation) return fromLocation[1].trim();
  return location || "—";
}

export function formatInternalRequestTypeLabel(source) {
  const requestType = source?.requestType || "PLANILLA";
  if (requestType === "OPI") {
    return "Producción OPI";
  }
  if (requestType === "PLANILLA") {
    return "Planilla (50%)";
  }
  if (requestType === "EXTERNO") {
    if (source?.discountAmount != null && Number(source.discountAmount) > 0) {
      return `Externo (Q${Number(source.discountAmount).toFixed(2)})`;
    }
    if (source?.discountPercent != null && Number(source.discountPercent) > 0) {
      return `Externo (${100 - Number(source.discountPercent)}% desc.)`;
    }
    return "Externo (precio de lista)";
  }
  if (source?.discountAmount != null && Number(source.discountAmount) >= 0) {
    return `Defectos (Q${Number(source.discountAmount).toFixed(2)})`;
  }
  if (source?.discountPercent != null && Number(source.discountPercent) >= 0) {
    return `Defectos (${Number(source.discountPercent)}%)`;
  }
  return "Defectos (50%)";
}

export function needsOpiProductionAuthorization(request) {
  if (!request?.productionOrderId) return false;
  if (request.opiAuthorizedAt) return false;
  return String(request.productionOrderStatus || "").toUpperCase() === "DRAFT";
}

export const NEXT_ACTION = {
  SHIP: "AUTORIZAR_ENVIO",
  PRODUCE: "AUTORIZAR_PRODUCCION",
  WAIT: "ESPERAR_PRODUCCION",
};

/**
 * Acción principal que Contabilidad puede tomar sobre una solicitud PENDIENTE:
 *  - AUTORIZAR_ENVIO: hay stock, se autoriza el envío (ENVI).
 *  - AUTORIZAR_PRODUCCION: falta stock, se autoriza la producción del faltante (OPI).
 *  - ESPERAR_PRODUCCION: la OPI ya está autorizada; falta que entre a Bodega PT.
 * El backend manda `nextAction`; si no viene (no se pudo calcular el stock) se deduce de la OPI vinculada.
 */
export function resolveNextAction(request) {
  if (!request || request.status !== "PENDIENTE") return null;
  if (request.nextAction) return request.nextAction;
  if (needsOpiProductionAuthorization(request)) return NEXT_ACTION.PRODUCE;
  if (String(request.requestType || "").toUpperCase() === "OPI") return null;
  return NEXT_ACTION.SHIP;
}

export function canApproveInternalShipment(request) {
  return resolveNextAction(request) === NEXT_ACTION.SHIP;
}

export function canAuthorizeProduction(request) {
  return resolveNextAction(request) === NEXT_ACTION.PRODUCE;
}

/** Cantidad legible (sin decimales sobrantes). */
export function formatQty(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0";
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function canGenerateOpiForApprovedEnvi(request, shipment) {
  if (!request) return false;
  if (request.canGenerateOpi === false) return false;
  if (String(request.status || "").toUpperCase() !== "APROBADA") return false;
  if (!request.productShipmentId) return false;
  if (request.productionOrderId) return false;
  if (String(request.requestType || "").toUpperCase() === "OPI") return false;
  if (shipment?.productionOrderId) return false;
  return true;
}

export function canGenerateOpiForExistingEnvi(shipment, request) {
  if (!shipment) return false;
  if (shipment.productionOrderId != null) return false;
  if (shipment.canGenerateOpi === false) return false;
  if (shipment.canGenerateOpi === true) return true;
  if (request) return canGenerateOpiForApprovedEnvi(request, shipment);
  return isStandaloneInternalShipment(shipment);
}

export function resolveInternalEnviTypeLabel(shipment) {
  if (shipment?.productionOrderId) {
    return shipment.productionOrderCode
      ? `OPI — ${shipment.productionOrderCode}`
      : "OPI (INTERNA)";
  }
  const meta = parseStandaloneInternalMeta(shipment?.notes);
  return formatInternalRequestTypeLabel(meta);
}

export function getStandaloneInternalUserNotes(notes) {
  return String(notes || "")
    .split("\n")
    .map((line) => String(line || "").trim())
    .filter((line) => {
      if (!line) return false;
      const upper = line.toUpperCase();
      return (
        !upper.startsWith("INTERNAL_ENVI:") &&
        !upper.startsWith("DESTINO:") &&
        !upper.startsWith("COLABORADOR_PHONE:") &&
        !upper.startsWith("COLABORADOR_NIT:") &&
        !upper.startsWith("APPLY_HALF_PRICE:") &&
        !upper.startsWith("REQUEST_TYPE:") &&
        !upper.startsWith("DOCUMENT_DATE:") &&
        !upper.startsWith("DISCOUNT_PERCENT:") &&
        !upper.startsWith("DISCOUNT_AMOUNT:")
      );
    })
    .join("\n")
    .trim();
}

export function buildPseudoOrderFromStandaloneShipment(shipment) {
  const meta = parseStandaloneInternalMeta(shipment?.notes);
  const dateStr =
    meta.documentDate ||
    (shipment?.sentAt && String(shipment.sentAt).slice(0, 10)) ||
    (shipment?.createdAt && String(shipment.createdAt).slice(0, 10)) ||
    new Date().toISOString().slice(0, 10);
  return {
    orderType: "INTERNA",
    customerName: meta.recipientName || shipment?.locationName || "Colaborador",
    customerAddress: "—",
    customerPhone: meta.recipientPhone || "—",
    customerTaxId: meta.recipientTaxId || "CF",
    code: shipment?.shipmentNumber || String(shipment?.id || ""),
    vendorShipmentNumber: shipment?.shipmentNumber || "",
    sellerName: "—",
    startDate: dateStr,
    deliveryDate: dateStr,
  };
}

export function buildPricingMetaFromRequest(request) {
  if (request?.requestType === "EXTERNO") {
    return {
      requestType: "EXTERNO",
      discountPercent: request.discountPercent != null ? Number(request.discountPercent) : null,
      discountAmount: request.discountAmount != null ? Number(request.discountAmount) : null,
      applyHalfPrice: false,
    };
  }
  if (!request || request.requestType !== "DEFECTOS") {
    return { requestType: "PLANILLA", discountPercent: 50, applyHalfPrice: true };
  }
  if (request.discountAmount != null && Number(request.discountAmount) >= 0) {
    return {
      requestType: "DEFECTOS",
      discountAmount: Number(request.discountAmount),
      applyHalfPrice: false,
    };
  }
  const percent = Number(request.discountPercent);
  return {
    requestType: "DEFECTOS",
    discountPercent: Number.isFinite(percent) ? percent : 50,
    applyHalfPrice: Number.isFinite(percent) && percent === 50,
  };
}
