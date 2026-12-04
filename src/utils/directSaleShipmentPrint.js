import { getTodayYmdGuatemala } from "utils/dateTimeHelper";
import {
  buildShipmentDocumentInnerHtml,
  getShipmentDocumentStyles,
} from "utils/shipmentPrintDocumentHtml";

const LF_SELLER_LABEL = "Luis Felipe";

const toNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Arma el documento de un envío directo LF con el mismo formato que el envío de una OPV/OPC de Luis Felipe en
 * Preparar envíos («VENTA CLIENTES FOSSILES»): cliente, NIT, dirección, líneas con precio, envío y total.
 */
export const buildDirectSalePrintSale = (detail) => {
  const items = (detail?.lines || [])
    .map((line) => {
      const quantity = toNumber(line.quantity);
      const unitPrice = toNumber(line.unitPrice);
      return {
        productCode: line.productCode || "-",
        productName: line.productName || "-",
        colorName: line.colorName || "",
        brandName: "",
        size: line.size || "",
        quantity,
        unitPrice,
        subtotal: line.subtotal != null ? toNumber(line.subtotal) : quantity * unitPrice,
      };
    })
    .filter((item) => item.quantity > 0);
  const netAmount = items.reduce((sum, item) => sum + item.subtotal, 0);
  const shippingCost = toNumber(detail?.shippingCost);
  const phone = (detail?.customerPhone && String(detail.customerPhone).trim()) || "—";
  return {
    customerName: (detail?.customerName && String(detail.customerName).trim()) || "—",
    address: (detail?.customerAddress && String(detail.customerAddress).trim()) || "—",
    phone,
    phone2: phone,
    saleNumber: detail?.shipmentNumber || String(detail?.id || ""),
    shipmentNumber: detail?.shipmentNumber || String(detail?.id || ""),
    saleDate: getTodayYmdGuatemala(),
    shippingCarrier: null,
    guideNumber: "",
    invoiceTaxId: (detail?.customerNit && String(detail.customerNit).trim()) || "CF",
    salesperson: LF_SELLER_LABEL,
    paymentMethod: "",
    items,
    netAmount,
    totalAmount: netAmount + shippingCost,
    shippingCost,
  };
};

/** HTML completo (una hoja por copia) listo para escribir en una ventana de impresión. */
export const buildDirectSalePrintHtml = (detail, { copies = 1, observations = "", printedByName = "" } = {}) => {
  const sale = buildDirectSalePrintSale(detail);
  const total = Math.max(1, parseInt(copies, 10) || 1);
  const pages = [];
  for (let copyIdx = 0; copyIdx < total; copyIdx += 1) {
    pages.push(
      buildShipmentDocumentInnerHtml(sale, {
        docType: "ENVIO",
        docNo: sale.shipmentNumber,
        netAmount: sale.netAmount,
        totalAmount: sale.totalAmount,
        shippingCost: sale.shippingCost,
        copyLabel: total > 1 ? `Copia ${copyIdx + 1} de ${total}` : "",
        businessTitle: "VENTA CLIENTES FOSSILES",
        showBrandColumn: false,
        createdByName: LF_SELLER_LABEL,
        generatedByName: detail?.createdByName || printedByName || "—",
        qrDataUrl: "",
        shipmentObservations: observations,
      })
    );
  }
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8" />
    <title>ENVIO ${sale.shipmentNumber} Luis Felipe</title>
    <style>${getShipmentDocumentStyles()}</style>
  </head>
  <body>${pages.join("")}</body>
</html>`;
};

/** Escribe el documento en una ventana ya abierta (abrirla en el clic evita el bloqueo de ventanas emergentes). */
export const writeDirectSalePrintWindow = (printWindow, html) => {
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => {
    printWindow.print();
  }, 300);
};
