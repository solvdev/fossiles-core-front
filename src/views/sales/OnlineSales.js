import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Button, Card, CardHeader, CardBody, CardTitle,
  Row, Col, Table, Badge, Input, Label, FormGroup, Modal, ModalHeader,
  ModalBody, ModalFooter, Alert, Spinner,
  TabContent, TabPane, Progress
} from "reactstrap";
import { getProducts } from "../../services/productService";
import { getColors } from "../../services/colorService";
import {
  createOnlineSale, updateOnlineSale, deleteOnlineSale,
  getOnlineSalesByDate, getOnlineSalesByDateRange, getOnlineSalesByShipment, getDailySummary,
  getEligibleForProduction, createProductionOrderFromSales, processFulfillment,
  previewFulfillment, getSaleItemsPreview, resolveMixedSale,
  importOnlineSales, returnOnlineSale, voidOnlineSale, previewVoidOnlineSale, cancelOnlineSaleDispatch,
  registerOnlineSaleShipment,
  getReturnInventory, getReturnEvents, getReturnForPrint,
  createOnlineSaleExchange, searchOnlineSaleShipments, getPendingReturnReceptions, undoReturnReception,
  PAYMENT_METHODS, SALESPERSONS, SOCIAL_NETWORKS, SHIPPING_CARRIERS, SALE_STATUSES, getOnlinePromotions, estimateOnlinePromotion
} from "../../services/onlineSaleService";
import { getWarehouseView } from "../../services/productionOrderService";
import * as XLSX from "xlsx";
import { formatNowGt } from "utils/dateTimeHelper";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import {
  buildShipmentDocumentHtml, buildShipmentDocumentInnerHtml, getShipmentDocumentStyles, getSimplePaymentLabel,
} from "utils/shipmentPrintDocumentHtml";
import QRCode from "qrcode";
import { getPublicFrontBaseUrl, buildPtDispatchOnlineUrl } from "utils/ptDispatchQr";
import {
  issueTaxInvoiceFromOnlineSale,
  downloadTaxInvoiceCertifiedXml,
  openFelInvoiceReport,
} from "../../services/taxInvoiceService";
import { lookupTaxpayerByNit } from "../../services/kioskPosService";
import EditTaxInvoiceFelModal from "../../components/accounting/EditTaxInvoiceFelModal";
import { useAuth } from "../../contexts/AuthContext";
import { canEditTaxInvoiceFel } from "../../utils/taxInvoiceEditHelper";
import OnlineSalesLedger from "../../components/onlineLedger/OnlineSalesLedger";
import DayNav from "../../components/onlineLedger/DayNav";
import SalesSheet, { SheetAction } from "../../components/onlineSales/SalesSheet";
import DriverGuideModal from "../../components/onlineSales/DriverGuideModal";
import BotOrdersPanel from "../../components/onlineSales/BotOrdersPanel";
import StoreOrdersPanel from "../../components/onlineSales/StoreOrdersPanel";
import PendingExchangeReceptions, { ReceptionReasonModal } from "../../components/onlineSales/PendingExchangeReceptions";
import { carrierOf, fold, statusOf } from "../../components/onlineLedger/onlineLedgerHelper";
import "../../components/onlineLedger/OnlineLedger.css";
import OrderHistoryModal from "components/orderHistory/OrderHistoryModal";

// ─── Helpers ─────────────────────────────────────────────────────

const today = () => new Date().toISOString().split("T")[0];
const dateDaysAgo = (days) => {
  const d = new Date();
  d.setDate(d.getDate() - Math.max(0, Number(days) || 0));
  return d.toISOString().split("T")[0];
};

const formatQ = (v) => {
  if (v == null) return "Q 0.00";
  return `Q ${parseFloat(v).toFixed(2)}`;
};

const getShippingCost = (paymentMethod) => {
  const found = PAYMENT_METHODS.find(p => p.value === paymentMethod);
  return found ? found.shipping : 15;
};

// CAMBIO: por defecto se reenvía el mismo artículo; "OTHER" permite elegir un producto distinto.
const EMPTY_EXCHANGE_REPLACEMENT = {
  replaceMode: "SAME", // SAME | OTHER | NOLINE (ya va en el envío destino)
  replProductId: null,
  replColorId: null,
  replSize: "",
};

/** Venta en línea cobra en quetzales enteros: el precio del producto se redondea hacia arriba (Q 909.70 → Q 910). */
const wholeUp = (v) => Math.ceil(Math.round(Number(v) * 100) / 100);
const emptyItem = () => ({ productId: null, colorId: null, size: "", quantity: 1, unitPrice: "" });

const getStatusBadge = (status) => {
  const st = statusOf(status);
  return <span className={`ol-st ${st.tone}`}>{st.label}</span>;
};

/** Tarjeta de resumen (misma fila de indicadores que el libro contable). */
const Kpi = ({ title, value, sub, tone, onClick, hint }) => {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} className={`k${tone ? ` ${tone}` : ""}`} onClick={onClick} title={hint}>
      <div className="t">{title}</div>
      <div className="v">{value}</div>
      {sub ? <div className="s">{sub}</div> : null}
    </Tag>
  );
};

/** Barra de avance de producción de una venta. */
const ProgressCell = ({ progress }) => {
  if (!progress || !progress.total) return <span className="text-muted">—</span>;
  return (
    <div className="os-progress" title={`${progress.produced} hechas · ${progress.pending} faltan`}>
      <div className="bar"><i style={{ width: `${progress.pct}%` }} className={progress.pct >= 100 ? "done" : ""} /></div>
      <span>{progress.produced}/{progress.total}</span>
    </div>
  );
};

/** Ventas que ya no se despachan: en «Envíos» solo salen al buscar o al elegir ese estado en el filtro. */
const NON_DISPATCH_STATUSES = ["ANULADA", "CANCELADO", "DEVOLUCION"];

// Estados no válidos como destino de un CAMBIO (el envío ya no existe operativamente)
const EXCHANGE_TARGET_BLOCKED_STATUSES = ["ANULADA", "CANCELADO", "DEVOLUCION"];

// Colores propios con buen contraste (los badges del tema salen casi blancos sobre fondo claro)
const EXCHANGE_STATUS_STYLES = {
  PENDIENTE: { bg: "#FFF1CC", fg: "#6B4A00" },
  EN_PRODUCCION: { bg: "#D8EEF6", fg: "#0A4C60" },
  PRODUCIDO: { bg: "#DCEBEC", fg: "#27494A" },
  ENVIADO: { bg: "#E3E6EA", fg: "#2B3138" },
  ENTREGADO: { bg: "#D6F0E0", fg: "#14612F" },
  CANCELADO: { bg: "#FBDDD3", fg: "#8E2A0C" },
  ANULADA: { bg: "#FBDDD3", fg: "#8E2A0C" },
  DEVOLUCION: { bg: "#DADADA", fg: "#1F1F1F" },
};

const getExchangeStatusChip = (status) => {
  const found = SALE_STATUSES.find((s) => s.value === status);
  const style = EXCHANGE_STATUS_STYLES[status] || { bg: "#E3E6EA", fg: "#2B3138" };
  return (
    <span
      style={{
        display: "inline-block",
        padding: "2px 8px",
        borderRadius: 10,
        fontSize: 11,
        fontWeight: 700,
        whiteSpace: "nowrap",
        background: style.bg,
        color: style.fg,
      }}
    >
      {found ? found.label : (status || "—")}
    </span>
  );
};

const canGenerateFelInvoice = (sale) => {
  if (!sale || sale.invoiceStatus === "CERTIFIED") return false;
  return !["ANULADA", "CANCELADO", "DEVOLUCION"].includes(sale.status);
};

const isFelInvoiceRetry = (sale) =>
  sale?.invoiceStatus === "FAILED" || sale?.invoiceStatus === "SKIPPED";

const canDownloadFelInvoice = (sale) =>
  sale?.invoiceStatus === "CERTIFIED" && Boolean(sale?.invoiceFelUuid);

const formatBillingDateGt = () => new Date().toLocaleDateString("es-GT", {
  timeZone: "America/Guatemala",
  year: "numeric",
  month: "long",
  day: "numeric",
});

const computeSaleAmountsFromItems = (sale) => {
  if (!sale) return { net: 0, total: 0, lineCount: 0 };
  const preview = buildFelInvoicePreview(sale);
  if (!preview) return { net: 0, total: 0, lineCount: 0 };
  const productLines = (preview.lines || []).filter((l) => l.description !== "Costo de envío");
  const net = productLines.reduce((sum, line) => sum + line.lineTotal, 0);
  const shipping = parseFloat(sale.shippingCost || 0) || 0;
  const total = preview.total || net + shipping;
  return { net, total, lineCount: productLines.length };
};

const buildFelInvoicePreview = (sale, invoiceCustomerName = null) => {
  if (!sale) return null;
  const lines = [];
  const items = Array.isArray(sale.items) && sale.items.length > 0 ? sale.items : [];

  if (items.length > 0) {
    items.forEach((item) => {
      const qty = Number(item.quantity || 1);
      const unitPrice = parseFloat(item.unitPrice || 0);
      const lineTotal = item.subtotal != null
        ? parseFloat(item.subtotal)
        : unitPrice * qty;
      if (!Number.isFinite(lineTotal) || lineTotal <= 0) return;
      const description = [item.productCode, item.productName, item.colorName, item.size]
        .filter(Boolean)
        .join(" ")
        .trim();
      lines.push({
        description: description || "Producto",
        quantity: qty,
        unitPrice,
        lineTotal,
      });
    });
  } else if (sale.productId) {
    const qty = Number(sale.quantity || 1);
    const unitPrice = parseFloat(sale.unitPrice || 0);
    const lineTotal = unitPrice * qty;
    const description = [sale.productCode, sale.productName].filter(Boolean).join(" ").trim();
    lines.push({
      description: description || "Producto",
      quantity: qty,
      unitPrice,
      lineTotal,
    });
  }

  const shipping = parseFloat(sale.shippingCost || 0);
  if (Number.isFinite(shipping) && shipping > 0) {
    lines.push({
      description: "Costo de envío",
      quantity: 1,
      unitPrice: shipping,
      lineTotal: shipping,
    });
  }

  const rawTaxId = String(sale.invoiceTaxId || "CF").trim().toUpperCase();
  const customerTaxId = rawTaxId === "C/F" || !rawTaxId ? "CF" : rawTaxId;
  // Nombre fiscal: consulta SAT / CF. Nunca el nombre operativo de la venta (WhatsApp, etc.).
  const customerName = invoiceCustomerName
    || (customerTaxId === "CF" ? "CONSUMIDOR FINAL" : "—");

  const totalFromLines = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const total = lines.length > 0 ? totalFromLines : (parseFloat(sale.totalAmount || 0) || 0);

  return {
    saleNumber: sale.saleNumber || sale.id,
    billingDate: formatBillingDateGt(),
    // Ventas en línea = est. FEL 1 (CUEROGLAM central) → FCAM + Abonos
    documentType: "FCAM",
    establishmentCode: "1",
    customerTaxId,
    customerName,
    saleCustomerName: sale.customerName || "—",
    address: sale.address || "—",
    phone: sale.phone || "—",
    email: sale.email || "—",
    lines,
    total,
  };
};

// En las tablas la red social va solo como emoji (el nombre queda en el tooltip); con `withLabel` se muestra el nombre.
const getSocialIcon = (sn, withLabel = false) => {
  const found = SOCIAL_NETWORKS.find(s => s.value === sn);
  if (!found) return sn;
  if (withLabel) return <span style={{ color: found.color, fontWeight: 600 }}>{found.icon} {found.label}</span>;
  return <span className="ol-social" title={found.label} role="img" aria-label={found.label}>{found.icon}{found.tag && <sup className="ol-social-tag">{found.tag}</sup>}</span>;
};

// Transporte con color: motorista amarillo, Forza naranja, Guatex celeste.
const CarrierChip = ({ carrier }) => {
  if (!carrier) return <span>—</span>;
  const c = carrierOf(carrier);
  return <span className={`ol-chip ${c.key}`}>{c.label}</span>;
};

// ─── CSV Import Parser ───────────────────────────────────────────

const CSV_PAYMENT_MAP = {
  "contra entrega": "CONTRA_ENTREGA",
  "deposito": "DEPOSITO_LISTO",
  "depósito": "DEPOSITO_LISTO",
  "deposito listo": "DEPOSITO_LISTO",
  "deposito pendiente": "DEPOSITO_PENDIENTE",
  "transferencia": "VISALINK_PAGADO",
  "transferencia lista": "VISALINK_PAGADO",
  "transferencia pend": "VISALINK_PENDIENTE",
  "transferencia pendiente": "VISALINK_PENDIENTE",
  "visalink": "VISALINK_PAGADO",
  "visalink pagado": "VISALINK_PAGADO",
  "visalink pendiente": "VISALINK_PENDIENTE",
  "tarjeta": "TARJETA_PAGADO",
  "tarjeta pagado": "TARJETA_PAGADO",
  "tarjeta web": "TARJETA_PAGADO",
  "tarjeta web pagado": "TARJETA_PAGADO",
  "td/tc": "TARJETA_PAGADO",
  "contra entrega deposito": "CONTRA_ENTREGA_DEPOSITO",
};

const CSV_CARRIER_MAP = {
  "guatex": "GUATEX",
  "forza": "FORZA_DELIVERY",
  "motorista": "MOTORISTA",
};

const CSV_SOCIAL_MAP = {
  "whatsapp": "WHATSAPP",
  "whatsapp 1": "WHATSAPP",
  "whatsapp1": "WHATSAPP",
  "whatsapp 2": "WHATSAPP_2",
  "whatsapp2": "WHATSAPP_2",
  "whatsapp_2": "WHATSAPP_2",
  "facebook": "FACEBOOK",
  "instagram": "INSTAGRAM",
  "pagina web": "WEB",
  "web": "WEB",
};

const CSV_SELLER_MAP = {
  "anthony": "Anthony Ixcajo",
  "eduardo": "Eduardo Ramirez",
  "mariana": "Mariana",
  "luisa": "Luisa Marquez",
  "marquez": "Luisa Marquez",
};

const DAY_NAMES = ["DOMINGO", "LUNES", "MARTES", "MIERCOLES", "MIÉRCOLES", "JUEVES", "VIERNES", "SABADO", "SÁBADO"];

function parseCSVText(text) {
  const rows = [];
  let i = 0;
  while (i < text.length) {
    const row = [];
    while (i < text.length) {
      if (text[i] === '"') {
        i++;
        let field = "";
        while (i < text.length) {
          if (text[i] === '"') {
            if (i + 1 < text.length && text[i + 1] === '"') { field += '"'; i += 2; }
            else { i++; break; }
          } else { field += text[i]; i++; }
        }
        row.push(field);
        if (i < text.length && text[i] === ',') i++;
      } else {
        let field = "";
        while (i < text.length && text[i] !== ',' && text[i] !== '\n' && text[i] !== '\r') {
          field += text[i]; i++;
        }
        row.push(field);
        if (i < text.length && text[i] === ',') i++;
      }
      if (i >= text.length || text[i] === '\n' || text[i] === '\r') {
        while (i < text.length && (text[i] === '\n' || text[i] === '\r')) i++;
        break;
      }
    }
    rows.push(row);
  }
  return rows;
}

function parseAmount(val) {
  if (!val) return null;
  const cleaned = val.replace(/[Qq\s$]/g, "").replace(/,/g, "");
  const num = parseFloat(cleaned);
  return isNaN(num) || num <= 0 ? null : num;
}

function parseCSVDate(val) {
  if (!val) return null;
  const t = val.trim();
  const parts = t.split("/");
  if (parts.length === 3) {
    const month = parts[0].padStart(2, "0");
    const day = parts[1].padStart(2, "0");
    const year = parts[2].length === 2 ? "20" + parts[2] : parts[2];
    return `${year}-${month}-${day}`;
  }
  return null;
}

function isDaySeparator(row) {
  const first = (row[0] || "").trim().toUpperCase();
  return DAY_NAMES.some(d => first.startsWith(d));
}

function extractSalesperson(row) {
  const parts = (row[0] || "").trim().split(/\s+/);
  if (parts.length >= 3) {
    const name = parts[parts.length - 1].toLowerCase();
    return CSV_SELLER_MAP[name] || parts[parts.length - 1];
  }
  return null;
}

function mapPayment(val) {
  if (!val) return null;
  const key = val.trim().toLowerCase();
  return CSV_PAYMENT_MAP[key] || null;
}

function mapCarrier(val) {
  if (!val) return null;
  const key = val.trim().toLowerCase();
  return CSV_CARRIER_MAP[key] || null;
}

function mapSocial(val) {
  if (!val) return null;
  const key = val.trim().toLowerCase();
  return CSV_SOCIAL_MAP[key] || null;
}

function parseCSVSales(text) {
  const rawRows = parseCSVText(text);
  const sales = [];
  let currentSeller = null;

  for (const row of rawRows) {
    // Detectar separador de día/vendedor
    if (isDaySeparator(row)) {
      currentSeller = extractSalesperson(row);
      continue;
    }

    // Saltar filas sin número o cabecera
    const num = (row[0] || "").trim();
    if (!num || isNaN(parseInt(num))) continue;

    // Verificar que tenga datos reales (al menos nombre)
    const name = (row[1] || "").trim();
    if (!name) continue;

    const totalAmount = parseAmount(row[10]);
    const shippingCost = parseAmount(row[11]);
    let netAmount = parseAmount(row[27]);

    // Fallback: si "sin envio" está vacío o tiene #REF!, calcular desde total - envío
    if (!netAmount && totalAmount) {
      netAmount = totalAmount - (shippingCost || 0);
      if (netAmount <= 0) netAmount = null;
    }

    // Si no hay monto, saltar
    if (!totalAmount && !netAmount) continue;

    const paymentMethod = mapPayment(row[5]);
    const carrier = mapCarrier(row[12]);
    const socialNetwork = mapSocial(row[14]);
    const saleDate = parseCSVDate(row[13]);

    // Parsear productos (pueden ser múltiples separados por "/")
    const productStr = (row[7] || "").trim();
    const colorStr = (row[8] || "").trim();
    const sizeStr = (row[9] || "").trim();

    const productNames = productStr.split("/").map(s => s.trim()).filter(Boolean);
    const colorNames = colorStr.split("/").map(s => s.trim());

    const items = productNames.map((pName, idx) => ({
      productName: pName,
      colorName: colorNames[idx] || colorNames[0] || "",
      size: productNames.length === 1 ? sizeStr : "",
      quantity: 1,
      unitPrice: productNames.length === 1 && netAmount ? netAmount : (netAmount ? Math.round((netAmount / productNames.length) * 100) / 100 : 0),
    }));

    const sale = {
      saleNumber: num,
      customerName: name,
      address: (row[2] || "").trim(),
      phone: (row[3] || "").trim(),
      packaging: (row[4] || "").trim().toLowerCase() === "si",
      paymentMethod: paymentMethod,
      invoiceTaxId: (row[6] || "").trim() || "cf",
      shippingCarrier: carrier,
      saleDate: saleDate,
      socialNetwork: socialNetwork,
      email: (row[15] || "").trim(),
      guideNumber: (row[16] || "").trim(),
      paymentAuthorization: (row[20] || "").trim().replace(/^--$/, ""),
      status: "PENDIENTE",
      observations: (row[22] || "").trim(),
      salesperson: currentSeller,
      totalAmount: totalAmount,
      shippingCost: shippingCost,
      netAmount: netAmount,
      items: items,
    };

    sales.push(sale);
  }

  return sales;
}

// ─── Componente Filtro de Producto con typeahead ──────────────────

function ProductSelector({ products, value, onChange }) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const selected = products.find(p => p.id === value);
  const filtered = products.filter(p =>
    (p.name || "").toLowerCase().includes(search.toLowerCase()) ||
    (p.code || "").toLowerCase().includes(search.toLowerCase())
  ).slice(0, 30);

  useEffect(() => {
    const handleClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <Input
        type="text"
        placeholder="Buscar producto..."
        value={open ? search : (selected ? `${selected.code} - ${selected.name}` : "")}
        onChange={e => { setSearch(e.target.value); if (!open) setOpen(true); }}
        onFocus={() => { setOpen(true); setSearch(""); }}
        bsSize="sm"
      />
      {open && (
        <div style={{
          position: "absolute", zIndex: 1000, background: "#fff", border: "1px solid #ddd",
          borderRadius: 4, maxHeight: 200, overflowY: "auto", width: "100%", boxShadow: "0 4px 12px rgba(0,0,0,0.15)"
        }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 8, color: "#999", fontSize: 12 }}>Sin resultados</div>
          ) : filtered.map(p => (
            <div key={p.id} style={{
              padding: "6px 10px", cursor: "pointer", fontSize: 13,
              background: p.id === value ? "#e3f2fd" : "transparent"
            }}
              onMouseDown={() => { onChange(p); setOpen(false); setSearch(""); }}>
              <strong>{p.code}</strong> — {p.name}
              {p.salePrice != null && <span style={{ float: "right", color: "#666" }}>Q{parseFloat(p.salePrice).toFixed(2)}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Componente Filtro de Color con typeahead ─────────────────────

function ColorSelector({ colors, value, onChange }) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const selected = colors.find(c => c.id === value);
  const filtered = colors.filter(c =>
    (c.name || "").toLowerCase().includes(search.toLowerCase())
  ).slice(0, 30);

  useEffect(() => {
    const handleClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <Input
        type="text"
        placeholder="Buscar color..."
        value={open ? search : (selected ? selected.name : "")}
        onChange={e => { setSearch(e.target.value); if (!open) setOpen(true); }}
        onFocus={() => { setOpen(true); setSearch(""); }}
        bsSize="sm"
      />
      {open && (
        <div style={{
          position: "absolute", zIndex: 1000, background: "#fff", border: "1px solid #ddd",
          borderRadius: 4, maxHeight: 200, overflowY: "auto", width: "100%", boxShadow: "0 4px 12px rgba(0,0,0,0.15)"
        }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 8, color: "#999", fontSize: 12 }}>Sin resultados</div>
          ) : filtered.map(c => (
            <div key={c.id} style={{
              padding: "6px 10px", cursor: "pointer", fontSize: 13,
              background: c.id === value ? "#e3f2fd" : "transparent"
            }}
              onMouseDown={() => { onChange(c); setOpen(false); setSearch(""); }}>
              {c.name}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Situación de cada producto al anular (ver GET /online-sales/{id}/void-preview). */
const VOID_SITUATIONS = {
  SALIO_DE_BODEGA: { label: "Salió de bodega", color: "info" },
  EN_BODEGA_PT: { label: "Producido, en Bodega PT", color: "success" },
  PRODUCIDO_SIN_RECIBIR: { label: "Producido, sin recibir en bodega", color: "primary" },
  EN_DEVOLUCIONES: { label: "Ya en Devoluciones", color: "secondary" },
  NO_PRODUCIDO: { label: "No se ha producido", color: "warning" },
  SIN_MOVIMIENTO: { label: "Sin producir ni salir de bodega", color: "light" },
};

// ─── Componente Principal ────────────────────────────────────────

function OnlineSales() {
  const [historyTarget, setHistoryTarget] = useState(null);
  const { hasRole, hasAnyRole, hasPermission } = useAuth();
  const canEditFel = canEditTaxInvoiceFel({ hasRole, hasAnyRole, hasPermission });

  // Tabs
  const [activeTab, setActiveTab] = useState("ventas");

  // Data
  const [sales, setSales] = useState([]);
  const [warehouseOrders, setWarehouseOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [colors, setColors] = useState([]);
  const [summary, setSummary] = useState(null);
  const [summarySales, setSummarySales] = useState([]);
  const [summaryDateFrom, setSummaryDateFrom] = useState(() => today());
  const [summaryDateTo, setSummaryDateTo] = useState(() => today());
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Filtros
  const [filterDate, setFilterDate] = useState(today());
  const [filterDateTo, setFilterDateTo] = useState(today());
  const [filterQuery, setFilterQuery] = useState("");
  const [filterCarrier, setFilterCarrier] = useState("");
  const [filterShipmentPending, setFilterShipmentPending] = useState(false);
  const [filterSalesperson, setFilterSalesperson] = useState("");
  const [filterSocial, setFilterSocial] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  // Modal formulario
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(getEmptyForm());

  // Inline editing

  // Producción
  const [eligibleSales, setEligibleSales] = useState([]);
  const [selectedForPO, setSelectedForPO] = useState(new Set());
  const [fulfillmentPreview, setFulfillmentPreview] = useState({
    bodegaPtFound: true, map: {}, sourceMap: {}, leatherOkMap: {}, leatherSummaryMap: {}
  });

  // Resolver venta mixta: una venta + rutas por linea + OP solo lineas PRODUCE
  const [resolveSale, setResolveSale] = useState(null);
  const [resolveItems, setResolveItems] = useState([]);
  const [resolveActions, setResolveActions] = useState({});
  const [resolveWarehouses, setResolveWarehouses] = useState({});
  const [resolveLoading, setResolveLoading] = useState(false);
  const [resolveError, setResolveError] = useState("");
  const [resolveSubmitting, setResolveSubmitting] = useState(false);
  const [loadingPO, setLoadingPO] = useState(false);
  // «¿De dónde sale?» antes de dejar ventas listas para despacho
  const [sourceRows, setSourceRows] = useState(null);
  const [sourceChoices, setSourceChoices] = useState({});
  const [sourceError, setSourceError] = useState("");
  const [fulfillmentResult, setFulfillmentResult] = useState(null);
  const [showFulfillmentModal, setShowFulfillmentModal] = useState(false);
  const [productionDateFrom, setProductionDateFrom] = useState("");
  const [productionDateTo, setProductionDateTo] = useState("");
  const [productionBulkDate, setProductionBulkDate] = useState(today());

  // Resumen mensual
  const [monthFilter, setMonthFilter] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [monthlySales, setMonthlySales] = useState([]);
  const [loadingMonthly, setLoadingMonthly] = useState(false);

  // CSV Import
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPreview, setImportPreview] = useState(null);
  const [importingCSV, setImportingCSV] = useState(false);
  const csvInputRef = useRef(null);

  // Devolución / Anulación
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showVoidModal, setShowVoidModal] = useState(false);
  const [showCancelDispatchModal, setShowCancelDispatchModal] = useState(false);
  const [actionSaleId, setActionSaleId] = useState(null);
  const [returnReason, setReturnReason] = useState("");
  const [returnCondition, setReturnCondition] = useState("BUENO");
  const [voidReason, setVoidReason] = useState("");
  const [voidPreview, setVoidPreview] = useState(null);
  const [voidPreviewLoading, setVoidPreviewLoading] = useState(false);
  const [voidPreviewError, setVoidPreviewError] = useState("");
  const [voidDestination, setVoidDestination] = useState("");
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [cancelDispatchReason, setCancelDispatchReason] = useState("");
  const [felInvoiceLoadingId, setFelInvoiceLoadingId] = useState(null);
  const [felXmlDownloading, setFelXmlDownloading] = useState(false);
  const [felInvoiceModal, setFelInvoiceModal] = useState(null);
  const [felEditTarget, setFelEditTarget] = useState(null);
  // { phase: 'preview', sale } | { phase: 'result', sale, invoice }
  const [showShipmentModal, setShowShipmentModal] = useState(false);
  const [driverGuideSales, setDriverGuideSales] = useState(null);
  const [shipmentSale, setShipmentSale] = useState(null);
  const [shipmentForm, setShipmentForm] = useState({
    shippingCarrier: "FORZA_DELIVERY",
    guideNumber: "",
    observations: ""
  });

  // CAMBIO (nuevo envío Q0)
  const [showExchangeModal, setShowExchangeModal] = useState(false);
  const [exchangeOriginalSale, setExchangeOriginalSale] = useState(null);
  const [exchangeItems, setExchangeItems] = useState([]);
  const [exchangeForm, setExchangeForm] = useState({
    shippingCarrier: "FORZA_DELIVERY",
    guideNumber: "",
    observations: "",
  });
  const [creatingExchange, setCreatingExchange] = useState(false);
  const [exchangeCreatedSale, setExchangeCreatedSale] = useState(null);
  // Destino del cambio: envío nuevo o agregar a un envío existente
  const [exchangeTargetMode, setExchangeTargetMode] = useState("NEW"); // NEW | EXISTING
  const [exchangeShipmentQuery, setExchangeShipmentQuery] = useState("");
  const [exchangeShipmentResults, setExchangeShipmentResults] = useState([]);
  const [exchangeShipmentLoading, setExchangeShipmentLoading] = useState(false);
  const [exchangeTargetSale, setExchangeTargetSale] = useState(null);
  const [exchangeAddedToExisting, setExchangeAddedToExisting] = useState(false);
  // true cuando todas las líneas eran «ya va en el envío destino»: solo se registró la devolución
  const [exchangeRegisteredOnly, setExchangeRegisteredOnly] = useState(false);

  // ¿Lo que devuelve el cliente ya está en bodega? "NO" = por recibir | "BUENO" | "DAÑADO"
  const [exchangeProductIn, setExchangeProductIn] = useState("NO");
  // Cambios cuyo producto todavía no llega
  const [pendingReceptions, setPendingReceptions] = useState([]);
  const [pendingReceptionsError, setPendingReceptionsError] = useState("");
  const [undoReceptionEvent, setUndoReceptionEvent] = useState(null);

  // Inventario de devoluciones (historial)
  const [returnsStartDate, setReturnsStartDate] = useState(() => dateDaysAgo(30));
  const [returnsEndDate, setReturnsEndDate] = useState(() => today());
  const [returnsCondition, setReturnsCondition] = useState("");
  const [returnsRows, setReturnsRows] = useState([]);
  const [returnEvents, setReturnEvents] = useState([]);
  const [loadingReturns, setLoadingReturns] = useState(false);
  const [returnsError, setReturnsError] = useState("");
  const [returnsDocType, setReturnsDocType] = useState("");
  const [lookupShipment, setLookupShipment] = useState("");
  const [lookupFrom, setLookupFrom] = useState(() => dateDaysAgo(7));
  const [lookupTo, setLookupTo] = useState(() => today());
  const [lookupSales, setLookupSales] = useState([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [lookupSearched, setLookupSearched] = useState(false);

  // ─── Load inicial ───────────────────────────────────────────────

  useEffect(() => {
    loadProducts();
    loadColors();
  }, []);

  useEffect(() => {
    loadSales();
  }, [filterDate, filterDateTo]); // eslint-disable-line

  const loadProducts = async () => {
    try {
      const data = await getProducts();
      setProducts(data || []);
    } catch (e) { console.error(e); }
  };

  const loadColors = async () => {
    try {
      const data = await getColors();
      setColors(data || []);
    } catch (e) { console.error(e); }
  };

  const loadSales = useCallback(async () => {
    setLoading(true);
    const from = filterDate;
    const to = filterDateTo && filterDateTo > filterDate ? filterDateTo : filterDate;
    // El avance de producción (vista de bodega) es lo más pesado: se carga aparte y no detiene la tabla.
    getWarehouseView().then((wOrders) => setWarehouseOrders(wOrders || [])).catch(() => {});
    try {
      const data = from === to ? await getOnlineSalesByDate(from) : await getOnlineSalesByDateRange(from, to);
      setSales(data || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [filterDate, filterDateTo]);

  const setSalesRange = (from, to) => { setFilterDate(from); setFilterDateTo(to); };

  const summaryRangeLabel = useMemo(() => {
    const from = summaryDateFrom || summaryDateTo;
    const to = summaryDateTo || summaryDateFrom;
    if (!from) return "";
    if (from === to) return from;
    return `${from} al ${to}`;
  }, [summaryDateFrom, summaryDateTo]);

  const loadSummary = useCallback(async () => {
    const from = summaryDateFrom || summaryDateTo;
    const to = summaryDateTo || summaryDateFrom;
    if (!from || !to) {
      setError("Indique fecha desde y hasta para el resumen.");
      return;
    }
    if (from > to) {
      setError("La fecha inicial no puede ser posterior a la final.");
      return;
    }
    setLoadingSummary(true);
    setError("");
    try {
      const [sum, rangeSales] = await Promise.all([
        getDailySummary(from, to),
        from === to ? getOnlineSalesByDate(from) : getOnlineSalesByDateRange(from, to),
      ]);
      setSummary(sum);
      setSummarySales(rangeSales || []);
    } catch (e) {
      setError(e.message);
      setSummary(null);
      setSummarySales([]);
    } finally {
      setLoadingSummary(false);
    }
  }, [summaryDateFrom, summaryDateTo]);

  // ─── Producción ──────────────────────────────────────────────────

  const loadEligibleSales = async () => {
    try {
      const data = await getEligibleForProduction(productionDateFrom || undefined, productionDateTo || undefined);
      setEligibleSales(data || []);
      setSelectedForPO(new Set());

      // Preview de inventario (Bodega PT / Devoluciones): muestra si se puede despachar directo y de dónde.
      try {
        const ids = (data || []).map((s) => s.id).filter(Boolean);
        if (ids.length === 0) {
          setFulfillmentPreview({
            bodegaPtFound: true, map: {}, sourceMap: {}, leatherOkMap: {}, leatherSummaryMap: {}
          });
        } else {
          const preview = await previewFulfillment(ids);
          const map = {};
          const sourceMap = {};
          const leatherOkMap = {};
          const leatherSummaryMap = {};
          const linesMap = {};
          (preview?.rows || []).forEach((r) => {
            const sid = String(r.saleId);
            linesMap[sid] = Array.isArray(r.lines) ? r.lines : [];
            map[sid] = Boolean(r.canFulfillFromInventory);
            sourceMap[sid] = r.inventorySource || "";
            leatherOkMap[sid] = r.leatherOkForOpl !== false;
            leatherSummaryMap[sid] = Array.isArray(r.leatherSummary) ? r.leatherSummary : [];
          });
          setFulfillmentPreview({
            bodegaPtFound: preview?.bodegaPtFound !== false, map, sourceMap, leatherOkMap, leatherSummaryMap, linesMap
          });
        }
      } catch (e) {
        setFulfillmentPreview({
          bodegaPtFound: true, map: {}, sourceMap: {}, leatherOkMap: {}, leatherSummaryMap: {}
        });
      }
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    if (activeTab === "produccion") loadEligibleSales();
    if (activeTab === "mensual") loadMonthlySales();
    if (activeTab === "devoluciones") loadReturns();
    if (activeTab === "resumen") loadSummary();
  }, [activeTab]); // eslint-disable-line

  const loadPendingReceptions = useCallback(async () => {
    try {
      const rows = await getPendingReturnReceptions();
      setPendingReceptions(Array.isArray(rows) ? rows : []);
      setPendingReceptionsError("");
    } catch (e) {
      setPendingReceptionsError(e.message || "No se pudieron cargar los productos por recibir.");
    }
  }, []);

  useEffect(() => { loadPendingReceptions(); }, [loadPendingReceptions]);

  const handleReceptionChanged = (message) => {
    showNotification(message);
    loadPendingReceptions();
    loadReturns();
  };

  const loadReturns = async () => {
    try {
      setLoadingReturns(true);
      setReturnsError("");
      const [data, events] = await Promise.all([
        getReturnInventory(returnsStartDate, returnsEndDate),
        getReturnEvents(returnsStartDate, returnsEndDate),
      ]);
      const rows = Array.isArray(data) ? data : [];
      setReturnsRows(rows);
      setReturnEvents(Array.isArray(events) ? events : []);
    } catch (e) {
      setReturnsError(e.message || "No se pudieron cargar las devoluciones.");
      setReturnsRows([]);
      setReturnEvents([]);
    } finally {
      setLoadingReturns(false);
    }
  };

  const canReturnOrExchange = (sale) => sale?.status === "ENVIADO" || sale?.status === "ENTREGADO";

  const saleProductLabel = (sale) => {
    const items = Array.isArray(sale?.items) && sale.items.length > 0
      ? sale.items
      : (sale?.productCode || sale?.productName ? [sale] : []);
    if (items.length === 0) return "—";
    const first = [items[0].productCode, items[0].productName].filter(Boolean).join(" ");
    return items.length > 1 ? `${first || "Producto"} +${items.length - 1}` : (first || "—");
  };

  const isExchangeDocument = (reason) => String(reason || "").trim().toUpperCase().startsWith("CAMBIO");

  const searchSalesForAction = async () => {
    const shipment = lookupShipment.trim();
    if (!shipment && (!lookupFrom || !lookupTo)) {
      setLookupError("Indica el número de envío o un rango de fechas.");
      return;
    }
    if (!shipment && lookupFrom > lookupTo) {
      setLookupError("La fecha inicial no puede ser posterior a la final.");
      return;
    }
    try {
      setLookupLoading(true);
      setLookupError("");
      setLookupSearched(true);
      const data = shipment
        ? await getOnlineSalesByShipment(shipment)
        : await getOnlineSalesByDateRange(lookupFrom, lookupTo);
      const rows = Array.isArray(data) ? data : [];
      setLookupSales(shipment ? rows : rows.filter(canReturnOrExchange));
    } catch (e) {
      setLookupError(e.message || "No se pudo buscar la venta.");
      setLookupSales([]);
    } finally {
      setLookupLoading(false);
    }
  };

  const filteredReturnEvents = useMemo(() => {
    const events = Array.isArray(returnEvents) ? returnEvents : [];
    if (returnsDocType === "CAMBIO") return events.filter((e) => isExchangeDocument(e.returnReason));
    if (returnsDocType === "DEVOLUCION") return events.filter((e) => !isExchangeDocument(e.returnReason));
    return events;
  }, [returnEvents, returnsDocType]);

  const filteredReturns = useMemo(() => {
    let rows = Array.isArray(returnsRows) ? returnsRows : [];
    if (returnsCondition) {
      const cond = String(returnsCondition).toUpperCase();
      rows = rows.filter((r) => String(r?.itemCondition || "").toUpperCase() === cond);
    }
    if (returnsDocType === "CAMBIO") rows = rows.filter((r) => isExchangeDocument(r.returnReason));
    if (returnsDocType === "DEVOLUCION") rows = rows.filter((r) => !isExchangeDocument(r.returnReason));
    return rows;
  }, [returnsRows, returnsCondition, returnsDocType]);

  const returnsTotals = useMemo(() => {
    const rows = filteredReturns || [];
    const units = rows.reduce((sum, r) => sum + (parseInt(r?.quantity, 10) || 0), 0);
    const amount = rows.reduce((sum, r) => sum + (parseFloat(r?.subtotal) || 0), 0);
    return { units, amount };
  }, [filteredReturns]);

  const filteredEligibleSales = useMemo(() => {
    const excludedStatuses = new Set([
      "EN_PRODUCCION",
      "PRODUCIDO",
      "ENVIADO",
      "ENTREGADO",
      "ANULADA",
      "CANCELADO",
      "DEVOLUCION",
    ]);
    return (eligibleSales || []).filter(sale => {
      if (excludedStatuses.has(String(sale.status || "").toUpperCase())) return false;
      if (productionDateFrom && sale.saleDate < productionDateFrom) return false;
      if (productionDateTo && sale.saleDate > productionDateTo) return false;
      return true;
    });
  }, [eligibleSales, productionDateFrom, productionDateTo]);

  // ─── Resumen Mensual ──────────────────────────────────────────

  const loadMonthlySales = useCallback(async () => {
    setLoadingMonthly(true);
    try {
      const [year, month] = monthFilter.split("-").map(Number);
      const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      const data = await getOnlineSalesByDateRange(startDate, endDate);
      setMonthlySales(data || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingMonthly(false);
    }
  }, [monthFilter]);

  useEffect(() => {
    if (activeTab === "mensual") loadMonthlySales();
  }, [monthFilter]); // eslint-disable-line

  const toggleSelectForPO = (id) => {
    setSelectedForPO(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const filteredIds = filteredEligibleSales.map(s => s.id);
    const allFilteredSelected = filteredIds.length > 0 && filteredIds.every(id => selectedForPO.has(id));

    if (allFilteredSelected) {
      const next = new Set(selectedForPO);
      filteredIds.forEach(id => next.delete(id));
      setSelectedForPO(next);
    } else {
      const next = new Set(selectedForPO);
      filteredIds.forEach(id => next.add(id));
      setSelectedForPO(next);
    }
  };

  const selectAllForDay = () => {
    if (!productionBulkDate) return;
    const dayIds = (eligibleSales || [])
      .filter(s => s.saleDate === productionBulkDate)
      .map(s => s.id);
    setSelectedForPO(new Set(dayIds));
  };

  const clearProductionSelection = () => {
    setSelectedForPO(new Set());
  };

  const allFilteredSelected = filteredEligibleSales.length > 0
    && filteredEligibleSales.every(s => selectedForPO.has(s.id));

  const selectedInFiltered = filteredEligibleSales.filter(s => selectedForPO.has(s.id)).length;

  const saleInventorySource = (sale) => (fulfillmentPreview?.sourceMap || {})[String(sale.id)] || "";

  const saleIsPartial = (sale) => saleInventorySource(sale) === "PARCIAL";

  const saleHasBodegaStock = (sale) =>
    !saleIsPartial(sale)
    && fulfillmentPreview?.bodegaPtFound !== false
    && (fulfillmentPreview?.map || {})[String(sale.id)] === true;

  const saleNeedsProduction = (sale) =>
    !saleIsPartial(sale)
    && (
      fulfillmentPreview?.bodegaPtFound === false
      || (fulfillmentPreview?.map || {})[String(sale.id)] !== true
    );

  const saleLeatherOkForOpl = (sale) => {
    if (!saleNeedsProduction(sale)) return true;
    const v = (fulfillmentPreview?.leatherOkMap || {})[String(sale.id)];
    return v !== false;
  };

  // Detalle de stock por línea (talla) que calcula el servidor; se empareja por id de línea y, si no hay, por posición.
  const saleLineInfo = (sale, it, idx) => {
    const lines = (fulfillmentPreview?.linesMap || {})[String(sale.id)] || [];
    if (it?.id != null) {
      const byId = lines.find((l) => l.saleItemId === it.id);
      if (byId) return byId;
    }
    return lines[idx] || null;
  };

  const renderSaleLineStock = (info) => {
    if (!info) return null;
    const dev = Number(info.stockDevoluciones || 0);
    const pt = Number(info.stockBodegaPt || 0);
    const stockTxt = `Devoluciones ${dev} · PT ${pt}`;
    if (info.issue === "SIN_TALLA") {
      return <div style={{ color: "#c62828" }}>Falta la talla: sin ella no se encuentra stock</div>;
    }
    if (info.issue === "TALLA_SIN_STOCK") {
      return <div style={{ color: "#c62828" }}>Sin stock en esta talla ({stockTxt})</div>;
    }
    if (info.issue === "STOCK_INSUFICIENTE") {
      return (
        <div style={{ color: "#c62828" }}>
          Stock {dev + pt} de {info.quantityInSale} pedidos de esta talla ({stockTxt})
        </div>
      );
    }
    return (
      <div style={{ color: info.competes ? "#e65100" : "#2e7d32" }}>
        {info.competes ? "Compite con otra venta por esta talla" : "Hay stock"} ({stockTxt})
      </div>
    );
  };

  /** Aviso cuando la bodega elegida no alcanza: el resto se descuenta de la otra. */
  const renderSourceShortage = (line, warehouse) => {
    const fromPt = warehouse === "BODEGA_PT";
    const has = Math.max(0, Number((fromPt ? line.stockBodegaPt : line.stockDevoluciones) || 0));
    const short = Number(line.quantity || 0) - has;
    if (short <= 0) return null;
    return (
      <div style={{ color: "#e65100", marginTop: 4 }}>
        {fromPt ? "Bodega PT" : "Devoluciones"} tiene {has}: {short} {short === 1 ? "saldrá" : "saldrán"} de
        {" "}{fromPt ? "Devoluciones" : "Bodega PT"}.
      </div>
    );
  };

  const saleLeatherSummaryLines = (sale) =>
    (fulfillmentPreview?.leatherSummaryMap || {})[String(sale.id)] || [];

  const openResolveMixedModal = async (sale) => {
    setResolveSale(sale);
    setResolveItems([]);
    setResolveActions({});
    setResolveWarehouses({});
    setResolveError("");
    setResolveLoading(true);
    try {
      const preview = await getSaleItemsPreview(sale.id);
      const items = Array.isArray(preview?.items) ? preview.items : [];
      setResolveItems(items);
      const initial = {};
      items.forEach((it, idx) => {
        const key = it.saleItemId != null ? String(it.saleItemId) : `idx-${idx}`;
        initial[key] = it.suggestedAction || "PRODUCE";
      });
      setResolveActions(initial);
    } catch (e) {
      setResolveError(e.message || "No se pudo cargar el detalle de la venta");
    } finally {
      setResolveLoading(false);
    }
  };

  const closeResolveMixedModal = () => {
    if (resolveSubmitting) return;
    setResolveSale(null);
    setResolveItems([]);
    setResolveActions({});
    setResolveWarehouses({});
    setResolveError("");
  };

  const setResolveAction = (key, action) => {
    setResolveActions((prev) => ({ ...prev, [key]: action }));
  };

  const resolveKey = (it, idx) => (it.saleItemId != null ? String(it.saleItemId) : `idx-${idx}`);
  const resolveActionOf = (it, idx) => resolveActions[resolveKey(it, idx)] || "PRODUCE";
  const resolvePiece = (it) => `${it.productId}|${it.colorId}|${String(it.size || "").trim().toUpperCase()}`;
  // Venta en línea sale primero de Devoluciones; si allá no hay y en PT sí, se propone PT.
  const defaultWarehouse = (it) =>
    Number(it.stockDevoluciones || 0) <= 0 && Number(it.stockBodegaPt || 0) > 0 ? "BODEGA_PT" : "DEVOLUCIONES";
  const resolveWarehouseOf = (it, idx) => resolveWarehouses[resolveKey(it, idx)] || defaultWarehouse(it);

  // Unidades que el sistema no tiene para las líneas de la misma pieza marcadas como «Bodega».
  const resolveMissing = (it) => {
    const wanted = resolveItems.reduce((sum, other, idx) =>
      resolvePiece(other) === resolvePiece(it) && resolveActionOf(other, idx) === "DISPATCH"
        ? sum + Number(other.quantity || 0)
        : sum, 0);
    return Math.max(0, wanted - Math.max(0, Number(it.stockTotal || 0)));
  };

  const submitResolveMixed = async () => {
    if (!resolveSale) return;
    const payload = resolveItems
      .filter((it) => it.saleItemId != null)
      .map((it, idx) => {
        const action = resolveActions[String(it.saleItemId)] || "PRODUCE";
        return {
          saleItemId: it.saleItemId,
          action,
          warehouse: action === "DISPATCH" ? resolveWarehouseOf(it, idx) : null,
        };
      });
    if (payload.length === 0) {
      setResolveError("La venta no tiene items detallados para resolver.");
      return;
    }
    setResolveSubmitting(true);
    setResolveError("");
    try {
      const result = await resolveMixedSale(resolveSale.id, payload);
      const msg = result?.message || "Venta resuelta";
      const opMsg = result?.productionOrderCode ? ` OP: ${result.productionOrderCode}.` : "";
      const ko = Array.isArray(result?.kioskOutflows) ? result.kioskOutflows : [];
      const koMsg = ko.length ? ` Boletas kiosko: ${ko.map((k) => k.ticketNumber).join(", ")}.` : "";
      showNotification(msg + opMsg + koMsg);
      setResolveSale(null);
      setResolveItems([]);
      setResolveActions({});
      await loadEligibleSales();
      await loadSales();
    } catch (e) {
      setResolveError(e.message || "No se pudo resolver la venta");
    } finally {
      setResolveSubmitting(false);
    }
  };

  const visibleWithStock = filteredEligibleSales.filter(saleHasBodegaStock);
  const visibleWithoutStock = filteredEligibleSales.filter(saleNeedsProduction);
  const selectedWithStock = filteredEligibleSales.filter(sale => selectedForPO.has(sale.id) && saleHasBodegaStock(sale));
  const selectedWithoutStock = filteredEligibleSales.filter(sale => selectedForPO.has(sale.id) && saleNeedsProduction(sale));

  const applyProductionDateFilter = async () => {
    await loadEligibleSales();
  };

  const clearProductionDateFilter = async () => {
    setProductionDateFrom("");
    setProductionDateTo("");
    try {
      const data = await getEligibleForProduction();
      setEligibleSales(data || []);
      setSelectedForPO(new Set());
    } catch (e) {
      setError(e.message);
    }
  };

  const selectSalesWithBodegaStock = () => {
    setSelectedForPO(new Set(visibleWithStock.map(sale => sale.id)));
  };

  const selectSalesWithoutBodegaStock = () => {
    setSelectedForPO(new Set(visibleWithoutStock.map(sale => sale.id)));
  };

  /**
   * Bodega PT: descuenta inventario y deja la venta en PRODUCIDO,
   * que para ventas online significa "lista para preparar/despachar".
   */
  const handleMarkReadyFromBodega = () => {
    if (selectedWithStock.length === 0) {
      showNotification("Selecciona ventas marcadas con stock en Bodega PT / Devoluciones.");
      return;
    }
    const rows = selectedWithStock.flatMap((sale) =>
      ((fulfillmentPreview?.linesMap || {})[String(sale.id)] || [])
        .filter((line) => line.saleItemId != null)
        .map((line) => ({ ...line, saleNumber: sale.saleNumber, customerName: sale.customerName })));
    setSourceChoices(Object.fromEntries(rows.map((r) => [String(r.saleItemId), defaultWarehouse(r)])));
    setSourceError("");
    setSourceRows(rows);
  };

  const closeSourceModal = () => {
    if (!loadingPO) setSourceRows(null);
  };

  const confirmMarkReady = async () => {
    const ids = selectedWithStock.map(sale => sale.id);
    setLoadingPO(true);
    setSourceError("");
    try {
      const result = await processFulfillment(ids, sourceChoices);
      setSourceRows(null);
      setFulfillmentResult(result);
      setShowFulfillmentModal(true);
      setSelectedForPO(new Set());
      loadEligibleSales();
      loadSales();
    } catch (e) {
      setSourceError(e.message);
    } finally {
      setLoadingPO(false);
    }
  };

  const handleCreatePO = async () => {
    const ids = selectedWithoutStock.map(sale => sale.id);
    if (ids.length === 0) {
      showNotification("Selecciona ventas sin stock en Bodega PT / Devoluciones para enviarlas a producción.");
      return;
    }
    setLoadingPO(true);
    try {
      const result = await createProductionOrderFromSales(ids);
      let msg = result.message || "Órdenes creadas";
      if (result.ordersCreated > 1 && result.productionOrderCodes) {
        msg = `${result.ordersCreated} OPs creadas: ${result.productionOrderCodes.join(", ")}`;
      }
      const ko = Array.isArray(result.kioskOutflows) ? result.kioskOutflows : [];
      if (ko.length) {
        msg += ` Salida cuero desde kiosko: ${ko.map((k) =>
          `${k.ticketNumber || ""}${k.kioskName ? ` (${k.kioskName})` : ""}`).join(", ")}.`;
      }
      if (result.tasksError) {
        msg += ` — Atención (tareas): ${result.tasksError}`;
      }
      showNotification(msg);
      setSelectedForPO(new Set());
      loadEligibleSales();
      loadSales();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingPO(false);
    }
  };

  // ─── Filtros en frontend ────────────────────────────────────────

  const filteredSales = useMemo(() => {
    let result = sales;
    if (filterSalesperson) result = result.filter(s => s.salesperson === filterSalesperson);
    if (filterSocial) result = result.filter(s => s.socialNetwork === filterSocial);
    if (filterStatus) result = result.filter(s => s.status === filterStatus);
    const words = fold(filterQuery).trim().split(/\s+/).filter(Boolean);
    if (words.length > 0) {
      result = result.filter((s) => {
        const text = fold([
          s.customerName, s.phone, s.phone2, s.address, s.shipmentNumber, s.guideNumber, s.paymentAuthorization,
          s.email, s.productName, ...(s.items || []).map((it) => `${it.productCode || ""} ${it.productName || ""}`),
        ].join(" | "));
        return words.every((w) => text.includes(w));
      });
    }
    return result;
  }, [sales, filterSalesperson, filterSocial, filterStatus, filterQuery]);

  const exportSalesRows = activeTab === "resumen" ? summarySales : sales;
  const exportSalesFiltered = useMemo(() => {
    if (activeTab === "resumen") return exportSalesRows;
    return filteredSales;
  }, [activeTab, exportSalesRows, filteredSales]);

  const exportDateLabel = activeTab === "resumen" ? summaryRangeLabel
    : (filterDateTo && filterDateTo > filterDate ? `${filterDate} al ${filterDateTo}` : filterDate);

  const saleProductionProgress = useMemo(() => {
    const map = {};
    (warehouseOrders || [])
      .filter((o) => o?.dispatchType === "CUSTOMER_SHIPMENTS")
      .forEach((order) => {
        const bySale = {};
        (order.items || []).forEach((it) => {
          const saleId = Number(it?.onlineSaleId);
          if (!saleId) return;
          if (!bySale[saleId]) bySale[saleId] = { total: 0, produced: 0 };
          const planned = Number(it?.quantity || 0);
          const received = Number(it?.warehouseReceivedQty || 0);
          bySale[saleId].total += planned;
          bySale[saleId].produced += Math.min(Math.max(received, 0), Math.max(planned, 0));
        });
        Object.entries(bySale).forEach(([saleId, progress]) => {
          const prev = map[saleId] || { total: 0, produced: 0 };
          map[saleId] = {
            total: prev.total + progress.total,
            produced: prev.produced + progress.produced,
          };
        });
      });
    Object.keys(map).forEach((saleId) => {
      const p = map[saleId];
      p.pending = Math.max(p.total - p.produced, 0);
      p.pct = p.total > 0 ? Math.round((p.produced / p.total) * 100) : 0;
    });
    return map;
  }, [warehouseOrders]);

  const getSaleLogisticsStage = (sale) => {
    if (!sale) return { label: "Sin datos", color: "secondary" };
    if (NON_DISPATCH_STATUSES.includes(sale.status)) return { label: "No se despacha", color: "secondary" };
    if (isDispatchedStatus(sale.status)) return { label: "Enviado", color: "success" };
    const sn = sale.shipmentNumber ? ` · ${sale.shipmentNumber}` : "";
    if (sale.status === "PRODUCIDO") return { label: `Listo para despachar${sn}`, color: "primary" };
    const progress = saleProductionProgress[String(sale.id)];
    if (!progress || progress.total <= 0 || progress.produced <= 0) {
      return { label: `Pendiente en producción${sn}`, color: "warning" };
    }
    if (progress.produced < progress.total) return { label: `En producción${sn}`, color: "info" };
    return { label: `En bodega PT${sn}`, color: "primary" };
  };

  const isDispatchedStatus = (status) => status === "ENVIADO" || status === "ENTREGADO";

  const shipmentSales = useMemo(() => {
    const words = fold(filterQuery).trim().split(/\s+/).filter(Boolean);
    // Quien busca un envío concreto debe encontrarlo aunque esté anulado.
    const includeClosed = words.length > 0 && !filterShipmentPending;
    let result = (sales || []).filter(s =>
      filterStatus ? s.status === filterStatus : includeClosed || !NON_DISPATCH_STATUSES.includes(s.status)
    );
    if (filterCarrier) result = result.filter(s => carrierOf(s.shippingCarrier).key === filterCarrier);
    if (filterShipmentPending) result = result.filter(s => !s.shipmentNumber && !isDispatchedStatus(s.status));
    if (words.length > 0) {
      result = result.filter((s) => {
        const text = fold([s.customerName, s.phone, s.address, s.shipmentNumber, s.guideNumber, s.saleNumber].join(" | "));
        return words.every((w) => text.includes(w));
      });
    }
    return result;
  }, [sales, filterStatus, filterCarrier, filterShipmentPending, filterQuery]); // eslint-disable-line

  // Guía propia solo para motorista (Forza y Guatex traen la suya) y con número de envío ya asignado.
  const canPrintDriverGuide = (sale) => Boolean(sale.shipmentNumber)
    && carrierOf(sale.shippingCarrier).key === "moto" && !NON_DISPATCH_STATUSES.includes(sale.status);
  const driverGuideList = shipmentSales.filter(canPrintDriverGuide);

  // ─── Form helpers ───────────────────────────────────────────────

  function getEmptyForm() {
    return {
      customerName: "", address: "", phone: "", phone2: "", packaging: false,
      paymentMethod: "CONTRA_ENTREGA", invoiceTaxId: "CF",
      items: [emptyItem()],
      shippingCost: String(getShippingCost("CONTRA_ENTREGA") || 0),
      shippingCarrier: "FORZA_DELIVERY",
      saleDate: today(), socialNetwork: "WHATSAPP", email: "",
      guideNumber: "", paymentAuthorization: "",
      observations: "", salesperson: "Anthony Ixcajo",
      promotionName: "", promotionDiscount: null
    };
  }

  const openNewForm = () => {
    setEditingId(null);
    setFormData({ ...getEmptyForm(), saleDate: filterDate });
    setShowForm(true);
  };

  const openEditForm = (sale) => {
    setEditingId(sale.id);
    // Construir items desde la respuesta
    const saleItems = (sale.items && sale.items.length > 0)
      ? sale.items.map(it => ({
          productId: it.productId || null,
          colorId: it.colorId || null,
          size: it.size || "",
          quantity: it.quantity || 1,
          unitPrice: it.unitPrice || ""
        }))
      : [{ productId: sale.productId || null, colorId: sale.colorId || null,
           size: sale.size || "", quantity: sale.quantity || 1, unitPrice: sale.unitPrice || "" }];

    setFormData({
      customerName: sale.customerName || "",
      address: sale.address || "",
      phone: sale.phone || "",
      phone2: sale.phone2 || "",
      packaging: sale.packaging || false,
      paymentMethod: sale.paymentMethod || "CONTRA_ENTREGA",
      invoiceTaxId: sale.invoiceTaxId || "CF",
      items: saleItems,
      shippingCost: String((sale.shippingCost != null ? sale.shippingCost : getShippingCost(sale.paymentMethod)) ?? 0),
      shippingCarrier: sale.shippingCarrier || "FORZA_DELIVERY",
      saleDate: sale.saleDate || today(),
      socialNetwork: sale.socialNetwork || "WHATSAPP",
      email: sale.email || "",
      guideNumber: sale.guideNumber || "",
      paymentAuthorization: sale.paymentAuthorization || "",
      observations: sale.observations || "",
      salesperson: sale.salesperson || "Anthony Ixcajo",
      promotionName: sale.promotionName || "",
      promotionDiscount: sale.promotionDiscount ?? null
    });
    setShowForm(true);
  };

  // Cálculo automático para multi-items
  // Neto = suma de subtotales de productos (precio sin envío)
  // Total = Neto + Envío
  // Lo que ya pasó afuera no se cambia desde «Editar» (el servidor también lo rechaza).
  const editLocks = (() => {
    const sale = editingId ? sales.find(s => s.id === editingId) : null;
    if (!sale) return { items: "", date: "", nit: "" };
    const out = ["ENVIADO", "ENTREGADO", "DEVOLUCION", "ANULADA", "CANCELADO"].includes(String(sale.status || "").toUpperCase());
    const fel = sale.invoiceStatus === "CERTIFIED";
    const outWhy = out ? `La venta ya está ${statusOf(sale.status).label || sale.status}.` : "";
    const felWhy = fel ? "La venta ya tiene factura FEL certificada (se corrige con nota de crédito)." : "";
    return {
      items: outWhy || felWhy || (sale.productionOrderId ? "La venta ya tiene orden de producción." : ""),
      date: outWhy,
      nit: felWhy,
    };
  })();

  const computedShipping = getShippingCost(formData.paymentMethod);
  const effectiveShipping = (() => {
    const v = parseFloat(formData.shippingCost);
    if (Number.isFinite(v) && v >= 0) return v;
    return parseFloat(computedShipping) || 0;
  })();
  const computedNet = useMemo(() => {
    return (formData.items || []).reduce((sum, it) => {
      const price = parseFloat(it.unitPrice) || 0;
      const qty = parseInt(it.quantity) || 1;
      return sum + (price * qty);
    }, 0);
  }, [formData.items]);
  const computedTotal = computedNet > 0 ? computedNet + effectiveShipping : 0;

  // Item handlers
  const updateItem = (index, field, value) => {
    setFormData(prev => {
      const items = [...prev.items];
      items[index] = { ...items[index], [field]: value };
      return { ...prev, items };
    });
  };

  const addItem = () => {
    setFormData(prev => ({ ...prev, items: [...prev.items, emptyItem()] }));
  };

  const removeItem = (index) => {
    setFormData(prev => {
      const items = prev.items.filter((_, i) => i !== index);
      return { ...prev, items: items.length > 0 ? items : [emptyItem()] };
    });
  };

  // ─── Promoción en línea (Kioscos > Promociones marcadas «Venta en línea») ───
  const [onlinePromos, setOnlinePromos] = useState([]);
  const [promoChoice, setPromoChoice] = useState("AUTO");
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMsg, setPromoMsg] = useState("");
  useEffect(() => {
    if (!showForm) return;
    setPromoMsg("");
    getOnlinePromotions().then(setOnlinePromos).catch(() => setOnlinePromos([]));
  }, [showForm]);

  /** Precio normal de la línea: el del producto; si no hay, el que tiene escrito. */
  const basePriceOf = (it) => {
    const p = products.find((x) => x.id === it.productId);
    return p && p.salePrice ? wholeUp(p.salePrice) : parseFloat(it.unitPrice) || 0;
  };

  const applyPromotion = async () => {
    const withProduct = formData.items.map((it, i) => ({ it, i })).filter(({ it }) => it.productId);
    if (!withProduct.length) { setPromoMsg("Agrega productos antes de aplicar la promoción."); return; }
    setPromoBusy(true);
    setPromoMsg("");
    try {
      const r = await estimateOnlinePromotion({
        promotionId: promoChoice === "AUTO" ? null : Number(promoChoice),
        paymentMethod: formData.paymentMethod,
        items: withProduct.map(({ it }) => ({
          productId: it.productId, colorId: it.colorId || null, size: it.size || null,
          quantity: parseInt(it.quantity) || 1, unitPrice: basePriceOf(it),
        })),
      });
      if (!r.promotionId) {
        setPromoMsg("Ninguna promoción aplica a estos productos.");
        return;
      }
      setFormData((prev) => {
        const items = [...prev.items];
        withProduct.forEach(({ i }, k) => {
          const line = r.lines[k];
          if (line) items[i] = { ...items[i], unitPrice: String(line.unitPrice) };
        });
        return { ...prev, items, promotionName: r.promotionName, promotionDiscount: r.discountAmount };
      });
      setPromoMsg(`Aplicada: ${r.promotionName} (−Q${Number(r.discountAmount).toFixed(2)}).`);
    } catch (e) {
      setPromoMsg(e.message);
    } finally {
      setPromoBusy(false);
    }
  };

  const removePromotion = () => {
    setFormData((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.productId ? { ...it, unitPrice: String(basePriceOf(it)) } : it)),
      promotionName: "",
      promotionDiscount: null,
    }));
    setPromoMsg("Promoción quitada: los productos regresaron a su precio normal.");
  };

  const handleItemProductSelect = (index, product) => {
    setFormData(prev => {
      const items = [...prev.items];
      items[index] = { ...items[index], productId: product.id, unitPrice: product.salePrice ? wholeUp(product.salePrice) : "" };
      return { ...prev, items };
    });
  };

  const handleItemColorSelect = (index, color) => {
    updateItem(index, "colorId", color.id);
  };

  const handleSave = async () => {
    if (!formData.customerName) { setError("Nombre del cliente es requerido"); return; }
    if (!formData.salesperson) { setError("Seleccione un vendedor"); return; }
    const validItems = (formData.items || []).filter(it => it.productId);
    if (validItems.length === 0) { setError("Agregue al menos un producto"); return; }

    setLoading(true);
    setError("");
    try {
      const payload = {
        customerName: formData.customerName,
        address: formData.address,
        phone: formData.phone,
        phone2: formData.phone2,
        packaging: formData.packaging,
        paymentMethod: formData.paymentMethod,
        invoiceTaxId: formData.invoiceTaxId,
        shippingCost: effectiveShipping,
        shippingCarrier: formData.shippingCarrier,
        saleDate: formData.saleDate,
        socialNetwork: formData.socialNetwork,
        email: formData.email,
        guideNumber: formData.guideNumber,
        paymentAuthorization: formData.paymentAuthorization,
        observations: formData.observations,
        salesperson: formData.salesperson,
        // "" quita la promoción guardada; los precios de las líneas ya traen el descuento.
        promotionName: formData.promotionName || "",
        promotionDiscount: formData.promotionName ? formData.promotionDiscount : null,
        items: validItems.map(it => ({
          productId: it.productId,
          colorId: it.colorId || null,
          size: it.size || null,
          quantity: parseInt(it.quantity) || 1,
          unitPrice: parseFloat(it.unitPrice) || 0
        }))
      };

      if (editingId) {
        await updateOnlineSale(editingId, payload);
        showNotification("Venta actualizada correctamente");
      } else {
        await createOnlineSale(payload);
        showNotification("Venta registrada correctamente");
      }
      setShowForm(false);
      loadSales();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const openFelInvoiceModal = async (sale) => {
    setError("");
    const rawTaxId = String(sale?.invoiceTaxId || "CF").trim().toUpperCase();
    const customerTaxId = rawTaxId === "C/F" || !rawTaxId ? "CF" : rawTaxId;
    setFelInvoiceModal({
      phase: "preview",
      sale,
      invoiceCustomerName: customerTaxId === "CF" ? "CONSUMIDOR FINAL" : null,
      nitLookupLoading: customerTaxId !== "CF",
      nitLookupError: null,
    });
    if (customerTaxId === "CF") return;
    try {
      const lookup = await lookupTaxpayerByNit(customerTaxId);
      const satName = String(lookup?.customerName || "").trim();
      setFelInvoiceModal((prev) => {
        if (!prev || prev.sale?.id !== sale.id || prev.phase !== "preview") return prev;
        return {
          ...prev,
          invoiceCustomerName: satName || null,
          nitLookupLoading: false,
          nitLookupError: satName ? null : "El NIT no devolvió nombre en la consulta SAT.",
        };
      });
    } catch (e) {
      setFelInvoiceModal((prev) => {
        if (!prev || prev.sale?.id !== sale.id || prev.phase !== "preview") return prev;
        return {
          ...prev,
          invoiceCustomerName: null,
          nitLookupLoading: false,
          nitLookupError: e.message || "No se pudo consultar el NIT en SAT.",
        };
      });
    }
  };

  const closeFelInvoiceModal = () => {
    if (felInvoiceLoadingId) return;
    setFelInvoiceModal(null);
  };

  const openFelEditModal = (sale) => {
    if (!sale?.invoiceId) return;
    setFelEditTarget({
      saleId: sale.id,
      invoiceId: sale.invoiceId,
      felUuid: sale.invoiceFelUuid,
      felSerie: sale.invoiceFelSerie,
      felNumero: sale.invoiceFelNumero,
      felCertifiedAt: sale.invoiceFelCertifiedAt,
    });
  };

  const handleFelMetadataSaved = async (updated) => {
    if (!updated?.id) return;
    setSales((prev) => prev.map((s) => (s.id === felEditTarget?.saleId ? {
      ...s,
      invoiceStatus: updated.status,
      invoiceFelUuid: updated.felUuid,
      invoiceFelSerie: updated.felSerie,
      invoiceFelNumero: updated.felNumero,
      invoiceFelError: updated.felError,
      invoiceFelCertifiedAt: updated.felCertifiedAt,
    } : s)));
    setFelInvoiceModal((prev) => (
      prev?.sale?.id === felEditTarget?.saleId
        ? { ...prev, invoice: updated }
        : prev
    ));
    await loadSales();
  };

  const handleDownloadCertifiedFelInvoice = (sale) => {
    if (!canDownloadFelInvoice(sale)) {
      showNotification("No hay factura certificada para descargar.", "warning");
      return;
    }
    try {
      setError("");
      openFelInvoiceReport(sale.invoiceFelUuid);
    } catch (e) {
      setError(e.message || "No se pudo descargar la factura FEL.");
    }
  };

  const confirmGenerateFelInvoice = async () => {
    const sale = felInvoiceModal?.sale;
    if (!sale?.id) return;
    const rawTaxId = String(sale.invoiceTaxId || "CF").trim().toUpperCase();
    const customerTaxId = rawTaxId === "C/F" || !rawTaxId ? "CF" : rawTaxId;
    const satName = String(felInvoiceModal?.invoiceCustomerName || "").trim();
    if (customerTaxId !== "CF" && !satName) {
      const msg = felInvoiceModal?.nitLookupError
        || "No hay nombre SAT para este NIT. Corrija el NIT en la venta y vuelva a intentar. No se generó factura.";
      setFelInvoiceModal((prev) => (prev ? {
        ...prev,
        nitLookupError: msg,
        nitLookupLoading: false,
      } : prev));
      setError(msg);
      return;
    }
    try {
      setFelInvoiceLoadingId(sale.id);
      setError("");
      const invoice = await issueTaxInvoiceFromOnlineSale(sale.id);
      setSales((prev) => prev.map((s) => (s.id === sale.id ? {
        ...s,
        invoiceId: invoice.id,
        invoiceStatus: invoice.status,
        invoiceFelUuid: invoice.felUuid,
        invoiceFelSerie: invoice.felSerie,
        invoiceFelNumero: invoice.felNumero,
        invoiceFelError: invoice.felError,
        invoiceFelCertifiedAt: invoice.felCertifiedAt,
      } : s)));
      setFelInvoiceModal({ phase: "result", sale, invoice });
      loadSales();
      showNotification(invoice.status === "CERTIFIED"
        ? "Factura FEL certificada correctamente."
        : "Factura registrada; revise el estado FEL.");
    } catch (e) {
      const msg = e.message || "No se pudo generar la factura FEL. No se creó factura; revise NIT/nombre y reintente.";
      setError(msg);
      setFelInvoiceModal((prev) => (prev?.phase === "preview" ? {
        ...prev,
        nitLookupError: msg,
      } : prev));
    } finally {
      setFelInvoiceLoadingId(null);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("¿Eliminar esta venta?")) return;
    try {
      await deleteOnlineSale(id);
      showNotification("Venta eliminada");
      loadSales();
    } catch (e) {
      setError(e.message);
    }
  };

  // ─── Devolución / Anulación ────────────────────────────────────

  const openReturnModal = (saleId) => {
    setActionSaleId(saleId);
    setReturnReason("");
    setReturnCondition("BUENO");
    setShowReturnModal(true);
  };

  const handleReturn = async () => {
    if (!actionSaleId) return;
    try {
      await returnOnlineSale(actionSaleId, { reason: returnReason, itemCondition: returnCondition });
      showNotification("Venta marcada como DEVOLUCIÓN. Productos ingresados al inventario de devoluciones.");
      setShowReturnModal(false);
      loadSales();
      if (lookupSearched) searchSalesForAction();
      if (activeTab === "devoluciones") loadReturns();
    } catch (e) {
      setError(e.message);
    }
  };

  const openVoidModal = async (saleId) => {
    setActionSaleId(saleId);
    setVoidReason("");
    setVoidDestination("");
    setVoidPreview(null);
    setVoidPreviewError("");
    setShowVoidModal(true);
    setVoidPreviewLoading(true);
    try {
      setVoidPreview(await previewVoidOnlineSale(saleId));
    } catch (e) {
      setVoidPreviewError(e.message);
    } finally {
      setVoidPreviewLoading(false);
    }
  };

  const voidNeedsDestination = !!(voidPreview && voidPreview.requiresDestination);
  const canConfirmVoid = !!voidPreview && voidPreview.canVoid && !voidPreviewLoading && !voidSubmitting
    && (!voidNeedsDestination || !!voidDestination);

  const handleVoid = async () => {
    if (!actionSaleId || !canConfirmVoid) return;
    setVoidSubmitting(true);
    try {
      await voidOnlineSale(actionSaleId, voidReason, voidNeedsDestination ? voidDestination : null);
      const units = voidPreview.unitsToReturn || 0;
      const where = voidDestination === "PT" ? "Bodega PT" : "Devoluciones";
      showNotification(units > 0
        ? `Venta ANULADA. ${units} pieza(s) regresaron a ${where}.`
        : "Venta ANULADA. No había producto que regresar a bodega.");
      setShowVoidModal(false);
      loadSales();
    } catch (e) {
      setError(e.message);
    } finally {
      setVoidSubmitting(false);
    }
  };

  const openCancelDispatchModal = (saleId) => {
    setActionSaleId(saleId);
    setCancelDispatchReason("");
    setShowCancelDispatchModal(true);
  };

  const handleCancelDispatch = async () => {
    if (!actionSaleId) return;
    try {
      await cancelOnlineSaleDispatch(actionSaleId, cancelDispatchReason);
      showNotification("Envío anulado. Stock regresó a bodega de devoluciones; la venta puede despacharse de nuevo.");
      setShowCancelDispatchModal(false);
      loadSales();
    } catch (e) {
      setError(e.message);
    }
  };


  const openShipmentModal = (sale) => {
    setShipmentSale(sale);
    const nextForm = {
      shippingCarrier: sale.shippingCarrier || "FORZA_DELIVERY",
      guideNumber: sale.guideNumber || "",
      observations: ""
    };
    setShipmentForm(nextForm);
    setShowShipmentModal(true);

    // Guardar de una vez (asigna ENVL si aplica) al abrir “Preparar envío”
    // El usuario luego puede ajustar campos; se auto-guardan en onBlur.
    (async () => {
      try {
        const updated = await registerOnlineSaleShipment(sale.id, {
          shippingCarrier: nextForm.shippingCarrier,
          guideNumber: nextForm.guideNumber || "",
          observations: nextForm.observations || "",
        });
        setSales(prev => prev.map(s => (s.id === updated.id ? updated : s)));
        setShipmentSale(updated);
      } catch (e) {
        // No bloquea el modal; solo muestra error si falla
        setError(e?.message || "No se pudo guardar la preparación del envío.");
      }
    })();
  };

  const openExchangeModal = (sale) => {
    setExchangeOriginalSale(sale);
    const items = (sale?.items && sale.items.length > 0)
      ? sale.items.map((it, idx) => ({
          key: it.id || `${sale.id}-it-${idx}`,
          productId: it.productId,
          productCode: it.productCode,
          productName: it.productName,
          colorId: it.colorId ?? null,
          colorName: it.colorName,
          size: it.size || "",
          quantity: parseInt(it.quantity, 10) || 1,
          maxQuantity: parseInt(it.quantity, 10) || 1,
          selected: true,
          ...EMPTY_EXCHANGE_REPLACEMENT,
        }))
      : [{
          key: `${sale?.id}-legacy`,
          productId: sale.productId,
          productCode: sale.productCode,
          productName: sale.productName,
          colorId: sale.colorId ?? null,
          colorName: sale.colorName,
          size: sale.size || "",
          quantity: parseInt(sale.quantity, 10) || 1,
          maxQuantity: parseInt(sale.quantity, 10) || 1,
          selected: true,
          ...EMPTY_EXCHANGE_REPLACEMENT,
        }];
    setExchangeItems(items.filter(i => i.productId));
    setExchangeForm({
      shippingCarrier: sale?.shippingCarrier || "FORZA_DELIVERY",
      guideNumber: "",
      observations: "CAMBIO por producto dañado / parcial",
    });
    setExchangeCreatedSale(null);
    setExchangeTargetMode("NEW");
    setExchangeShipmentQuery("");
    setExchangeShipmentResults([]);
    setExchangeTargetSale(null);
    setExchangeAddedToExisting(false);
    setExchangeRegisteredOnly(false);
    setExchangeProductIn("NO");
    setShowExchangeModal(true);
  };

  // Búsqueda (con retardo) de envíos existentes para agregar el cambio
  useEffect(() => {
    if (!showExchangeModal || exchangeTargetMode !== "EXISTING") return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setExchangeShipmentLoading(true);
        const rows = await searchOnlineSaleShipments(exchangeShipmentQuery);
        if (!cancelled) setExchangeShipmentResults(Array.isArray(rows) ? rows : []);
      } catch (e) {
        if (!cancelled) setError(e?.message || "No se pudieron buscar los envíos.");
      } finally {
        if (!cancelled) setExchangeShipmentLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showExchangeModal, exchangeTargetMode, exchangeShipmentQuery]);

  const handleCreateExchange = async () => {
    if (!exchangeOriginalSale) return;
    const selected = (exchangeItems || []).filter((it) => it.selected && it.productId && (it.quantity || 0) > 0);
    if (selected.length === 0) {
      setError("Seleccione al menos un item con cantidad para el CAMBIO.");
      return;
    }
    const missingReplacement = selected.find(
      (it) => (it.replaceMode === "OTHER" || it.replaceMode === "NOLINE") && !it.replProductId
    );
    if (missingReplacement) {
      setError(`Elija el producto que se envía a cambio de ${missingReplacement.productCode || "la línea"}, o marque «Mismo artículo».`);
      return;
    }
    const addToExisting = exchangeTargetMode === "EXISTING";
    if (addToExisting && !exchangeTargetSale) {
      setError("Seleccione el envío existente al que se agregará el cambio.");
      return;
    }
    try {
      setCreatingExchange(true);
      const created = await createOnlineSaleExchange(exchangeOriginalSale.id, {
        targetOnlineSaleId: addToExisting ? exchangeTargetSale.id : null,
        shippingCarrier: exchangeForm.shippingCarrier,
        guideNumber: exchangeForm.guideNumber || "",
        observations: exchangeForm.observations || "",
        productReceived: exchangeProductIn !== "NO",
        receivedCondition: exchangeProductIn !== "NO" ? exchangeProductIn : null,
        items: selected.map((it) => {
          const max = it.maxQuantity || 1;
          const qty = parseInt(it.quantity, 10) || 1;
          const noLine = addToExisting && it.replaceMode === "NOLINE";
          const other = (it.replaceMode === "OTHER" || noLine) && it.replProductId;
          return {
            productId: it.productId,
            colorId: it.colorId ?? null,
            size: it.size || "",
            quantity: Math.min(Math.max(qty, 1), max),
            ...(noLine ? { noShipmentLine: true } : {}),
            ...(other
              ? {
                  replacementProductId: it.replProductId,
                  replacementColorId: it.replColorId ?? null,
                  replacementSize: it.replSize || "",
                }
              : {}),
          };
        }),
      });
      setExchangeCreatedSale(created);
      setExchangeAddedToExisting(addToExisting);
      const registeredOnly = addToExisting && selected.every((it) => it.replaceMode === "NOLINE");
      setExchangeRegisteredOnly(registeredOnly);
      const productNote = exchangeProductIn === "NO" ? "Producto por recibir." : "Producto recibido en bodega.";
      showNotification(
        registeredOnly
          ? `CAMBIO registrado contra el envío ${created.shipmentNumber || created.id}. ${productNote}`
          : addToExisting
          ? `CAMBIO agregado al envío ${created.shipmentNumber || created.id}. ${productNote}`
          : `CAMBIO creado · ${created.shipmentNumber || created.id}. ${productNote}`
      );
      loadPendingReceptions();
      if (lookupSearched) searchSalesForAction();
      if (activeTab === "devoluciones") loadReturns();
    } catch (e) {
      setError(e.message || "No se pudo crear el CAMBIO.");
    } finally {
      setCreatingExchange(false);
    }
  };

  const printExchangeDocument = (exchangeSale) => {
    if (!exchangeSale) return;
    const related = exchangeOriginalSale?.shipmentNumber
      ? `Envío ${exchangeOriginalSale.shipmentNumber}`
      : (exchangeOriginalSale?.saleNumber ? `Pedido #${exchangeOriginalSale.saleNumber}` : "");
    printShipmentDocument(exchangeSale, {
      docType: "CAMBIO",
      docNo: String(exchangeSale.shipmentNumber || exchangeSale.saleNumber || exchangeSale.id || ""),
      relatedShipmentNumber: related,
      shippingCost: 0,
      netAmount: 0,
      totalAmount: 0,
    });
  };

  const downloadExchangePdf = async (exchangeSale) => {
    if (!exchangeSale) return;
    const related = exchangeOriginalSale?.shipmentNumber
      ? `Envío ${exchangeOriginalSale.shipmentNumber}`
      : (exchangeOriginalSale?.saleNumber ? `Pedido #${exchangeOriginalSale.saleNumber}` : "");
    await downloadShipmentPdf(exchangeSale, {
      docType: "CAMBIO",
      docNo: String(exchangeSale.shipmentNumber || exchangeSale.saleNumber || exchangeSale.id || ""),
      relatedShipmentNumber: related,
      shippingCost: 0,
      netAmount: 0,
      totalAmount: 0,
    });
  };

  const printShipmentDocument = async (sale, opts = {}) => {
    const printWindow = window.open("", "_blank", "width=1000,height=800");
    if (!printWindow) {
      setError("No se pudo abrir la ventana de impresión. Verifique bloqueador de ventanas.");
      return;
    }
    let qrDataUrl = "";
    const docType = String(opts?.docType || "ENVIO").toUpperCase();
    if (docType === "ENVIO" && sale?.id) {
      try {
        const url = buildPtDispatchOnlineUrl(getPublicFrontBaseUrl(), {
          onlineSaleId: sale.id,
          productionOrderId: sale.productionOrderId,
        });
        qrDataUrl = await QRCode.toDataURL(url, { width: 160, margin: 1 });
      } catch (_e) {
        qrDataUrl = "";
      }
    }
    printWindow.document.write(buildShipmentDocumentHtml(sale, { ...opts, qrDataUrl }));
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 300);
  };

  const downloadShipmentPdf = async (sale, opts) => {
    if (!sale) return;
    let qrDataUrl = "";
    const docType = String(opts?.docType || "ENVIO").toUpperCase();
    if (docType === "ENVIO" && sale?.id) {
      try {
        const url = buildPtDispatchOnlineUrl(getPublicFrontBaseUrl(), {
          onlineSaleId: sale.id,
          productionOrderId: sale.productionOrderId,
        });
        qrDataUrl = await QRCode.toDataURL(url, { width: 160, margin: 1 });
      } catch (_e) {
        qrDataUrl = "";
      }
    }
    const html = buildShipmentDocumentHtml(sale, { ...opts, qrDataUrl });
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:-10000px;top:0;width:816px;background:#fff;";
    host.innerHTML = html;
    document.body.appendChild(host);
    const docEl = host.querySelector(".doc") || host;
    try {
      const canvas = await html2canvas(docEl, { scale: 2, useCORS: true, logging: false });
      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF({ orientation: "p", unit: "mm", format: "letter" });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgW = pageW;
      const imgH = (canvas.height * imgW) / canvas.width;
      let heightLeft = imgH;
      let position = 0;
      pdf.addImage(imgData, "PNG", 0, position, imgW, imgH);
      heightLeft -= pageH;
      while (heightLeft > 0) {
        position = heightLeft - imgH;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, imgW, imgH);
        heightLeft -= pageH;
      }
      const docType = String(opts?.docType || "ENVIO").toUpperCase();
      const prefix = docType === "DEVOLUCION" ? "Devolucion" : (docType === "CAMBIO" ? "Cambio" : "Envio");
      const docNo = String(opts?.docNo || sale.shipmentNumber || sale.saleNumber || sale.id || "");
      pdf.save(`${prefix}-${docNo}.pdf`);
    } catch (e) {
      setError(e?.message || "No se pudo generar el PDF del envío.");
    } finally {
      document.body.removeChild(host);
    }
  };

  const buildReturnPrintObservation = (dto) => {
    const parts = [];
    const reason = String(dto?.returnReason ?? "").trim();
    const condition = String(dto?.itemCondition ?? "").trim();
    if (reason) parts.push(reason);
    if (dto?.receptionStatus === "PENDIENTE") parts.push("Producto por recibir");
    else if (dto?.receptionStatus === "NO_RECIBIDO") parts.push("El producto no llegó completo");
    else if (condition) parts.push(`Condición: ${condition}`);
    if (dto?.exchangeShipmentNumber) {
      parts.push(`Relacionado con el envío de cambio ${dto.exchangeShipmentNumber}`);
    }
    const sent = (dto?.sentItems || []).map((it) => {
      const variant = [it.colorName, it.size].filter(Boolean).join(" / ");
      return `${it.productCode || ""} ${it.productName || ""}${variant ? ` (${variant})` : ""} x${it.quantity || 1}`.trim();
    });
    if (sent.length > 0) parts.push(`Se envió a cambio: ${sent.join("; ")}`);
    return parts.join(" | ");
  };

  const printReturnDocument = async (returnId) => {
    try {
      const dto = await getReturnForPrint(returnId);
      const saleLike = {
        id: dto.onlineSaleId,
        saleNumber: dto.saleNumber,
        shipmentNumber: dto.relatedShipmentNumber || "",
        customerName: dto.customerName,
        address: dto.address,
        phone: dto.phone,
        phone2: dto.phone2,
        saleDate: dto.returnDate,
        shippingCarrier: "",
        guideNumber: "",
        invoiceTaxId: "CF",
        salesperson: "",
        paymentMethod: "",
        netAmount: dto.totalAmount || 0,
        shippingCost: 0,
        totalAmount: dto.totalAmount || 0,
        items: (dto.items || []).map((it) => ({
          productId: it.productId,
          productCode: it.productCode,
          productName: it.productName,
          colorId: it.colorId,
          colorName: it.colorName,
          size: it.size,
          quantity: it.quantity,
          unitPrice: it.unitPrice || 0,
          subtotal: it.subtotal || 0,
        })),
      };
      printShipmentDocument(saleLike, {
        docType: "DEVOLUCION",
        docNo: String(dto.returnId),
        relatedShipmentNumber: dto.relatedShipmentNumber ? `Envío ${dto.relatedShipmentNumber}` : "",
        shippingCost: 0,
        netAmount: dto.totalAmount || 0,
        totalAmount: dto.totalAmount || 0,
        shipmentObservations: buildReturnPrintObservation(dto),
      });
    } catch (e) {
      setError(e.message || "No se pudo imprimir la devolución.");
    }
  };

  const downloadReturnPdf = async (returnId) => {
    try {
      const dto = await getReturnForPrint(returnId);
      const saleLike = {
        id: dto.onlineSaleId,
        saleNumber: dto.saleNumber,
        shipmentNumber: dto.relatedShipmentNumber || "",
        customerName: dto.customerName,
        address: dto.address,
        phone: dto.phone,
        phone2: dto.phone2,
        saleDate: dto.returnDate,
        shippingCarrier: "",
        guideNumber: "",
        invoiceTaxId: "CF",
        salesperson: "",
        paymentMethod: "",
        netAmount: dto.totalAmount || 0,
        shippingCost: 0,
        totalAmount: dto.totalAmount || 0,
        items: (dto.items || []).map((it) => ({
          productId: it.productId,
          productCode: it.productCode,
          productName: it.productName,
          colorId: it.colorId,
          colorName: it.colorName,
          size: it.size,
          quantity: it.quantity,
          unitPrice: it.unitPrice || 0,
          subtotal: it.subtotal || 0,
        })),
      };
      await downloadShipmentPdf(saleLike, {
        docType: "DEVOLUCION",
        docNo: String(dto.returnId),
        relatedShipmentNumber: dto.relatedShipmentNumber ? `Envío ${dto.relatedShipmentNumber}` : "",
        shippingCost: 0,
        netAmount: dto.totalAmount || 0,
        totalAmount: dto.totalAmount || 0,
        shipmentObservations: buildReturnPrintObservation(dto),
      });
    } catch (e) {
      setError(e.message || "No se pudo descargar el PDF de la devolución.");
    }
  };

  const handleRegisterShipment = async () => {
    if (!shipmentSale) return;
    if (!shipmentForm.shippingCarrier) {
      setError("Seleccione el transporte del envío.");
      return;
    }
    try {
      const updated = await registerOnlineSaleShipment(shipmentSale.id, {
        shippingCarrier: shipmentForm.shippingCarrier,
        guideNumber: shipmentForm.guideNumber || "",
        observations: shipmentForm.observations || ""
      });
      setSales(prev => prev.map(s => (s.id === updated.id ? updated : s)));
      setShipmentSale(updated);
      const envLabel = updated.shipmentNumber
        ? `Preparación guardada · ${updated.shipmentNumber}`
        : "Datos de envío guardados";
      showNotification(`${envLabel} — pedido #${updated.saleNumber || updated.id}`);
    } catch (e) {
      setError(e.message);
    }
  };

  const autoSaveShipmentPrep = async () => {
    if (!shipmentSale) return;
    if (!shipmentForm.shippingCarrier) return;
    try {
      const updated = await registerOnlineSaleShipment(shipmentSale.id, {
        shippingCarrier: shipmentForm.shippingCarrier,
        guideNumber: shipmentForm.guideNumber || "",
        observations: shipmentForm.observations || ""
      });
      setSales(prev => prev.map(s => (s.id === updated.id ? updated : s)));
      setShipmentSale(updated);
    } catch (e) {
      setError(e?.message || "No se pudo actualizar la preparación del envío.");
    }
  };

  // ─── Hoja de ventas (forma de Excel) ───────────────────────────

  /** Guarda celdas editadas o pegadas en la hoja: una llamada por venta con todos sus campos. */
  const saveSheetCells = useCallback(async (changes) => {
    const bySale = new Map();
    changes.forEach(({ sale, field, value }) => {
      bySale.set(sale.id, { ...(bySale.get(sale.id) || {}), [field]: value });
    });
    const results = await Promise.allSettled(
      Array.from(bySale.entries()).map(([id, patch]) => updateOnlineSale(id, patch).then((updated) => ({ id, patch, updated })))
    );
    const saved = new Map();
    results.forEach((r) => { if (r.status === "fulfilled") saved.set(r.value.id, r.value); });
    if (saved.size > 0) {
      setSales((prev) => prev.map((s) => {
        const hit = saved.get(s.id);
        if (!hit) return s;
        // Solo los campos que el servidor sí devuelve: una respuesta parcial no borra datos de la fila.
        const fromServer = hit.updated && typeof hit.updated === "object" && hit.updated.id === s.id
          ? Object.fromEntries(Object.entries(hit.updated).filter(([, v]) => v !== null && v !== undefined))
          : {};
        return { ...s, ...hit.patch, ...fromServer };
      }));
    }
    const failed = results.find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
  }, []);

  /** Hojas de envío de varias ventas en una sola ventana de impresión. */
  const printShipmentDocuments = async (list) => {
    if (!list || list.length === 0) return;
    if (list.length === 1) { await printShipmentDocument(list[0]); return; }
    const printWindow = window.open("", "_blank", "width=1000,height=800");
    if (!printWindow) {
      setError("No se pudo abrir la ventana de impresión. Verifique bloqueador de ventanas.");
      return;
    }
    const docs = await Promise.all(list.map(async (sale) => {
      let qrDataUrl = "";
      try {
        const url = buildPtDispatchOnlineUrl(getPublicFrontBaseUrl(), {
          onlineSaleId: sale.id,
          productionOrderId: sale.productionOrderId,
        });
        qrDataUrl = await QRCode.toDataURL(url, { width: 160, margin: 1 });
      } catch (_e) {
        qrDataUrl = "";
      }
      return buildShipmentDocumentInnerHtml(sale, { qrDataUrl });
    }));
    printWindow.document.write(`<html><head><meta charset="UTF-8" /><title>Hojas de envío (${list.length})</title>`
      + `<style>${getShipmentDocumentStyles()}</style></head><body>${docs.join("")}</body></html>`);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 400);
  };

  /** Acciones de cada fila de la hoja (las mismas que tenía la tabla). */
  const renderSaleActions = (sale) => (
    <>
      {canGenerateFelInvoice(sale) && (
        <SheetAction tone="ok" icon={isFelInvoiceRetry(sale) ? "nc-refresh-69" : "nc-paper"}
          title={isFelInvoiceRetry(sale) ? "Reintentar factura FEL" : "Generar factura FEL"}
          onClick={() => openFelInvoiceModal(sale)} disabled={felInvoiceLoadingId === sale.id}
          busy={felInvoiceLoadingId === sale.id} />
      )}
      {canDownloadFelInvoice(sale) && (
        <SheetAction tone="info" icon="nc-cloud-download-93" title="Descargar factura certificada"
          onClick={() => handleDownloadCertifiedFelInvoice(sale)} />
      )}
      {canEditFel && sale.invoiceId && (
        <SheetAction tone="warn" icon="nc-settings-gear-65" title="Corregir factura FEL real (UUID, serie, número, fecha)"
          onClick={() => openFelEditModal(sale)} />
      )}
      <SheetAction tone="info" icon="nc-ruler-pencil" title="Editar" onClick={() => openEditForm(sale)} />
      <SheetAction icon="nc-single-copy-04" title="Imprimir hoja de envío" onClick={() => void printShipmentDocument(sale)} />
      <SheetAction icon="nc-time-alarm" title="Historial: quién hizo qué y qué falta"
        onClick={() => setHistoryTarget({ onlineSaleId: sale.id })} />
      {(() => {
        // Cambio y devolución siempre a la vista; solo se usan cuando la venta ya salió (como antes).
        const sent = sale.status === "ENVIADO" || sale.status === "ENTREGADO";
        const why = "Solo para ventas enviadas o entregadas";
        return (
          <>
            <SheetAction tone="info" icon="nc-send" label="Cambio" disabled={!sent}
              title={sent ? "Registrar CAMBIO (Q0)" : `Cambio · ${why}`} onClick={() => openExchangeModal(sale)} />
            <SheetAction tone="dark" icon="nc-refresh-69" label="Devolución" disabled={!sent}
              title={sent ? "Registrar devolución" : `Devolución · ${why}`} onClick={() => openReturnModal(sale.id)} />
          </>
        );
      })()}
      {sale.status === "ENVIADO" && (
        <SheetAction tone="warn" icon="nc-simple-remove" title="Anular envío (stock → devoluciones)"
          onClick={() => openCancelDispatchModal(sale.id)} />
      )}
      {sale.status !== "DEVOLUCION" && sale.status !== "ANULADA" && sale.status !== "ENVIADO" && sale.status !== "ENTREGADO" && (
        <SheetAction tone="warn" icon="nc-simple-delete" title="Anular (stock → devoluciones si aplica)"
          onClick={() => openVoidModal(sale.id)} />
      )}
      <SheetAction tone="danger" icon="nc-simple-remove" title="Eliminar" onClick={() => handleDelete(sale.id)} />
    </>
  );

  // ─── Notificaciones ────────────────────────────────────────────

  const showNotification = (msg) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(""), 3000);
  };

  // ─── CSV Import handlers ──────────────────────────────────────

  const handleCSVFileSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = parseCSVSales(evt.target.result);
        if (parsed.length === 0) {
          setError("No se encontraron ventas válidas en el archivo CSV.");
          return;
        }
        setImportPreview(parsed);
        setShowImportModal(true);
      } catch (err) {
        setError("Error al leer el CSV: " + err.message);
      }
    };
    reader.readAsText(file, "latin1");
    if (csvInputRef.current) csvInputRef.current.value = "";
  };

  const handleImportCSV = async () => {
    if (!importPreview || importPreview.length === 0) return;
    setImportingCSV(true);
    try {
      const result = await importOnlineSales(importPreview);
      showNotification(`Importación completada: ${result.imported} nuevas` +
        (result.skipped > 0 ? `, ${result.skipped} ya existentes (omitidas)` : "") +
        (result.errors > 0 ? `, ${result.errors} errores` : ""));
      setShowImportModal(false);
      setImportPreview(null);
      loadSales();
    } catch (err) {
      setError("Error al importar: " + err.message);
    } finally {
      setImportingCSV(false);
    }
  };

  // ─── Exportar Excel ───────────────────────────────────────────

  const exportToExcel = () => {
    // Generar filas expandiendo items — una fila por item, datos de venta solo en la primera
    const rows = [];
    exportSalesFiltered.forEach((s, i) => {
      const items = (s.items && s.items.length > 0) ? s.items : [
        { productCode: s.productCode, productName: s.productName, colorName: s.colorName,
          size: s.size, quantity: s.quantity || 1, unitPrice: s.unitPrice, subtotal: s.totalAmount }
      ];
      items.forEach((it, idx) => {
        rows.push({
          "No.": idx === 0 ? (s.saleNumber || i + 1) : "",
          "Nombre": idx === 0 ? (s.customerName || "") : "",
          "Teléfono": idx === 0 ? (s.phone || "") : "",
          "Teléfono 2": idx === 0 ? (s.phone2 || "") : "",
          "Dirección": idx === 0 ? (s.address || "") : "",
          "Empaque": idx === 0 ? (s.packaging ? "Sí" : "No") : "",
          "Forma de Pago": idx === 0 ? (PAYMENT_METHODS.find(p => p.value === s.paymentMethod)?.label || s.paymentMethod) : "",
          "Factura": idx === 0 ? (s.invoiceTaxId || "") : "",
          "Código": it.productCode || "",
          "Producto": it.productName || "",
          "Color": it.colorName || "",
          "Talla": it.size || "",
          "Cantidad": it.quantity || 1,
          "P. Unitario": parseFloat(it.unitPrice) || 0,
          "Subtotal": parseFloat(it.subtotal) || 0,
          "Total": idx === 0 ? (parseFloat(s.totalAmount) || 0) : "",
          "Envío": idx === 0 ? (parseFloat(s.shippingCost) || 0) : "",
          "Sin Envío": idx === 0 ? (parseFloat(s.netAmount) || 0) : "",
          "Transporte": idx === 0 ? (SHIPPING_CARRIERS.find(c => c.value === s.shippingCarrier)?.label || s.shippingCarrier || "") : "",
          "Red Social": idx === 0 ? (SOCIAL_NETWORKS.find(sn => sn.value === s.socialNetwork)?.label || s.socialNetwork || "") : "",
          "Vendedor": idx === 0 ? (s.salesperson || "") : "",
          "Estado": idx === 0 ? (SALE_STATUSES.find(st => st.value === s.status)?.label || s.status || "") : "",
          "Guía": idx === 0 ? (s.guideNumber || "") : "",
          "Autorización": idx === 0 ? (s.paymentAuthorization || "") : "",
          "Observación": idx === 0 ? (s.observations || "") : ""
        });
      });
    });

    const ws = XLSX.utils.json_to_sheet(rows);

    // Ajustar anchos de columna
    const colWidths = Object.keys(rows[0] || {}).map(key => ({
      wch: Math.max(key.length, ...rows.map(r => String(r[key] || "").length)) + 2
    }));
    ws["!cols"] = colWidths;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Ventas Online");

    if (activeTab === "resumen" && summary) {
      const summaryRows = [
        { "Concepto": "Total Ventas", "Valor": summary.totalSalesCount },
        { "Concepto": "Total Bruto", "Valor": parseFloat(summary.totalAmount) || 0 },
        { "Concepto": "Total Neto", "Valor": parseFloat(summary.totalNetAmount) || 0 },
        { "Concepto": "Total Envíos", "Valor": (parseFloat(summary.totalAmount) || 0) - (parseFloat(summary.totalNetAmount) || 0) },
        { "Concepto": "", "Valor": "" },
        { "Concepto": "--- POR VENDEDOR ---", "Valor": "" },
        ...(summary.bySeller || []).flatMap(s => {
          const netAmt = parseFloat(s.totalNetAmount) || 0;
          return [
            { "Concepto": `${s.salesperson} - Ventas`, "Valor": s.salesCount },
            { "Concepto": `${s.salesperson} - Total`, "Valor": parseFloat(s.totalAmount) || 0 },
            { "Concepto": `${s.salesperson} - Neto`, "Valor": netAmt },
            { "Concepto": `${s.salesperson} - Comisión (2%)`, "Valor": +(netAmt * 0.02).toFixed(2) },
          ];
        }),
        { "Concepto": "", "Valor": "" },
        { "Concepto": "--- POR RED SOCIAL ---", "Valor": "" },
        ...(summary.bySocialNetwork || []).flatMap(g => [
          { "Concepto": `${g.name} - Ventas`, "Valor": g.salesCount },
          { "Concepto": `${g.name} - Total`, "Valor": parseFloat(g.totalAmount) || 0 },
          { "Concepto": `${g.name} - Neto`, "Valor": parseFloat(g.totalNetAmount) || 0 },
        ]),
        { "Concepto": "", "Valor": "" },
        { "Concepto": "--- POR FORMA DE PAGO ---", "Valor": "" },
        ...(summary.byPaymentMethod || []).flatMap(g => [
          { "Concepto": `${g.name} - Ventas`, "Valor": g.salesCount },
          { "Concepto": `${g.name} - Total`, "Valor": parseFloat(g.totalAmount) || 0 },
          { "Concepto": `${g.name} - Neto`, "Valor": parseFloat(g.totalNetAmount) || 0 },
        ]),
        { "Concepto": "", "Valor": "" },
        { "Concepto": "--- POR ESTADO ---", "Valor": "" },
        ...Object.entries(summary.byStatus || {}).map(([k, v]) => ({
          "Concepto": SALE_STATUSES.find(s => s.value === k)?.label || k, "Valor": v
        })),
      ];
      const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
      wsSummary["!cols"] = [{ wch: 35 }, { wch: 15 }];
      XLSX.utils.book_append_sheet(wb, wsSummary, "Resumen Diario");
    }

    const fileSuffix = String(exportDateLabel).replace(/\s+/g, "_").replace(/[^\w\-_.]/g, "");
    XLSX.writeFile(wb, `Ventas_Online_${fileSuffix}.xlsx`);
    showNotification("Excel descargado correctamente");
  };

  // ─── Exportar PDF ─────────────────────────────────────────────

  const exportToPDF = () => {
    const pmLabel = (v) => PAYMENT_METHODS.find(p => p.value === v)?.label || v || "";
    const snLabel = (v) => SOCIAL_NETWORKS.find(s => s.value === v)?.label || v || "";
    const stLabel = (v) => SALE_STATUSES.find(s => s.value === v)?.label || v || "";
    const carrierLabel = (v) => SHIPPING_CARRIERS.find(c => c.value === v)?.label || v || "";

    const totalBruto = exportSalesFiltered.reduce((s, r) => s + (parseFloat(r.totalAmount) || 0), 0);
    const totalNeto = exportSalesFiltered.reduce((s, r) => s + (parseFloat(r.netAmount) || 0), 0);
    const totalEnvios = totalBruto - totalNeto;

    const salesRows = exportSalesFiltered.map((s, i) => {
      const items = (s.items && s.items.length > 0) ? s.items : [
        { productCode: s.productCode, productName: s.productName, colorName: s.colorName,
          size: s.size, quantity: s.quantity || 1, unitPrice: s.unitPrice, subtotal: s.totalAmount }
      ];
      const itemCount = items.length;
      const itemRows = items.map((it, idx) => `
        <tr>
          ${idx === 0 ? `<td rowspan="${itemCount}">${s.saleNumber || i + 1}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}">${s.customerName || ""}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}">${s.phone || ""}${s.phone2 ? "<br/>" + s.phone2 : ""}</td>` : ""}
          <td>${it.productCode || ""} <small>${it.productName || ""}</small></td>
          <td>${it.colorName || ""}</td>
          <td>${it.size || ""}</td>
          <td style="text-align:center">${it.quantity || 1}</td>
          <td style="text-align:right">${formatQ(it.subtotal)}</td>
          ${idx === 0 ? `<td rowspan="${itemCount}" style="text-align:right;font-weight:600">${formatQ(s.totalAmount)}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}" style="text-align:right">${formatQ(s.shippingCost)}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}" style="text-align:right;font-weight:600;color:#2e7d32">${formatQ(s.netAmount)}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}">${pmLabel(s.paymentMethod)}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}">${carrierLabel(s.shippingCarrier)}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}">${snLabel(s.socialNetwork)}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}">${stLabel(s.status)}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}">${s.guideNumber || ""}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}">${s.paymentAuthorization || ""}</td>` : ""}
          ${idx === 0 ? `<td rowspan="${itemCount}" style="font-size:10px">${s.observations || ""}</td>` : ""}
        </tr>`).join("");
      return itemRows;
    }).join("");

    // Resumen por vendedor con comisión 2% sobre neto
    const COMMISSION_RATE = 0.02;
    const sellerSummaryRows = (summary?.bySeller || []).map(s => {
      const commission = (parseFloat(s.totalNetAmount) || 0) * COMMISSION_RATE;
      return `
      <tr>
        <td>${s.salesperson}</td>
        <td style="text-align:center">${s.salesCount}</td>
        <td style="text-align:right">${formatQ(s.totalAmount)}</td>
        <td style="text-align:right;color:#2e7d32">${formatQ(s.totalNetAmount)}</td>
        <td style="text-align:right;color:#1565c0;font-weight:600">${formatQ(commission)}</td>
      </tr>`;
    }).join("");

    const html = `<!DOCTYPE html><html><head><title>Ventas Online - ${exportDateLabel}</title>
    <style>
      body { font-family: Arial, sans-serif; font-size: 11px; margin: 15px; color: #333; }
      h2 { margin: 0 0 5px 0; font-size: 16px; }
      h3 { margin: 15px 0 5px 0; font-size: 13px; border-bottom: 1px solid #ddd; padding-bottom: 3px; }
      .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #333; padding-bottom: 8px; margin-bottom: 10px; }
      .summary-cards { display: flex; gap: 15px; margin-bottom: 12px; }
      .summary-card { border: 1px solid #ddd; border-radius: 6px; padding: 8px 14px; text-align: center; flex: 1; }
      .summary-card .value { font-size: 18px; font-weight: 700; }
      .summary-card .label { font-size: 10px; color: #666; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
      th, td { border: 1px solid #ddd; padding: 3px 5px; font-size: 10px; }
      th { background: #f5f5f5; font-weight: 600; text-align: left; }
      tr:nth-child(even) { background: #fafafa; }
      .totals { font-weight: 700; background: #e8f5e9 !important; }
      @media print { body { margin: 8px; } }
    </style></head><body>
      <div class="header">
        <div>
          <h2>Reporte de Ventas Online</h2>
          <div>Período: <strong>${exportDateLabel}</strong></div>
        </div>
        <div style="text-align:right">
          <div style="font-size:10px;color:#999">Generado: ${formatNowGt()}</div>
        </div>
      </div>

      <div class="summary-cards">
        <div class="summary-card"><div class="value">${exportSalesFiltered.length}</div><div class="label">Total Ventas</div></div>
        <div class="summary-card"><div class="value">${formatQ(totalBruto)}</div><div class="label">Total Bruto</div></div>
        <div class="summary-card"><div class="value" style="color:#2e7d32">${formatQ(totalNeto)}</div><div class="label">Total Neto</div></div>
        <div class="summary-card"><div class="value">${formatQ(totalEnvios)}</div><div class="label">Envíos</div></div>
      </div>

      ${sellerSummaryRows ? `
      <h3>Resumen por Vendedor</h3>
      <table style="width:auto;min-width:500px">
        <thead><tr><th>Vendedor</th><th>Ventas</th><th>Total</th><th>Neto</th><th>Comisión (2%)</th></tr></thead>
        <tbody>${sellerSummaryRows}</tbody>
      </table>` : ""}

      <div style="display:flex;gap:20px;margin-bottom:8px;">
        <div style="flex:1">
          <h3>Por Red Social</h3>
          <table>
            <thead><tr><th>Red Social</th><th style="text-align:center">Ventas</th><th style="text-align:right">Total</th><th style="text-align:right">Neto</th></tr></thead>
            <tbody>${(summary?.bySocialNetwork || []).map(g =>
              `<tr><td>${g.name}</td><td style="text-align:center">${g.salesCount}</td><td style="text-align:right">${formatQ(g.totalAmount)}</td><td style="text-align:right;color:#2e7d32;font-weight:600">${formatQ(g.totalNetAmount)}</td></tr>`
            ).join("")}</tbody>
          </table>
        </div>
        <div style="flex:1">
          <h3>Por Forma de Pago</h3>
          <table>
            <thead><tr><th>Forma de Pago</th><th style="text-align:center">Ventas</th><th style="text-align:right">Total</th><th style="text-align:right">Neto</th></tr></thead>
            <tbody>${(summary?.byPaymentMethod || []).map(g =>
              `<tr><td>${g.name}</td><td style="text-align:center">${g.salesCount}</td><td style="text-align:right">${formatQ(g.totalAmount)}</td><td style="text-align:right;color:#2e7d32;font-weight:600">${formatQ(g.totalNetAmount)}</td></tr>`
            ).join("")}</tbody>
          </table>
        </div>
      </div>

      <h3>Detalle de Ventas</h3>
      <table>
        <thead><tr>
          <th>No.</th><th>Nombre</th><th>Teléfono</th><th>Producto</th><th>Color</th><th>Talla</th>
          <th>Cant.</th><th>Subtotal</th><th>Total</th><th>Envío</th><th>Neto</th><th>F. Pago</th><th>Transp.</th>
          <th>Red</th><th>Estado</th><th>Guía</th><th>Autoriz.</th><th>Obs.</th>
        </tr></thead>
        <tbody>
          ${salesRows}
          <tr class="totals">
            <td colspan="8" style="text-align:right">TOTALES:</td>
            <td style="text-align:right">${formatQ(totalBruto)}</td>
            <td style="text-align:right">${formatQ(totalEnvios)}</td>
            <td style="text-align:right;color:#2e7d32">${formatQ(totalNeto)}</td>
            <td colspan="8"></td>
          </tr>
        </tbody>
      </table>
    </body></html>`;

    const win = window.open("", "_blank");
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 500);
  };

  // ─── Exportar Resumen Mensual Excel ─────────────────────────────

  const exportMonthlyExcel = (includeCommission = true) => {
    if (monthlySales.length === 0) return;

    // Agrupar por día
    const byDay = {};
    monthlySales.forEach(s => {
      const day = s.saleDate;
      if (!byDay[day]) byDay[day] = [];
      byDay[day].push(s);
    });
    const sortedDays = Object.keys(byDay).sort();

    const monthTotalBruto = monthlySales.reduce((sum, s) => sum + (parseFloat(s.totalAmount) || 0), 0);
    const monthTotalNeto = monthlySales.reduce((sum, s) => sum + (parseFloat(s.netAmount) || 0), 0);
    const monthTotalEnvios = monthlySales.reduce((sum, s) => sum + (parseFloat(s.shippingCost) || 0), 0);

    // Hoja 1: Ventas por día
    const dayRows = sortedDays.map(day => {
      const ds = byDay[day];
      return {
        "Fecha": day,
        "Ventas": ds.length,
        "Total Bruto": ds.reduce((s, r) => s + (parseFloat(r.totalAmount) || 0), 0),
        "Envíos": ds.reduce((s, r) => s + (parseFloat(r.shippingCost) || 0), 0),
        "Total Neto": ds.reduce((s, r) => s + (parseFloat(r.netAmount) || 0), 0),
      };
    });
    dayRows.push({
      "Fecha": "TOTAL MES",
      "Ventas": monthlySales.length,
      "Total Bruto": monthTotalBruto,
      "Envíos": monthTotalEnvios,
      "Total Neto": monthTotalNeto,
    });

    const ws1 = XLSX.utils.json_to_sheet(dayRows);
    ws1["!cols"] = [{ wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 12 }, { wch: 14 }];

    // Hoja 2: Resumen por vendedor
    const bySeller = {};
    monthlySales.forEach(s => {
      const seller = s.salesperson || "Sin asignar";
      if (!bySeller[seller]) bySeller[seller] = { count: 0, total: 0, net: 0 };
      bySeller[seller].count++;
      bySeller[seller].total += (parseFloat(s.totalAmount) || 0);
      bySeller[seller].net += (parseFloat(s.netAmount) || 0);
    });

    const sellerRows = Object.entries(bySeller).map(([seller, data]) => {
      const row = {
        "Vendedor": seller,
        "Ventas": data.count,
        "Total Bruto": data.total,
        "Total Neto": data.net,
      };
      if (includeCommission) row["Comisión (2%)"] = +(data.net * 0.02).toFixed(2);
      return row;
    });

    const ws2 = XLSX.utils.json_to_sheet(sellerRows);
    ws2["!cols"] = [{ wch: 22 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, ...(includeCommission ? [{ wch: 14 }] : [])];

    // Hoja 3: Por red social con montos
    const bySocial = {};
    monthlySales.forEach(s => {
      const sn = SOCIAL_NETWORKS.find(x => x.value === s.socialNetwork)?.label || s.socialNetwork || "Otro";
      if (!bySocial[sn]) bySocial[sn] = { count: 0, total: 0, net: 0 };
      bySocial[sn].count++;
      bySocial[sn].total += parseFloat(s.totalAmount) || 0;
      bySocial[sn].net += parseFloat(s.netAmount) || 0;
    });
    const socialRows = Object.entries(bySocial).map(([k, v]) => ({
      "Red Social": k, "Ventas": v.count, "Total": v.total, "Neto": v.net
    }));

    // Por forma de pago con montos
    const byPM = {};
    monthlySales.forEach(s => {
      const pm = PAYMENT_METHODS.find(x => x.value === s.paymentMethod)?.label || s.paymentMethod || "Otro";
      if (!byPM[pm]) byPM[pm] = { count: 0, total: 0, net: 0 };
      byPM[pm].count++;
      byPM[pm].total += parseFloat(s.totalAmount) || 0;
      byPM[pm].net += parseFloat(s.netAmount) || 0;
    });
    const pmRows = Object.entries(byPM).map(([k, v]) => ({
      "Forma de Pago": k, "Ventas": v.count, "Total": v.total, "Neto": v.net
    }));

    const miscRows = [
      { "Concepto": "--- POR RED SOCIAL ---", "Ventas": "", "Total": "", "Neto": "" },
      ...socialRows.map(r => ({ "Concepto": r["Red Social"], "Ventas": r["Ventas"], "Total": r["Total"], "Neto": r["Neto"] })),
      { "Concepto": "", "Ventas": "", "Total": "", "Neto": "" },
      { "Concepto": "--- POR FORMA DE PAGO ---", "Ventas": "", "Total": "", "Neto": "" },
      ...pmRows.map(r => ({ "Concepto": r["Forma de Pago"], "Ventas": r["Ventas"], "Total": r["Total"], "Neto": r["Neto"] })),
    ];
    const ws3 = XLSX.utils.json_to_sheet(miscRows);
    ws3["!cols"] = [{ wch: 28 }, { wch: 10 }, { wch: 14 }, { wch: 14 }];

    // Hoja 4: Detalle completo de ventas del mes
    const detailRows = monthlySales.map((s, i) => ({
      "No.": s.saleNumber || i + 1,
      "Fecha": s.saleDate || "",
      "Nombre": s.customerName || "",
      "Teléfono": s.phone || "",
      "Teléfono 2": s.phone2 || "",
      "Producto": s.productName || "",
      "Código": s.productCode || "",
      "Color": s.colorName || "",
      "Talla": s.size || "",
      "Cantidad": s.quantity || 1,
      "P. Unitario": parseFloat(s.unitPrice) || 0,
      "Total": parseFloat(s.totalAmount) || 0,
      "Envío": parseFloat(s.shippingCost) || 0,
      "Sin Envío": parseFloat(s.netAmount) || 0,
      "Forma de Pago": PAYMENT_METHODS.find(p => p.value === s.paymentMethod)?.label || s.paymentMethod,
      "Transporte": SHIPPING_CARRIERS.find(c => c.value === s.shippingCarrier)?.label || s.shippingCarrier || "",
      "Red Social": SOCIAL_NETWORKS.find(sn => sn.value === s.socialNetwork)?.label || s.socialNetwork || "",
      "Vendedor": s.salesperson || "",
      "Estado": SALE_STATUSES.find(st => st.value === s.status)?.label || s.status || "",
      "Guía": s.guideNumber || "",
      "Autorización": s.paymentAuthorization || "",
      "Observación": s.observations || "",
    }));
    const ws4 = XLSX.utils.json_to_sheet(detailRows);
    const colWidths4 = Object.keys(detailRows[0] || {}).map(key => ({
      wch: Math.max(key.length, ...detailRows.map(r => String(r[key] || "").length)) + 2
    }));
    ws4["!cols"] = colWidths4;

    // Hoja 5: Dato de Contabilidad
    const validSalesExcel = monthlySales.filter(s => s.status !== "DEVOLUCION" && s.status !== "ANULADA");
    const returnedExcel = monthlySales.filter(s => s.status === "DEVOLUCION");
    const voidedExcel = monthlySales.filter(s => s.status === "ANULADA");

    const byCarrierExcel = {};
    validSalesExcel.forEach(s => {
      const c = SHIPPING_CARRIERS.find(x => x.value === s.shippingCarrier)?.label || s.shippingCarrier || "Sin asignar";
      if (!byCarrierExcel[c]) byCarrierExcel[c] = 0;
      byCarrierExcel[c] += parseFloat(s.totalAmount) || 0;
    });

    const ventasTotalExcel = validSalesExcel.reduce((sum, s) => sum + (parseFloat(s.totalAmount) || 0), 0);
    const enviosTotalExcel = validSalesExcel.reduce((sum, s) => sum + (parseFloat(s.shippingCost) || 0), 0);
    const devAmtExcel = returnedExcel.reduce((sum, s) => sum + (parseFloat(s.netAmount) || 0), 0);
    const anulAmtExcel = voidedExcel.reduce((sum, s) => sum + (parseFloat(s.netAmount) || 0), 0);
    const subTotalExcel = ventasTotalExcel - enviosTotalExcel - devAmtExcel - anulAmtExcel;
    const ivaExcel = subTotalExcel / 1.12 * 0.12;
    const ventasNetasExcel = subTotalExcel - ivaExcel;
    const comisionExcel = ventasNetasExcel * 0.02;

    const contabRows = [];
    Object.entries(byCarrierExcel).forEach(([c, total]) => contabRows.push({ "Concepto": `VENTA ${c}`, "Monto": total }));
    contabRows.push({ "Concepto": "TOTAL VENTAS", "Monto": ventasTotalExcel });
    contabRows.push({ "Concepto": "(-) PAGO DE ENVÍO", "Monto": enviosTotalExcel });
    if (returnedExcel.length > 0) contabRows.push({ "Concepto": `(-) ${returnedExcel.length} DEVOLUCIONES`, "Monto": devAmtExcel });
    if (voidedExcel.length > 0) contabRows.push({ "Concepto": `(-) ${voidedExcel.length} ANULADAS`, "Monto": anulAmtExcel });
    contabRows.push({ "Concepto": "SUB TOTAL", "Monto": subTotalExcel });
    contabRows.push({ "Concepto": "(-) IVA (12%)", "Monto": +ivaExcel.toFixed(2) });
    contabRows.push({ "Concepto": "TOTAL VENTAS NETAS", "Monto": +ventasNetasExcel.toFixed(2) });
    contabRows.push({ "Concepto": "2% COMISIONES", "Monto": +comisionExcel.toFixed(2) });

    const ws5 = XLSX.utils.json_to_sheet(contabRows);
    ws5["!cols"] = [{ wch: 30 }, { wch: 18 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws1, "Ventas por Día");
    XLSX.utils.book_append_sheet(wb, ws2, "Por Vendedor");
    XLSX.utils.book_append_sheet(wb, ws3, "Por Red y Pago");
    XLSX.utils.book_append_sheet(wb, ws4, "Detalle Ventas");
    XLSX.utils.book_append_sheet(wb, ws5, "Contabilidad");

    XLSX.writeFile(wb, `Resumen_Mensual_${monthFilter}.xlsx`);
    showNotification("Excel mensual descargado");
  };

  // ─── Exportar Resumen Mensual PDF ──────────────────────────────

  const exportMonthlyPDF = (includeCommission = true) => {
    if (monthlySales.length === 0) return;

    const pmLabel = (v) => PAYMENT_METHODS.find(p => p.value === v)?.label || v || "";
    const snLabel = (v) => SOCIAL_NETWORKS.find(s => s.value === v)?.label || v || "";

    // Agrupar por día
    const byDay = {};
    monthlySales.forEach(s => {
      const day = s.saleDate;
      if (!byDay[day]) byDay[day] = [];
      byDay[day].push(s);
    });
    const sortedDays = Object.keys(byDay).sort();

    const monthTotalBruto = monthlySales.reduce((sum, s) => sum + (parseFloat(s.totalAmount) || 0), 0);
    const monthTotalNeto = monthlySales.reduce((sum, s) => sum + (parseFloat(s.netAmount) || 0), 0);
    const monthTotalEnvios = monthlySales.reduce((sum, s) => sum + (parseFloat(s.shippingCost) || 0), 0);

    // Vendedores
    const bySeller = {};
    monthlySales.forEach(s => {
      const seller = s.salesperson || "Sin asignar";
      if (!bySeller[seller]) bySeller[seller] = { count: 0, total: 0, net: 0 };
      bySeller[seller].count++;
      bySeller[seller].total += (parseFloat(s.totalAmount) || 0);
      bySeller[seller].net += (parseFloat(s.netAmount) || 0);
    });

    // Red social con montos
    const bySocial = {};
    monthlySales.forEach(s => {
      const sn = snLabel(s.socialNetwork);
      if (!bySocial[sn]) bySocial[sn] = { count: 0, total: 0, net: 0 };
      bySocial[sn].count++;
      bySocial[sn].total += (parseFloat(s.totalAmount) || 0);
      bySocial[sn].net += (parseFloat(s.netAmount) || 0);
    });

    // Forma de pago con montos
    const byPM = {};
    monthlySales.forEach(s => {
      const pm = pmLabel(s.paymentMethod);
      if (!byPM[pm]) byPM[pm] = { count: 0, total: 0, net: 0 };
      byPM[pm].count++;
      byPM[pm].total += (parseFloat(s.totalAmount) || 0);
      byPM[pm].net += (parseFloat(s.netAmount) || 0);
    });

    const dayRows = sortedDays.map(day => {
      const ds = byDay[day];
      const dayBruto = ds.reduce((s, r) => s + (parseFloat(r.totalAmount) || 0), 0);
      const dayEnvios = ds.reduce((s, r) => s + (parseFloat(r.shippingCost) || 0), 0);
      const dayNeto = ds.reduce((s, r) => s + (parseFloat(r.netAmount) || 0), 0);
      return `<tr>
        <td><strong>${day}</strong></td>
        <td style="text-align:center">${ds.length}</td>
        <td style="text-align:right">${formatQ(dayBruto)}</td>
        <td style="text-align:right">${formatQ(dayEnvios)}</td>
        <td style="text-align:right;color:#2e7d32;font-weight:600">${formatQ(dayNeto)}</td>
      </tr>`;
    }).join("");

    const sellerRows = Object.entries(bySeller).map(([seller, data]) => {
      const commission = data.net * 0.02;
      let row = `<tr>
        <td>${seller}</td>
        <td style="text-align:center">${data.count}</td>
        <td style="text-align:right">${formatQ(data.total)}</td>
        <td style="text-align:right;color:#2e7d32">${formatQ(data.net)}</td>`;
      if (includeCommission) row += `<td style="text-align:right;color:#1565c0;font-weight:600">${formatQ(commission)}</td>`;
      row += `</tr>`;
      return row;
    }).join("");

    const socialRows = Object.entries(bySocial).map(([k, v]) =>
      `<tr><td>${k}</td><td style="text-align:center">${v.count}</td><td style="text-align:right">${formatQ(v.total)}</td><td style="text-align:right;color:#2e7d32;font-weight:600">${formatQ(v.net)}</td></tr>`
    ).join("");

    const pmRows = Object.entries(byPM).map(([k, v]) =>
      `<tr><td>${k}</td><td style="text-align:center">${v.count}</td><td style="text-align:right">${formatQ(v.total)}</td><td style="text-align:right;color:#2e7d32;font-weight:600">${formatQ(v.net)}</td></tr>`
    ).join("");

    const [year, month] = monthFilter.split("-");
    const monthNames = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
    const monthName = monthNames[parseInt(month) - 1] || month;

    const html = `<!DOCTYPE html><html><head><title>Resumen Mensual - ${monthName} ${year}</title>
    <style>
      body { font-family: Arial, sans-serif; font-size: 11px; margin: 20px; color: #333; }
      h2 { margin: 0 0 5px 0; font-size: 18px; }
      h3 { margin: 18px 0 6px 0; font-size: 13px; border-bottom: 1px solid #ddd; padding-bottom: 3px; }
      .header { border-bottom: 2px solid #333; padding-bottom: 8px; margin-bottom: 15px; display: flex; justify-content: space-between; }
      .summary-cards { display: flex; gap: 15px; margin-bottom: 15px; }
      .summary-card { border: 1px solid #ddd; border-radius: 6px; padding: 10px 16px; text-align: center; flex: 1; }
      .summary-card .value { font-size: 20px; font-weight: 700; }
      .summary-card .label { font-size: 10px; color: #666; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
      th, td { border: 1px solid #ddd; padding: 4px 6px; font-size: 11px; }
      th { background: #f5f5f5; font-weight: 600; text-align: left; }
      tr:nth-child(even) { background: #fafafa; }
      .totals { font-weight: 700; background: #e8f5e9 !important; }
      .two-col { display: flex; gap: 20px; }
      .two-col > div { flex: 1; }
      @media print { body { margin: 10px; } }
    </style></head><body>
      <div class="header">
        <div>
          <h2>Resumen Mensual de Ventas Online</h2>
          <div><strong>${monthName} ${year}</strong></div>
        </div>
        <div style="text-align:right">
          <div style="font-size:10px;color:#999">Generado: ${formatNowGt()}</div>
        </div>
      </div>

      <div class="summary-cards">
        <div class="summary-card"><div class="value">${monthlySales.length}</div><div class="label">Total Ventas</div></div>
        <div class="summary-card"><div class="value">${formatQ(monthTotalBruto)}</div><div class="label">Total Bruto</div></div>
        <div class="summary-card"><div class="value" style="color:#2e7d32">${formatQ(monthTotalNeto)}</div><div class="label">Total Neto</div></div>
        <div class="summary-card"><div class="value">${formatQ(monthTotalEnvios)}</div><div class="label">Total Envíos</div></div>
      </div>

      <h3>Resumen por Vendedor${includeCommission ? " (con Comisiones)" : ""}</h3>
      <table style="width:auto;min-width:500px">
        <thead><tr><th>Vendedor</th><th>Ventas</th><th>Total</th><th>Neto</th>${includeCommission ? "<th>Comisión (2%)</th>" : ""}</tr></thead>
        <tbody>${sellerRows}</tbody>
      </table>

      <h3>Ventas por Día</h3>
      <table>
        <thead><tr><th>Fecha</th><th style="text-align:center">Ventas</th><th style="text-align:right">Total Bruto</th><th style="text-align:right">Envíos</th><th style="text-align:right">Total Neto</th></tr></thead>
        <tbody>
          ${dayRows}
          <tr class="totals">
            <td>TOTAL MES</td>
            <td style="text-align:center">${monthlySales.length}</td>
            <td style="text-align:right">${formatQ(monthTotalBruto)}</td>
            <td style="text-align:right">${formatQ(monthTotalEnvios)}</td>
            <td style="text-align:right;color:#2e7d32">${formatQ(monthTotalNeto)}</td>
          </tr>
        </tbody>
      </table>

      <div class="two-col">
        <div>
          <h3>Por Red Social</h3>
          <table><thead><tr><th>Red Social</th><th style="text-align:center">Ventas</th><th style="text-align:right">Total</th><th style="text-align:right">Neto</th></tr></thead>
          <tbody>${socialRows}</tbody></table>
        </div>
        <div>
          <h3>Por Forma de Pago</h3>
          <table><thead><tr><th>Forma de Pago</th><th style="text-align:center">Ventas</th><th style="text-align:right">Total</th><th style="text-align:right">Neto</th></tr></thead>
          <tbody>${pmRows}</tbody></table>
        </div>
      </div>

      ${(() => {
        const vsPdf = monthlySales.filter(s => s.status !== "DEVOLUCION" && s.status !== "ANULADA");
        const retPdf = monthlySales.filter(s => s.status === "DEVOLUCION");
        const voidPdf = monthlySales.filter(s => s.status === "ANULADA");
        const byCarrPdf = {};
        vsPdf.forEach(s => {
          const c = SHIPPING_CARRIERS.find(x => x.value === s.shippingCarrier)?.label || s.shippingCarrier || "Sin asignar";
          if (!byCarrPdf[c]) byCarrPdf[c] = 0;
          byCarrPdf[c] += parseFloat(s.totalAmount) || 0;
        });
        const vtPdf = vsPdf.reduce((sum, s) => sum + (parseFloat(s.totalAmount) || 0), 0);
        const envPdf = vsPdf.reduce((sum, s) => sum + (parseFloat(s.shippingCost) || 0), 0);
        const devPdf = retPdf.reduce((sum, s) => sum + (parseFloat(s.netAmount) || 0), 0);
        const anulPdf = voidPdf.reduce((sum, s) => sum + (parseFloat(s.netAmount) || 0), 0);
        const subPdf = vtPdf - envPdf - devPdf - anulPdf;
        const ivaPdf = subPdf / 1.12 * 0.12;
        const vnPdf = subPdf - ivaPdf;
        const comPdf = vnPdf * 0.02;

        const carrierRows = Object.entries(byCarrPdf).map(([c, t]) =>
          '<tr><td style="padding-left:20px">VENTA ' + c.toUpperCase() + '</td><td style="text-align:right">' + formatQ(t) + '</td></tr>'
        ).join("");

        return '<div style="page-break-before:always"></div>' +
          '<h3 style="background:#fff3e0;padding:6px 10px;border-radius:4px">📊 Dato de Contabilidad</h3>' +
          '<table style="width:auto;min-width:400px">' +
          '<tbody>' +
          carrierRows +
          '<tr style="background:#e3f2fd;font-weight:700"><td style="padding-left:20px">TOTAL VENTAS</td><td style="text-align:right">' + formatQ(vtPdf) + '</td></tr>' +
          '<tr><td style="padding-left:20px">(-) PAGO DE ENVÍO</td><td style="text-align:right">' + formatQ(envPdf) + '</td></tr>' +
          (retPdf.length > 0 ? '<tr style="color:#d32f2f"><td style="padding-left:20px">(-) ' + retPdf.length + ' DEVOLUCIONES</td><td style="text-align:right">' + formatQ(devPdf) + '</td></tr>' : '') +
          (voidPdf.length > 0 ? '<tr style="color:#d32f2f"><td style="padding-left:20px">(-) ' + voidPdf.length + ' ANULADAS</td><td style="text-align:right">' + formatQ(anulPdf) + '</td></tr>' : '') +
          '<tr style="background:#e8f5e9;font-weight:700"><td style="padding-left:20px">SUB TOTAL</td><td style="text-align:right">' + formatQ(subPdf) + '</td></tr>' +
          '<tr><td style="padding-left:20px">(-) IVA (12%)</td><td style="text-align:right">' + formatQ(ivaPdf) + '</td></tr>' +
          '<tr style="background:#c8e6c9;font-weight:700;font-size:14px"><td style="padding-left:20px">TOTAL VENTAS NETAS</td><td style="text-align:right">' + formatQ(vnPdf) + '</td></tr>' +
          '<tr style="border-top:2px solid #333"><td style="padding-left:20px">2% COMISIONES</td><td style="text-align:right">' + formatQ(comPdf) + '</td></tr>' +
          '</tbody></table>';
      })()}
    </body></html>`;

    const win = window.open("", "_blank");
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 500);
  };

  // ─── Render ────────────────────────────────────────────────────

  return (
    <div className="content ol">
      {/* Notificaciones */}
      {error && <Alert color="danger" toggle={() => setError("")}>{error}</Alert>}
      {successMsg && <Alert color="success" toggle={() => setSuccessMsg("")}>{successMsg}</Alert>}

      {/* Tabs */}
      <div className="ol-bar">
        <div className="ol-seg" role="tablist" aria-label="Ventas en línea">
          {[
            ["ventas", "Ventas"],
            ["libro", "Libro contable"],
            ["envios", "Envíos"],
            ["devoluciones", "Cambios y devoluciones"],
            ["resumen", "Resumen por fechas"],
            ["mensual", "Resumen mensual"],
            ["produccion", "Despacho / Producción"],
          ].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={activeTab === id}
              className={activeTab === id ? "is-on" : ""} onClick={() => setActiveTab(id)}>
              {label}
              {id === "devoluciones" && pendingReceptions.length > 0 && (
                <span className="c warn" title="Cambios con producto por recibir">{pendingReceptions.length}</span>
              )}
              {id === "produccion" && eligibleSales.length > 0 && <span className="c warn">{eligibleSales.length}</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Libro contable: se monta solo al abrirlo, con su propia consulta liviana */}
      {activeTab === "libro" && <OnlineSalesLedger />}

      <TabContent activeTab={activeTab}>
        {/* ═══ TAB VENTAS ═══ */}
        <TabPane tabId="ventas">
          <StoreOrdersPanel
            canConfirm={hasPermission("VENTAS.VENTAS_ONLINE.CREAR")}
            onCreated={(message) => { setSuccessMsg(message); loadSales(); }}
          />
          <BotOrdersPanel
            canConfirm={hasPermission("VENTAS.VENTAS_ONLINE.CREAR")}
            onCreated={(message) => { setSuccessMsg(message); loadSales(); }}
          />
          <Card className="os-card">
            <CardHeader>
              <div className="ol-head" style={{ marginBottom: 10 }}>
                <div>
                  <h4>Ventas Online</h4>
                  <div className="sub">
                    {filteredSales.length} {filteredSales.length === 1 ? "venta" : "ventas"}
                    {filteredSales.length !== sales.length ? ` de ${sales.length}` : ""} · {exportDateLabel}
                  </div>
                </div>
                <div className="end">
                  <button type="button" className="ol-btn quiet sm" onClick={exportToExcel} title="Descargar Excel">
                    <i className="nc-icon nc-cloud-download-93" /> Excel
                  </button>
                  <button type="button" className="ol-btn quiet sm" onClick={exportToPDF} title="Imprimir / PDF">
                    <i className="nc-icon nc-paper" /> PDF
                  </button>
                  <button type="button" className="ol-btn quiet sm" onClick={() => csvInputRef.current?.click()}
                    title="Importar ventas desde CSV">
                    <i className="nc-icon nc-cloud-upload-94" /> CSV
                  </button>
                  <input type="file" accept=".csv" ref={csvInputRef} onChange={handleCSVFileSelect}
                    style={{ display: "none" }} />
                  <button type="button" className="ol-btn primary" onClick={openNewForm}>
                    <i className="nc-icon nc-simple-add" /> Nueva venta
                  </button>
                </div>
              </div>
              <div className="ol-filters" style={{ marginBottom: 0 }}>
                <div>
                  <label htmlFor="os-from">Desde</label>
                  <Input id="os-from" type="date" value={filterDate}
                    onChange={e => {
                      const v = e.target.value;
                      if (!v) return;
                      setSalesRange(v, filterDateTo && filterDateTo >= v ? filterDateTo : v);
                    }} />
                </div>
                <div>
                  <label htmlFor="os-to">Hasta</label>
                  <Input id="os-to" type="date" value={filterDateTo} min={filterDate}
                    onChange={e => e.target.value && setFilterDateTo(e.target.value)} />
                </div>
                <DayNav from={filterDate} to={filterDateTo} onChange={setSalesRange} />
                <div className="ol-quick" role="group" aria-label="Fechas rápidas">
                  <button type="button" className={filterDate === today() && filterDateTo === today() ? "is-on" : ""}
                    onClick={() => setSalesRange(today(), today())}>Hoy</button>
                  <button type="button" onClick={() => setSalesRange(dateDaysAgo(1), dateDaysAgo(1))}>Ayer</button>
                  <button type="button" onClick={() => setSalesRange(dateDaysAgo(6), today())}>7 días</button>
                  <button type="button" onClick={() => setSalesRange(`${today().slice(0, 8)}01`, today())}>Este mes</button>
                </div>
                <div className="grow ol-search">
                  <label htmlFor="os-q">Buscar</label>
                  <Input id="os-q" type="search" value={filterQuery} placeholder="Cliente, teléfono, envío, guía, producto…"
                    onChange={e => setFilterQuery(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="os-seller">Vendedor</label>
                  <Input id="os-seller" type="select" value={filterSalesperson}
                    onChange={e => setFilterSalesperson(e.target.value)}>
                    <option value="">Todos</option>
                    {SALESPERSONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </Input>
                </div>
                <div>
                  <label htmlFor="os-social">Red social</label>
                  <Input id="os-social" type="select" value={filterSocial}
                    onChange={e => setFilterSocial(e.target.value)}>
                    <option value="">Todas</option>
                    {SOCIAL_NETWORKS.map(s => <option key={s.value} value={s.value}>{s.icon} {s.label}</option>)}
                  </Input>
                </div>
                <div>
                  <label htmlFor="os-status">Estado</label>
                  <Input id="os-status" type="select" value={filterStatus}
                    onChange={e => setFilterStatus(e.target.value)}>
                    <option value="">Todos</option>
                    {SALE_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </Input>
                </div>
                {(filterQuery || filterSalesperson || filterSocial || filterStatus) && (
                  <div className="end">
                    <button type="button" className="ol-btn quiet sm"
                      onClick={() => { setFilterQuery(""); setFilterSalesperson(""); setFilterSocial(""); setFilterStatus(""); }}>
                      Quitar filtros
                    </button>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardBody style={{ padding: 0 }}>
              <SalesSheet
                sales={filteredSales}
                loading={loading}
                amountsOf={computeSaleAmountsFromItems}
                onSaveCells={saveSheetCells}
                onPrint={printShipmentDocuments}
                renderActions={renderSaleActions}
              />
            </CardBody>
          </Card>
        </TabPane>

        {/* ═══ TAB ENVIOS ═══ */}
        <TabPane tabId="envios">
          <Card className="os-card">
            <CardHeader>
              <div className="ol-head" style={{ marginBottom: 10 }}>
                <div>
                  <h4>Preparación de envíos</h4>
                  <div className="sub">
                    El ENVL y la guía se guardan como preparación; «Enviado» solo cuando Bodega PT confirma el despacho.
                  </div>
                </div>
                <div className="end">
                  <button type="button" className="ol-btn sm" disabled={loading || driverGuideList.length === 0}
                    title={driverGuideList.length === 0 ? "No hay envíos de motorista con número de envío en esta lista" : "Imprimir en TSC o Zebra"}
                    onClick={() => setDriverGuideSales(driverGuideList)}>
                    <i className="nc-icon nc-tag-content" /> Guías de motorista ({driverGuideList.length})
                  </button>{" "}
                  <button type="button" className="ol-btn quiet sm" onClick={loadSales} disabled={loading}>
                    {loading ? <Spinner size="sm" /> : <i className="nc-icon nc-refresh-69" />} Actualizar
                  </button>
                </div>
              </div>
              {(() => {
                const base = (sales || []).filter(s => !NON_DISPATCH_STATUSES.includes(s.status));
                const sinPreparar = base.filter(s => !s.shipmentNumber && !isDispatchedStatus(s.status)).length;
                const enviados = base.filter(s => isDispatchedStatus(s.status)).length;
                const byCarrier = { moto: 0, forza: 0, guatex: 0 };
                base.forEach(s => { const k = carrierOf(s.shippingCarrier).key; if (byCarrier[k] !== undefined) byCarrier[k] += 1; });
                return (
                  <div className="ol-kpis">
                    <Kpi title="Pedidos" value={base.length} sub={exportDateLabel} />
                    <Kpi title="Sin preparar" value={sinPreparar} tone={sinPreparar > 0 ? "warn" : "done"}
                      sub={sinPreparar > 0 ? "Sin número de envío · ver" : "Todos tienen envío"}
                      onClick={() => setFilterShipmentPending((v) => !v)} />
                    <Kpi title="Enviados / entregados" value={enviados} sub={`${base.length - enviados} por despachar`} />
                    <Kpi title="Motorista" value={byCarrier.moto} onClick={() => setFilterCarrier(filterCarrier === "moto" ? "" : "moto")}
                      sub={<span className="ol-chip moto">Motorista</span>} />
                    <Kpi title="Forza / Guatex" value={`${byCarrier.forza} / ${byCarrier.guatex}`}
                      sub={<><span className="ol-chip forza">Forza</span> <span className="ol-chip guatex">Guatex</span></>} />
                  </div>
                );
              })()}
              <div className="ol-filters" style={{ marginBottom: 0 }}>
                <div>
                  <label htmlFor="osh-from">Desde</label>
                  <Input id="osh-from" type="date" value={filterDate}
                    onChange={e => {
                      const v = e.target.value;
                      if (!v) return;
                      setSalesRange(v, filterDateTo && filterDateTo >= v ? filterDateTo : v);
                    }} />
                </div>
                <div>
                  <label htmlFor="osh-to">Hasta</label>
                  <Input id="osh-to" type="date" value={filterDateTo} min={filterDate}
                    onChange={e => e.target.value && setFilterDateTo(e.target.value)} />
                </div>
                <DayNav from={filterDate} to={filterDateTo} onChange={setSalesRange} />
                <div className="ol-quick" role="group" aria-label="Fechas rápidas">
                  <button type="button" onClick={() => setSalesRange(today(), today())}>Hoy</button>
                  <button type="button" onClick={() => setSalesRange(dateDaysAgo(1), dateDaysAgo(1))}>Ayer</button>
                  <button type="button" onClick={() => setSalesRange(dateDaysAgo(6), today())}>7 días</button>
                </div>
                <div className="grow ol-search">
                  <label htmlFor="osh-q">Buscar</label>
                  <Input id="osh-q" type="search" value={filterQuery} placeholder="Cliente, teléfono, envío, guía, pedido…"
                    onChange={e => setFilterQuery(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="osh-carrier">Transporte</label>
                  <Input id="osh-carrier" type="select" value={filterCarrier} onChange={e => setFilterCarrier(e.target.value)}>
                    <option value="">Todos</option>
                    <option value="moto">Motorista</option>
                    <option value="forza">Forza</option>
                    <option value="guatex">Guatex</option>
                  </Input>
                </div>
                <div>
                  <label htmlFor="osh-status">Estado</label>
                  <Input id="osh-status" type="select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
                    <option value="">Todos</option>
                    {SALE_STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </Input>
                </div>
                <label className="ol-check">
                  <input type="checkbox" checked={filterShipmentPending} onChange={e => setFilterShipmentPending(e.target.checked)} />
                  Solo sin preparar
                </label>
                {(filterQuery || filterCarrier || filterStatus || filterShipmentPending) && (
                  <div className="end">
                    <button type="button" className="ol-btn quiet sm"
                      onClick={() => { setFilterQuery(""); setFilterCarrier(""); setFilterStatus(""); setFilterShipmentPending(false); }}>
                      Quitar filtros
                    </button>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardBody style={{ padding: 0 }}>
              {loading ? (
                <div className="text-center p-4"><Spinner color="primary" /></div>
              ) : shipmentSales.length === 0 ? (
                <div className="ol-empty">
                  <h5>Sin pedidos para preparar</h5>
                  Cambie las fechas o quite filtros.
                </div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <Table responsive hover size="sm" style={{ fontSize: 12, marginBottom: 0 }}>
                    <thead style={{ background: "#f8f9fa" }}>
                      <tr>
                        <th>Pedido</th>
                        <th>Cliente</th>
                        <th>Teléfono</th>
                        <th>Dirección</th>
                        <th>Total</th>
                        <th>Avance OP</th>
                        <th>N° Envío</th>
                        <th>Transporte</th>
                        <th>Guía</th>
                        <th>Estado</th>
                        <th>Etapa logística</th>
                        <th>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shipmentSales.map((sale) => (
                        <tr key={`shipment-${sale.id}`}>
                          <td><strong>#{sale.saleNumber || sale.id}</strong><span className="os-sub">{sale.saleDate}</span></td>
                          <td className="os-strong">{sale.customerName || "—"}</td>
                          <td>{sale.phone || "—"}</td>
                          <td className="os-clip" title={sale.address || ""}>{sale.address || "—"}</td>
                          <td className="os-num">{formatQ(sale.totalAmount)}</td>
                          <td><ProgressCell progress={saleProductionProgress[String(sale.id)]} /></td>
                          <td><strong>{sale.shipmentNumber || "—"}</strong></td>
                          <td><CarrierChip carrier={sale.shippingCarrier} /></td>
                          <td>{sale.guideNumber || "—"}</td>
                          <td>{getStatusBadge(sale.status)}</td>
                          <td>
                            {(() => {
                              const stage = getSaleLogisticsStage(sale);
                              return <span className={`os-stage ${stage.color}`}>{stage.label}</span>;
                            })()}
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            {isDispatchedStatus(sale.status) || sale.shipmentNumber ? (
                              <>
                                <button type="button" className="ol-btn quiet sm" onClick={() => void printShipmentDocument(sale)}>
                                  Imprimir
                                </button>{" "}
                                <button type="button" className="ol-btn quiet sm" onClick={() => void downloadShipmentPdf(sale)}>
                                  PDF
                                </button>
                                {canPrintDriverGuide(sale) && (
                                  <>
                                    {" "}
                                    <button type="button" className="ol-btn sm" onClick={() => setDriverGuideSales([sale])}>
                                      Guía
                                    </button>
                                  </>
                                )}
                              </>
                            ) : NON_DISPATCH_STATUSES.includes(sale.status) ? "—" : (
                              <button type="button" className="ol-btn primary sm" onClick={() => openShipmentModal(sale)}>
                                Preparar envío
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
            </CardBody>
          </Card>
        </TabPane>

        {/* ═══ TAB DEVOLUCIONES ═══ */}
        <TabPane tabId="devoluciones">
          <Card className="os-card mb-3">
            <CardHeader>
              <div className="ol-head" style={{ marginBottom: 10 }}>
                <div>
                  <h4>Cambios y devoluciones</h4>
                  <div className="sub">
                    Busque el envío por número o por fecha. Cambio reenvía las líneas en Q0; devolución cierra el pedido completo.
                  </div>
                </div>
              </div>
              <div className="ol-filters" style={{ marginBottom: 0 }}>
                <div className="grow ol-search">
                  <label htmlFor="odv-env">Número de envío</label>
                  <Input id="odv-env" type="search" value={lookupShipment} placeholder="Ej. ENVL-00105"
                    onChange={(e) => setLookupShipment(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") searchSalesForAction(); }} />
                </div>
                <div>
                  <label htmlFor="odv-from">Desde</label>
                  <Input id="odv-from" type="date" value={lookupFrom} disabled={Boolean(lookupShipment.trim())}
                    onChange={(e) => setLookupFrom(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="odv-to">Hasta</label>
                  <Input id="odv-to" type="date" value={lookupTo} disabled={Boolean(lookupShipment.trim())}
                    onChange={(e) => setLookupTo(e.target.value)} />
                </div>
                <button type="button" className="ol-btn primary" onClick={searchSalesForAction} disabled={lookupLoading}>
                  {lookupLoading ? <><Spinner size="sm" /> Buscando…</> : "Buscar"}
                </button>
                <span className="ol-note" style={{ alignSelf: "center" }}>
                  Con número de envío no se usan las fechas. Por fecha solo salen ventas Enviado o Entregado.
                </span>
              </div>
            </CardHeader>
            <CardBody>
              {lookupError && <div className="ol-alert err" role="alert">{lookupError}<button type="button" onClick={() => setLookupError("")}>Cerrar</button></div>}

              {lookupSearched && (
                <div className="mt-3" style={{ overflowX: "auto" }}>
                  {lookupSales.length === 0 ? (
                    <div className="ol-empty" style={{ padding: "22px 12px" }}><h5>Sin resultados</h5>Revise el número de envío o el rango de fechas.</div>
                  ) : (
                    <Table bordered responsive size="sm" className="mb-0">
                      <thead className="text-primary">
                        <tr>
                          <th>Envío</th>
                          <th>Fecha</th>
                          <th>Cliente</th>
                          <th>Productos</th>
                          <th>Estado</th>
                          <th style={{ width: 220 }}>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lookupSales.map((sale) => (
                          <tr key={sale.id}>
                            <td><strong>{sale.shipmentNumber || "—"}</strong></td>
                            <td>{sale.saleDate || "—"}</td>
                            <td>{sale.customerName || "—"}</td>
                            <td>{saleProductLabel(sale)}</td>
                            <td>{getStatusBadge(sale.status)}</td>
                            <td style={{ whiteSpace: "nowrap" }}>
                              {canReturnOrExchange(sale) ? (
                                <>
                                  <button type="button" className="ol-btn primary sm mr-1" onClick={() => openExchangeModal(sale)}>
                                    Cambio
                                  </button>
                                  <button type="button" className="ol-btn quiet sm" onClick={() => openReturnModal(sale.id)}>
                                    Devolución
                                  </button>
                                </>
                              ) : (
                                <span className="text-muted">Solo ENVIADO o ENTREGADO</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </div>
              )}
            </CardBody>
          </Card>

          <PendingExchangeReceptions rows={pendingReceptions} error={pendingReceptionsError} onChanged={handleReceptionChanged} />

          <Card className="os-card">
            <CardHeader>
              <div className="ol-head" style={{ marginBottom: 10 }}>
                <div>
                  <h4>Historial</h4>
                  <div className="sub">Cambios y devoluciones registrados · solo lo recibido está en inventario · el stock está en Inventarios → Productos → DEVOLUCIÓN</div>
                </div>
                <div className="end">
                  <button type="button" className="ol-btn quiet sm"
                    onClick={() => { window.location.href = "/admin/product-inventory-by-location?category=DEVOLUCION"; }}
                    title="Ver inventario de productos en categoría DEVOLUCIÓN">
                    Ver inventario
                  </button>
                </div>
              </div>
              <div className="ol-filters" style={{ marginBottom: 0 }}>
                <div>
                  <label htmlFor="odh-from">Desde</label>
                  <Input id="odh-from" type="date" value={returnsStartDate} onChange={(e) => setReturnsStartDate(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="odh-to">Hasta</label>
                  <Input id="odh-to" type="date" value={returnsEndDate} onChange={(e) => setReturnsEndDate(e.target.value)} />
                </div>
                <div>
                  <label>Tipo</label>
                  <div className="ol-seg sm">
                    {[["", "Todos"], ["CAMBIO", "Cambio"], ["DEVOLUCION", "Devolución"]].map(([v, l]) => (
                      <button key={v || "all"} type="button" className={returnsDocType === v ? "is-on" : ""} onClick={() => setReturnsDocType(v)}>{l}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="odh-cond">Condición</label>
                  <Input id="odh-cond" type="select" value={returnsCondition} onChange={(e) => setReturnsCondition(e.target.value)}>
                    <option value="">Todas</option>
                    <option value="BUENO">Bueno</option>
                    <option value="USADO">Usado</option>
                    <option value="DAÑADO">Dañado</option>
                  </Input>
                </div>
                <button type="button" className="ol-btn primary" onClick={() => loadReturns()} disabled={loadingReturns}>
                  {loadingReturns ? <><Spinner size="sm" /> Cargando…</> : "Actualizar"}
                </button>
              </div>
            </CardHeader>
            <CardBody>
              {returnsError && <div className="ol-alert err" role="alert">{returnsError}<button type="button" onClick={() => setReturnsError("")}>Cerrar</button></div>}

              <div className="ol-kpis" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
                <Kpi title="Documentos" value={filteredReturnEvents.length} />
                <Kpi title="Cambios" value={filteredReturnEvents.filter((e) => isExchangeDocument(e.returnReason)).length} />
                <Kpi title="Unidades devueltas" value={returnsTotals.units} />
                <Kpi title="Valor devuelto" value={formatQ(returnsTotals.amount)} />
              </div>

              {loadingReturns ? (
                <div className="text-center py-4"><Spinner /> <div className="mt-2">Cargando devoluciones...</div></div>
              ) : (
                <>
                  {filteredReturnEvents.length === 0 ? (
                    <div className="ol-empty" style={{ padding: "22px 12px" }}><h5>Sin documentos</h5>No hay cambios ni devoluciones en el rango.</div>
                  ) : (
                    <div className="mb-4" style={{ overflowX: "auto" }}>
                      <h6 className="mb-2">Documentos</h6>
                      <Table bordered responsive size="sm">
                        <thead className="text-primary">
                          <tr>
                            <th style={{ width: 90 }}>No.</th>
                            <th style={{ width: 110 }}>Tipo</th>
                            <th style={{ width: 110 }}>Pedido</th>
                            <th style={{ width: 140 }}>Envío relacionado</th>
                            <th style={{ width: 150 }}>Envío del cambio</th>
                            <th style={{ width: 200 }}>Devuelve</th>
                            <th style={{ width: 200 }}>Se envió</th>
                            <th style={{ width: 120 }}>Producto</th>
                            <th style={{ width: 120 }}>Condición</th>
                            <th>Motivo</th>
                            <th style={{ width: 180 }}>Acciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredReturnEvents.map((e) => (
                            <tr key={e.id}>
                              <td><strong>{e.id}</strong></td>
                              <td>
                                <span className={`ol-st ${isExchangeDocument(e.returnReason) ? "info" : "ret"}`}>
                                  {isExchangeDocument(e.returnReason) ? "Cambio" : "Devolución"}
                                </span>
                              </td>
                              <td>#{e.onlineSaleId || "—"}</td>
                              <td>{e.relatedShipmentNumber || "—"}</td>
                              <td>
                                {e.exchangeShipmentNumber
                                  ? <strong style={{ color: "#0A4C60" }}>{e.exchangeShipmentNumber}</strong>
                                  : "—"}
                              </td>
                              <td style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{e.returnedItems || "—"}</td>
                              <td style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>
                                {isExchangeDocument(e.returnReason) ? (e.sentItems || "—") : "—"}
                              </td>
                              <td title={e.receptionNotes || undefined}>
                                {e.receptionStatus === "PENDIENTE"
                                  ? <span className="ol-st wait">Por recibir</span>
                                  : e.receptionStatus === "NO_RECIBIDO"
                                  ? <span className="ol-st void">No llegó</span>
                                  : <span className="ol-st ok">Recibido</span>}
                              </td>
                              <td>
                                <Badge color={String(e.itemCondition || "").toUpperCase() === "DAÑADO" ? "danger" : "secondary"}>
                                  {e.itemCondition || "—"}
                                </Badge>
                              </td>
                              <td style={{ whiteSpace: "pre-wrap" }}>{e.returnReason || "—"}</td>
                              <td style={{ whiteSpace: "nowrap" }}>
                                <button type="button" className="ol-btn quiet sm" onClick={() => printReturnDocument(e.id)}>
                                  Imprimir
                                </button>{" "}
                                <button type="button" className="ol-btn quiet sm" onClick={() => void downloadReturnPdf(e.id)}>
                                  PDF
                                </button>
                                {isExchangeDocument(e.returnReason) && e.receptionStatus !== "PENDIENTE" && (
                                  <>{" "}
                                    <button type="button" className="ol-btn quiet sm" onClick={() => setUndoReceptionEvent(e)}>
                                      {e.receptionStatus === "NO_RECIBIDO" ? "Reabrir" : "Aún no ha llegado"}
                                    </button>
                                  </>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    </div>
                  )}

                  {filteredReturns.length === 0 ? (
                    <p className="ol-note mb-0">Sin líneas de inventario de devolución para el filtro actual.</p>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <h6 className="mb-2">Líneas ingresadas a inventario de devoluciones</h6>
                      <Table bordered responsive size="sm">
                        <thead className="text-primary">
                          <tr>
                            <th style={{ width: 90 }}>Fecha</th>
                            <th style={{ width: 90 }}>Pedido</th>
                            <th style={{ width: 90 }}>Código</th>
                            <th>Producto</th>
                            <th style={{ width: 120 }}>Color / Talla</th>
                            <th style={{ width: 70 }} className="text-center">Qty</th>
                            <th style={{ width: 110 }} className="text-right">Subtotal</th>
                            <th style={{ width: 110 }}>Condición</th>
                            <th>Motivo</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredReturns.map((r) => {
                            const colorSize = [r?.colorName, r?.size].filter(Boolean).join(" / ");
                            return (
                              <tr key={r.id}>
                                <td>{r.returnDate || "—"}</td>
                                <td>#{r.onlineSaleId || "—"}</td>
                                <td>{r.productCode || "—"}</td>
                                <td>{r.productName || "—"}</td>
                                <td>{colorSize || "—"}</td>
                                <td className="text-center">{r.quantity || 0}</td>
                                <td className="text-right">{formatQ(r.subtotal)}</td>
                                <td>
                                  <Badge color={String(r.itemCondition || "").toUpperCase() === "DAÑADO" ? "danger" : "secondary"}>
                                    {r.itemCondition || "—"}
                                  </Badge>
                                </td>
                                <td style={{ whiteSpace: "pre-wrap" }}>{r.returnReason || "—"}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </Table>
                    </div>
                  )}
                </>
              )}
            </CardBody>
          </Card>
        </TabPane>

        {/* ═══ TAB RESUMEN ═══ */}
        <TabPane tabId="resumen">
          <div className="ol-head">
            <div>
              <h4>Resumen por fechas</h4>
              <div className="sub">Totales por vendedor, red social, forma de pago y estado</div>
            </div>
            <div className="end">
              <button type="button" className="ol-btn quiet sm" onClick={exportToExcel} disabled={!summary}>
                <i className="nc-icon nc-cloud-download-93" /> Excel
              </button>
              <button type="button" className="ol-btn quiet sm" onClick={exportToPDF} disabled={!summary}>
                <i className="nc-icon nc-paper" /> PDF
              </button>
            </div>
          </div>
          <div className="ol-filters">
            <div>
              <label htmlFor="ors-from">Desde</label>
              <Input id="ors-from" type="date" value={summaryDateFrom} onChange={(e) => setSummaryDateFrom(e.target.value)} />
            </div>
            <div>
              <label htmlFor="ors-to">Hasta</label>
              <Input id="ors-to" type="date" value={summaryDateTo} onChange={(e) => setSummaryDateTo(e.target.value)} />
            </div>
            <DayNav from={summaryDateFrom} to={summaryDateTo}
              onChange={(f, t) => { setSummaryDateFrom(f); setSummaryDateTo(t); }} />
            <div className="ol-quick" role="group" aria-label="Fechas rápidas">
              <button type="button" onClick={() => { setSummaryDateFrom(today()); setSummaryDateTo(today()); }}>Hoy</button>
              <button type="button" onClick={() => { setSummaryDateFrom(dateDaysAgo(6)); setSummaryDateTo(today()); }}>7 días</button>
              <button type="button" onClick={() => { setSummaryDateFrom(`${today().slice(0, 8)}01`); setSummaryDateTo(today()); }}>Este mes</button>
            </div>
            <button type="button" className="ol-btn primary" onClick={loadSummary} disabled={loadingSummary}>
              {loadingSummary ? <><Spinner size="sm" /> Cargando…</> : "Ver resumen"}
            </button>
          </div>

          {loadingSummary ? (
            <div className="text-center p-4"><Spinner color="primary" /></div>
          ) : summary ? (
            <>
              <div className="ol-kpis" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
                <Kpi title="Ventas" value={summary.totalSalesCount} sub={summaryRangeLabel} />
                <Kpi title="Total con envío" value={formatQ(summary.totalAmount)} />
                <Kpi title="Total sin envío" value={formatQ(summary.totalNetAmount)} />
                <Kpi title="Envíos cobrados"
                  value={formatQ(parseFloat(summary.totalAmount || 0) - parseFloat(summary.totalNetAmount || 0))} />
              </div>

              {/* Por vendedor */}
              <Row>
                {(summary.bySeller || []).map(seller => {
                  const commission = (parseFloat(seller.totalNetAmount) || 0) * 0.02;
                  return (
                    <Col md="6" key={seller.salesperson}>
                      <Card>
                        <CardHeader>
                          <CardTitle tag="h5">👤 {seller.salesperson}</CardTitle>
                        </CardHeader>
                        <CardBody>
                          <Row>
                            <Col>
                              <p><strong>Ventas:</strong> {seller.salesCount}</p>
                              <p><strong>Total:</strong> {formatQ(seller.totalAmount)}</p>
                              <p><strong>Neto:</strong> <span style={{ color: "#2e7d32" }}>{formatQ(seller.totalNetAmount)}</span></p>
                              <p><strong>Comisión (2%):</strong>{" "}
                                <span style={{ color: "#1565c0", fontWeight: 600, fontSize: 16 }}>{formatQ(commission)}</span>
                              </p>
                            </Col>
                          </Row>
                        </CardBody>
                      </Card>
                    </Col>
                  );
                })}
              </Row>

              {/* Por red social y forma de pago */}
              <Row>
                <Col md="6">
                  <Card>
                    <CardHeader><CardTitle tag="h5">📱 Por Red Social</CardTitle></CardHeader>
                    <CardBody>
                      {summary.bySocialNetwork && summary.bySocialNetwork.length > 0 ? (
                        <Table size="sm" style={{ fontSize: 13 }}>
                          <thead>
                            <tr>
                              <th>Red Social</th>
                              <th className="text-center">Ventas</th>
                              <th className="text-right">Total</th>
                              <th className="text-right" style={{ color: "#2e7d32" }}>Neto</th>
                            </tr>
                          </thead>
                          <tbody>
                            {summary.bySocialNetwork.map(g => (
                              <tr key={g.name}>
                                <td>{getSocialIcon(g.name, true)}</td>
                                <td className="text-center"><strong>{g.salesCount}</strong></td>
                                <td className="text-right">{formatQ(g.totalAmount)}</td>
                                <td className="text-right" style={{ color: "#2e7d32", fontWeight: 600 }}>{formatQ(g.totalNetAmount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </Table>
                      ) : <p className="text-muted">Sin datos</p>}
                    </CardBody>
                  </Card>
                </Col>
                <Col md="6">
                  <Card>
                    <CardHeader><CardTitle tag="h5">💳 Por Forma de Pago</CardTitle></CardHeader>
                    <CardBody>
                      {summary.byPaymentMethod && summary.byPaymentMethod.length > 0 ? (
                        <Table size="sm" style={{ fontSize: 13 }}>
                          <thead>
                            <tr>
                              <th>Forma de Pago</th>
                              <th className="text-center">Ventas</th>
                              <th className="text-right">Total</th>
                              <th className="text-right" style={{ color: "#2e7d32" }}>Neto</th>
                            </tr>
                          </thead>
                          <tbody>
                            {summary.byPaymentMethod.map(g => (
                              <tr key={g.name}>
                                <td>{g.name}</td>
                                <td className="text-center"><strong>{g.salesCount}</strong></td>
                                <td className="text-right">{formatQ(g.totalAmount)}</td>
                                <td className="text-right" style={{ color: "#2e7d32", fontWeight: 600 }}>{formatQ(g.totalNetAmount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </Table>
                      ) : <p className="text-muted">Sin datos</p>}
                    </CardBody>
                  </Card>
                </Col>
              </Row>

              {/* Por estado */}
              <Row>
                <Col md="12">
                  <Card>
                    <CardHeader><CardTitle tag="h5">📊 Por Estado</CardTitle></CardHeader>
                    <CardBody>
                      <Row>
                        {summary.byStatus && Object.entries(summary.byStatus).map(([key, count]) => {
                          const st = SALE_STATUSES.find(s => s.value === key);
                          return (
                            <Col md="2" key={key} className="text-center mb-2">
                              <Badge color={st ? st.color : "secondary"} style={{ fontSize: 14, padding: "6px 12px" }}>
                                {st ? st.label : key}
                              </Badge>
                              <h4 className="mt-1">{count}</h4>
                            </Col>
                          );
                        })}
                      </Row>
                    </CardBody>
                  </Card>
                </Col>
              </Row>
            </>
          ) : (
            <Card>
              <CardBody className="text-center p-4">
                <p className="text-muted">
                  Elija fecha desde y hasta, luego pulse Actualizar para ver el resumen
                  {summaryRangeLabel ? ` (${summaryRangeLabel})` : ""}.
                </p>
              </CardBody>
            </Card>
          )}
        </TabPane>
        {/* ═══ TAB RESUMEN MENSUAL ═══ */}
        <TabPane tabId="mensual">
          <Card className="os-card">
            <CardHeader>
              <div className="ol-head" style={{ marginBottom: 0 }}>
                <div>
                  <h4>Resumen mensual</h4>
                  <div className="sub">Ventas válidas, devoluciones, anuladas y comisión 2 % por vendedor</div>
                </div>
                <div className="end">
                  <div className="ol-period" role="group" aria-label="Mes">
                    <button type="button" aria-label="Mes anterior" onClick={() => {
                      const [y, m] = monthFilter.split("-").map(Number);
                      const d = new Date(y, m - 2, 1);
                      setMonthFilter(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
                    }}>‹</button>
                    <span className="name">
                      {(() => {
                        const t = new Date(`${monthFilter}-15T12:00:00`).toLocaleDateString("es-GT", { month: "long", year: "numeric" });
                        return t.charAt(0).toUpperCase() + t.slice(1);
                      })()}
                    </span>
                    <button type="button" aria-label="Mes siguiente" onClick={() => {
                      const [y, m] = monthFilter.split("-").map(Number);
                      const d = new Date(y, m, 1);
                      setMonthFilter(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
                    }}>›</button>
                  </div>
                  <button type="button" className="ol-btn quiet sm" onClick={loadMonthlySales} disabled={loadingMonthly}>
                    <i className="nc-icon nc-refresh-69" /> Actualizar
                  </button>
                  <div className="os-btngroup" role="group" aria-label="Descargas con comisiones">
                    <span>Con comisiones</span>
                    <button type="button" onClick={() => exportMonthlyExcel(true)} disabled={monthlySales.length === 0}>Excel</button>
                    <button type="button" onClick={() => exportMonthlyPDF(true)} disabled={monthlySales.length === 0}>PDF</button>
                  </div>
                  <div className="os-btngroup" role="group" aria-label="Descargas sin comisiones">
                    <span>Sin comisiones</span>
                    <button type="button" onClick={() => exportMonthlyExcel(false)} disabled={monthlySales.length === 0}>Excel</button>
                    <button type="button" onClick={() => exportMonthlyPDF(false)} disabled={monthlySales.length === 0}>PDF</button>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardBody>
              {loadingMonthly ? (
                <div className="text-center p-4"><Spinner color="primary" /></div>
              ) : (() => {
                if (monthlySales.length === 0) {
                  return <div className="ol-empty"><h5>Sin ventas en este mes</h5>Use las flechas para cambiar de mes.</div>;
                }

                // Agrupar por día
                const byDay = {};
                monthlySales.forEach(s => {
                  const day = s.saleDate;
                  if (!byDay[day]) byDay[day] = [];
                  byDay[day].push(s);
                });

                const sortedDays = Object.keys(byDay).sort();

                // Separar ventas válidas, devoluciones y anuladas
                const validSales = monthlySales.filter(s => s.status !== "DEVOLUCION" && s.status !== "ANULADA");
                const returnedSales = monthlySales.filter(s => s.status === "DEVOLUCION");
                const voidedSales = monthlySales.filter(s => s.status === "ANULADA");

                // Totales del mes (sobre ventas válidas)
                const monthTotalBruto = validSales.reduce((sum, s) => sum + (parseFloat(s.totalAmount) || 0), 0);
                const monthTotalNeto = validSales.reduce((sum, s) => sum + (parseFloat(s.netAmount) || 0), 0);
                const monthTotalEnvios = validSales.reduce((sum, s) => sum + (parseFloat(s.shippingCost) || 0), 0);

                // Montos de devoluciones y anuladas
                const totalDevoluciones = returnedSales.reduce((sum, s) => sum + (parseFloat(s.netAmount) || 0), 0);
                const totalAnuladas = voidedSales.reduce((sum, s) => sum + (parseFloat(s.netAmount) || 0), 0);

                // Agrupar ventas válidas por transportista
                const byCarrier = {};
                validSales.forEach(s => {
                  const carrier = SHIPPING_CARRIERS.find(c => c.value === s.shippingCarrier)?.label || s.shippingCarrier || "Sin asignar";
                  if (!byCarrier[carrier]) byCarrier[carrier] = { count: 0, total: 0, net: 0, shipping: 0 };
                  byCarrier[carrier].count++;
                  byCarrier[carrier].total += (parseFloat(s.totalAmount) || 0);
                  byCarrier[carrier].net += (parseFloat(s.netAmount) || 0);
                  byCarrier[carrier].shipping += (parseFloat(s.shippingCost) || 0);
                });

                // DATO DE CONTABILIDAD
                const ventasTotalBruto = validSales.reduce((sum, s) => sum + (parseFloat(s.totalAmount) || 0), 0);
                const pagoEnvioReal = monthTotalEnvios;
                const subTotal = ventasTotalBruto - pagoEnvioReal - totalDevoluciones - totalAnuladas;
                const iva = subTotal / 1.12 * 0.12; // IVA Guatemala 12%
                const ventasNetas = subTotal - iva;
                const comision2Pct = ventasNetas * 0.02;

                // Agrupar por vendedor para el mes
                const bySeller = {};
                monthlySales.forEach(s => {
                  const seller = s.salesperson || "Sin asignar";
                  if (!bySeller[seller]) bySeller[seller] = { count: 0, total: 0, net: 0 };
                  bySeller[seller].count++;
                  bySeller[seller].total += (parseFloat(s.totalAmount) || 0);
                  bySeller[seller].net += (parseFloat(s.netAmount) || 0);
                });

                // Agrupar por red social
                const byMonthSocial = {};
                monthlySales.forEach(s => {
                  const sn = s.socialNetwork || "Otro";
                  if (!byMonthSocial[sn]) byMonthSocial[sn] = { count: 0, total: 0, net: 0 };
                  byMonthSocial[sn].count++;
                  byMonthSocial[sn].total += (parseFloat(s.totalAmount) || 0);
                  byMonthSocial[sn].net += (parseFloat(s.netAmount) || 0);
                });

                // Agrupar por forma de pago
                const byMonthPM = {};
                monthlySales.forEach(s => {
                  const pm = PAYMENT_METHODS.find(x => x.value === s.paymentMethod)?.label || s.paymentMethod || "Otro";
                  if (!byMonthPM[pm]) byMonthPM[pm] = { count: 0, total: 0, net: 0 };
                  byMonthPM[pm].count++;
                  byMonthPM[pm].total += (parseFloat(s.totalAmount) || 0);
                  byMonthPM[pm].net += (parseFloat(s.netAmount) || 0);
                });

                return (
                  <>
                    {/* Tarjetas resumen del mes */}
                    <div className="ol-kpis" style={{ gridTemplateColumns: `repeat(${4 + (returnedSales.length > 0 ? 1 : 0) + (voidedSales.length > 0 ? 1 : 0)}, minmax(0, 1fr))` }}>
                      <Kpi title="Ventas" value={monthlySales.length} />
                      <Kpi title="Total con envío" value={formatQ(monthTotalBruto)} />
                      <Kpi title="Total sin envío" value={formatQ(monthTotalNeto)} />
                      <Kpi title="Envíos" value={formatQ(monthTotalEnvios)} />
                      {returnedSales.length > 0 && (
                        <Kpi title="Devoluciones" value={formatQ(totalDevoluciones)} sub={`${returnedSales.length} ventas`} />
                      )}
                      {voidedSales.length > 0 && (
                        <Kpi title="Anuladas" value={formatQ(totalAnuladas)} sub={`${voidedSales.length} ventas`} tone="warn" />
                      )}
                    </div>

                    {/* Resumen por vendedor con comisión */}
                    <Row className="mb-3">
                      {Object.entries(bySeller).map(([seller, data]) => {
                        const commission = data.net * 0.02;
                        return (
                          <Col md="6" key={seller}>
                            <Card>
                              <CardHeader><CardTitle tag="h5">👤 {seller}</CardTitle></CardHeader>
                              <CardBody>
                                <p><strong>Ventas:</strong> {data.count}</p>
                                <p><strong>Total:</strong> {formatQ(data.total)}</p>
                                <p><strong>Neto:</strong> <span style={{ color: "#2e7d32" }}>{formatQ(data.net)}</span></p>
                                <p><strong>Comisión (2%):</strong>{" "}
                                  <span style={{ color: "#1565c0", fontWeight: 700, fontSize: 18 }}>{formatQ(commission)}</span>
                                </p>
                              </CardBody>
                            </Card>
                          </Col>
                        );
                      })}
                    </Row>

                    {/* Por red social y forma de pago */}
                    <Row className="mb-3">
                      <Col md="6">
                        <Card>
                          <CardHeader><CardTitle tag="h5">📱 Por Red Social</CardTitle></CardHeader>
                          <CardBody>
                            <Table size="sm" style={{ fontSize: 13 }}>
                              <thead>
                                <tr>
                                  <th>Red Social</th>
                                  <th className="text-center">Ventas</th>
                                  <th className="text-right">Total</th>
                                  <th className="text-right" style={{ color: "#2e7d32" }}>Neto</th>
                                </tr>
                              </thead>
                              <tbody>
                                {Object.entries(byMonthSocial).map(([key, data]) => (
                                  <tr key={key}>
                                    <td>{getSocialIcon(key, true)}</td>
                                    <td className="text-center"><strong>{data.count}</strong></td>
                                    <td className="text-right">{formatQ(data.total)}</td>
                                    <td className="text-right" style={{ color: "#2e7d32", fontWeight: 600 }}>{formatQ(data.net)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </Table>
                          </CardBody>
                        </Card>
                      </Col>
                      <Col md="6">
                        <Card>
                          <CardHeader><CardTitle tag="h5">💳 Por Forma de Pago</CardTitle></CardHeader>
                          <CardBody>
                            <Table size="sm" style={{ fontSize: 13 }}>
                              <thead>
                                <tr>
                                  <th>Forma de Pago</th>
                                  <th className="text-center">Ventas</th>
                                  <th className="text-right">Total</th>
                                  <th className="text-right" style={{ color: "#2e7d32" }}>Neto</th>
                                </tr>
                              </thead>
                              <tbody>
                                {Object.entries(byMonthPM).map(([key, data]) => (
                                  <tr key={key}>
                                    <td>{key}</td>
                                    <td className="text-center"><strong>{data.count}</strong></td>
                                    <td className="text-right">{formatQ(data.total)}</td>
                                    <td className="text-right" style={{ color: "#2e7d32", fontWeight: 600 }}>{formatQ(data.net)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </Table>
                          </CardBody>
                        </Card>
                      </Col>
                    </Row>

                    {/* Tabla de ventas por día */}
                    <Card>
                      <CardHeader><CardTitle tag="h5">Ventas por Día</CardTitle></CardHeader>
                      <CardBody style={{ padding: 0 }}>
                        <Table responsive hover size="sm" style={{ fontSize: 13, marginBottom: 0 }}>
                          <thead style={{ background: "#f8f9fa" }}>
                            <tr>
                              <th>Fecha</th>
                              <th className="text-center">Ventas</th>
                              <th className="text-right">Total Bruto</th>
                              <th className="text-right">Envíos</th>
                              <th className="text-right">Total Neto</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sortedDays.map(day => {
                              const daySales = byDay[day];
                              const dayBruto = daySales.reduce((s, r) => s + (parseFloat(r.totalAmount) || 0), 0);
                              const dayEnvios = daySales.reduce((s, r) => s + (parseFloat(r.shippingCost) || 0), 0);
                              const dayNeto = daySales.reduce((s, r) => s + (parseFloat(r.netAmount) || 0), 0);
                              return (
                                <tr key={day} style={{ cursor: "pointer" }}
                                  onClick={() => { setFilterDate(day); setActiveTab("ventas"); }}>
                                  <td><strong>{day}</strong></td>
                                  <td className="text-center">{daySales.length}</td>
                                  <td className="text-right">{formatQ(dayBruto)}</td>
                                  <td className="text-right">{formatQ(dayEnvios)}</td>
                                  <td className="text-right" style={{ color: "#2e7d32", fontWeight: 600 }}>{formatQ(dayNeto)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot style={{ background: "#e8f5e9", fontWeight: 700 }}>
                            <tr>
                              <td>TOTAL MES</td>
                              <td className="text-center">{monthlySales.length}</td>
                              <td className="text-right">{formatQ(monthTotalBruto)}</td>
                              <td className="text-right">{formatQ(monthTotalEnvios)}</td>
                              <td className="text-right" style={{ color: "#2e7d32" }}>{formatQ(monthTotalNeto)}</td>
                            </tr>
                          </tfoot>
                        </Table>
                      </CardBody>
                    </Card>

                    {/* ═══ DATO DE CONTABILIDAD ═══ */}
                    <Card className="mt-3">
                      <CardHeader style={{ background: "#fff3e0" }}>
                        <CardTitle tag="h5" className="mb-0">📊 Dato de Contabilidad</CardTitle>
                      </CardHeader>
                      <CardBody style={{ padding: 0 }}>
                        <Table bordered size="sm" style={{ fontSize: 14, marginBottom: 0 }}>
                          <tbody>
                            {/* Ventas por transportista */}
                            {Object.entries(byCarrier).map(([carrier, data]) => (
                              <tr key={carrier}>
                                <td style={{ paddingLeft: 24 }}>VENTA {carrier.toUpperCase()}</td>
                                <td className="text-right" style={{ width: 180 }}>{formatQ(data.total)}</td>
                              </tr>
                            ))}
                            <tr style={{ background: "#e3f2fd", fontWeight: 700 }}>
                              <td style={{ paddingLeft: 24 }}>TOTAL VENTAS</td>
                              <td className="text-right">{formatQ(ventasTotalBruto)}</td>
                            </tr>
                            <tr>
                              <td style={{ paddingLeft: 24 }}>(-) PAGO DE ENVÍO</td>
                              <td className="text-right">{formatQ(pagoEnvioReal)}</td>
                            </tr>
                            {returnedSales.length > 0 && (
                              <tr style={{ color: "#d32f2f" }}>
                                <td style={{ paddingLeft: 24 }}>(-) {returnedSales.length} DEVOLUCIONES</td>
                                <td className="text-right">{formatQ(totalDevoluciones)}</td>
                              </tr>
                            )}
                            {voidedSales.length > 0 && (
                              <tr style={{ color: "#d32f2f" }}>
                                <td style={{ paddingLeft: 24 }}>(-) {voidedSales.length} ANULADAS</td>
                                <td className="text-right">{formatQ(totalAnuladas)}</td>
                              </tr>
                            )}
                            <tr style={{ background: "#e8f5e9", fontWeight: 700 }}>
                              <td style={{ paddingLeft: 24 }}>SUB TOTAL</td>
                              <td className="text-right">{formatQ(subTotal)}</td>
                            </tr>
                            <tr>
                              <td style={{ paddingLeft: 24 }}>(-) IVA (12%)</td>
                              <td className="text-right">{formatQ(iva)}</td>
                            </tr>
                            <tr style={{ background: "#c8e6c9", fontWeight: 700, fontSize: 16 }}>
                              <td style={{ paddingLeft: 24 }}>TOTAL VENTAS NETAS</td>
                              <td className="text-right">{formatQ(ventasNetas)}</td>
                            </tr>
                            <tr style={{ borderTop: "2px solid #333" }}>
                              <td style={{ paddingLeft: 24 }}>2% COMISIONES</td>
                              <td className="text-right">{formatQ(comision2Pct)}</td>
                            </tr>
                          </tbody>
                        </Table>
                      </CardBody>
                    </Card>
                  </>
                );
              })()}
            </CardBody>
          </Card>
        </TabPane>

        {/* ═══ TAB PRODUCCIÓN ═══ */}
        <TabPane tabId="produccion">
          <Card className="os-card">
            <CardHeader>
              <div className="ol-head" style={{ marginBottom: 10 }}>
                <div>
                  <h4>Despacho o producción</h4>
                  <div className="sub">Lo que ya está en Bodega PT o Devoluciones queda listo para despacho; lo demás genera OP.</div>
                </div>
                <div className="end">
                  <button type="button" className="ol-btn quiet sm" onClick={loadEligibleSales}>
                    <i className="nc-icon nc-refresh-69" /> Actualizar
                  </button>
                  <button type="button" className="ol-btn sm"
                    disabled={selectedWithStock.length === 0 || loadingPO}
                    onClick={handleMarkReadyFromBodega}
                    title="Descuenta inventario (Bodega PT / Devoluciones) y deja la venta PRODUCIDO/lista para despacho">
                    {loadingPO ? <Spinner size="sm" /> : `Listo para despacho (${selectedWithStock.length})`}
                  </button>
                  <button type="button" className="ol-btn primary sm"
                    disabled={selectedWithoutStock.length === 0 || loadingPO}
                    onClick={handleCreatePO}
                    title="Crea OP solo para ventas sin stock en Bodega PT / Devoluciones">
                    {loadingPO ? <Spinner size="sm" /> : `Crear OP (${selectedWithoutStock.length})`}
                  </button>
                </div>
              </div>
              <div className="ol-kpis" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
                <Kpi title="Pendientes" value={filteredEligibleSales.length} sub={`${selectedForPO.size} seleccionadas`} />
                <Kpi title="En Bodega PT / Devoluciones" value={visibleWithStock.length} tone={visibleWithStock.length > 0 ? "done" : ""}
                  sub="Clic para seleccionar y dejar listo" onClick={selectSalesWithBodegaStock} />
                <Kpi title="Requiere producción" value={visibleWithoutStock.length}
                  sub="Clic para seleccionar y crear OP" onClick={selectSalesWithoutBodegaStock} />
              </div>
              <div className="ol-filters" style={{ marginBottom: 0 }}>
                <div>
                  <label htmlFor="opr-from">Desde</label>
                  <Input id="opr-from" type="date" value={productionDateFrom} onChange={e => setProductionDateFrom(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="opr-to">Hasta</label>
                  <Input id="opr-to" type="date" value={productionDateTo} onChange={e => setProductionDateTo(e.target.value)} />
                </div>
                <button type="button" className="ol-btn sm" style={{ height: 32 }} onClick={applyProductionDateFilter}>Filtrar</button>
                <button type="button" className="ol-btn quiet sm" style={{ height: 32 }} onClick={clearProductionDateFilter}>Ver todas</button>
                <div className="end">
                  <div>
                    <label htmlFor="opr-day">Seleccionar un día</label>
                    <Input id="opr-day" type="date" value={productionBulkDate} onChange={e => setProductionBulkDate(e.target.value)} />
                  </div>
                  <button type="button" className="ol-btn sm" style={{ height: 32, alignSelf: "flex-end" }} onClick={selectAllForDay}>Seleccionar</button>
                  <button type="button" className="ol-btn quiet sm" style={{ height: 32, alignSelf: "flex-end" }} onClick={clearProductionSelection}>Limpiar</button>
                </div>
              </div>
            </CardHeader>
            <CardBody>

              {filteredEligibleSales.length === 0 ? (
                <div className="ol-empty"><h5>Nada pendiente</h5>Sin ventas elegibles para el filtro. Ajuste fechas o use «Ver todas».</div>
              ) : (
                <>
                  <div className="mb-2 text-muted" style={{ fontSize: 12 }}>
                    Mostrando <strong>{filteredEligibleSales.length}</strong> venta(s). En esta vista hay <strong>{selectedInFiltered}</strong> seleccionada(s).
                  </div>
                  <Table responsive hover size="sm" style={{ fontSize: 12 }}>
                    <thead style={{ background: "#f8f9fa" }}>
                      <tr>
                        <th style={{ width: 40, textAlign: "center" }}>
                          <input
                            type="checkbox"
                            checked={allFilteredSelected}
                            onChange={toggleSelectAll}
                            title="Seleccionar todas las ventas visibles"
                            style={{ width: 16, height: 16, cursor: "pointer", accentColor: "#2e7d32" }}
                          />
                        </th>
                        <th>Venta</th>
                        <th>Cliente</th>
                        <th>Productos</th>
                        <th>Acción</th>
                        <th style={{ minWidth: 160 }}>Cuero (OPL)</th>
                        <th className="text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEligibleSales.map(sale => (
                        <tr key={sale.id} style={{
                          background: selectedForPO.has(sale.id) ? "#e8f5e9" : "transparent"
                        }}>
                          <td style={{ textAlign: "center" }}>
                            <input
                              type="checkbox"
                              checked={selectedForPO.has(sale.id)}
                              onChange={() => toggleSelectForPO(sale.id)}
                              title={`Seleccionar venta #${sale.saleNumber}`}
                              style={{ width: 16, height: 16, cursor: "pointer", accentColor: "#2e7d32" }}
                            />
                          </td>
                          <td>
                            <strong>#{sale.saleNumber}</strong>
                            <div className="text-muted">{sale.saleDate}</div>
                          </td>
                          <td>{sale.customerName}</td>
                          <td style={{ fontSize: 11 }}>
                            {(sale.items && sale.items.length > 0) ? sale.items.map((it, i) => (
                              <div key={i} style={{ marginBottom: 4 }}>
                                <strong>{it.productCode}</strong> {it.productName}
                                {it.colorName && <span className="text-muted"> · {it.colorName}</span>}
                                {it.size ? <span className="font-weight-bold"> · Talla {it.size}</span> : null}
                                <span className="text-primary font-weight-bold"> x{it.quantity || 1}</span>
                                {renderSaleLineStock(saleLineInfo(sale, it, i))}
                              </div>
                            )) : (
                              <div>
                                <strong>{sale.productCode}</strong> {sale.productName}
                                {sale.colorName && <span className="text-muted"> · {sale.colorName}</span>}
                                {sale.size ? <span className="font-weight-bold"> · Talla {sale.size}</span> : null}
                                <span className="text-primary font-weight-bold"> x{sale.quantity || 1}</span>
                                {renderSaleLineStock(saleLineInfo(sale, null, 0))}
                              </div>
                            )}
                          </td>
                          <td>
                            {(sale.items || []).length > 0 && (
                              <button type="button" className="ol-btn sm" style={{ float: "right", marginLeft: 8 }}
                                onClick={() => openResolveMixedModal(sale)} disabled={resolveLoading}
                                title="Elegir por producto si sale de bodega o se manda a producción">
                                Revisar
                              </button>
                            )}
                            {saleIsPartial(sale) ? (
                              <div>
                                <Badge color="warning">Mixto</Badge>
                                <div className="text-muted" style={{ fontSize: 11, marginBottom: 4 }}>
                                  Algunos items en stock, otros a OP
                                </div>
                              </div>
                            ) : saleHasBodegaStock(sale) ? (
                              <div>
                                <Badge color="success">Listo para despacho</Badge>
                                <div className="text-muted" style={{ fontSize: 11 }}>
                                  {(() => {
                                    const src = saleInventorySource(sale);
                                    if (src === "DEVOLUCIONES") return "Stock en Devoluciones";
                                    if (src === "BODEGA_PT") return "Stock en Bodega PT";
                                    if (src === "MIXTO") return "Stock mixto (Devoluciones + PT)";
                                    return "Stock disponible";
                                  })()}
                                </div>
                              </div>
                            ) : saleNeedsProduction(sale) ? (
                              <div>
                                <Badge color="primary">Crear OP</Badge>
                                <div className="text-muted" style={{ fontSize: 11 }}>Sin stock PT / Devoluciones</div>
                              </div>
                            ) : (
                              <Badge color="secondary">Revisar</Badge>
                            )}
                          </td>
                          <td style={{ fontSize: 11, verticalAlign: "top" }}>
                            {saleIsPartial(sale) || saleHasBodegaStock(sale) ? (
                              <span className="text-muted">—</span>
                            ) : saleNeedsProduction(sale) ? (
                              <div>
                                {saleLeatherOkForOpl(sale) ? (
                                  <Badge color="success">Cuero OK</Badge>
                                ) : (
                                  <Badge color="danger">Cuero / config</Badge>
                                )}
                                {saleLeatherSummaryLines(sale).length > 0 && (
                                  <ul className="pl-3 mb-0 mt-1 text-muted" style={{ fontSize: 10 }}>
                                    {saleLeatherSummaryLines(sale).map((ln, i) => (
                                      <li key={i}>{ln}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                          <td className="text-right">
                            <strong>{formatQ(sale.totalAmount)}</strong>
                            <div className="text-muted" style={{ fontSize: 11 }}>
                              {getSimplePaymentLabel(sale.paymentMethodDisplay || sale.paymentMethod)}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </>
              )}
            </CardBody>
          </Card>
        </TabPane>
      </TabContent>

      <OrderHistoryModal target={historyTarget} onClose={() => setHistoryTarget(null)} />

      {/* ═══ MODAL FORMULARIO ═══ */}
      <Modal isOpen={showForm} toggle={() => setShowForm(false)} size="lg" modalClassName="online-sale-form-modal">
        <ModalHeader toggle={() => setShowForm(false)}>
          {editingId ? "Editar Venta" : "Nueva Venta Online"}
        </ModalHeader>
        <ModalBody>
          {(editLocks.items || editLocks.nit) && (
            <Alert color="warning" className="py-2" style={{ fontSize: 13 }}>
              {[...new Set([editLocks.items, editLocks.date, editLocks.nit].filter(Boolean))].join(" ")}
              {" "}Por eso {[
                editLocks.items && "los productos",
                editLocks.date && "la fecha",
                editLocks.nit && "el NIT",
              ].filter(Boolean).join(", ")} no se pueden cambiar.
            </Alert>
          )}
          <Row>
            <Col md="6">
              <FormGroup>
                <Label className="font-weight-bold">Vendedor *</Label>
                <Input type="select" value={formData.salesperson}
                  onChange={e => setFormData(prev => ({ ...prev, salesperson: e.target.value }))}>
                  {SALESPERSONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Input>
              </FormGroup>
            </Col>
            <Col md="3">
              <FormGroup>
                <Label className="font-weight-bold">Fecha</Label>
                <Input type="date" value={formData.saleDate} disabled={Boolean(editLocks.date)}
                  title={editLocks.date || undefined}
                  onChange={e => setFormData(prev => ({ ...prev, saleDate: e.target.value }))} />
              </FormGroup>
            </Col>
            <Col md="3">
              <FormGroup>
                <Label className="font-weight-bold">Red Social</Label>
                <Input type="select" value={formData.socialNetwork}
                  onChange={e => setFormData(prev => ({ ...prev, socialNetwork: e.target.value }))}>
                  {SOCIAL_NETWORKS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Input>
              </FormGroup>
            </Col>
          </Row>

          <hr />
          <h6 className="text-muted mb-3">DATOS DEL CLIENTE</h6>
          <Row>
            <Col md="6">
              <FormGroup>
                <Label>Nombre *</Label>
                <Input value={formData.customerName}
                  onChange={e => setFormData(prev => ({ ...prev, customerName: e.target.value }))}
                  placeholder="Nombre del cliente" />
              </FormGroup>
            </Col>
            <Col md="6">
              <FormGroup>
                <Label>Dirección</Label>
                <Input value={formData.address}
                  onChange={e => setFormData(prev => ({ ...prev, address: e.target.value }))}
                  placeholder="Dirección de envío" />
              </FormGroup>
            </Col>
          </Row>
          <Row>
            <Col md="3">
              <FormGroup>
                <Label>Teléfono</Label>
                <Input value={formData.phone}
                  onChange={e => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                  placeholder="Número de teléfono" />
              </FormGroup>
            </Col>
            <Col md="3">
              <FormGroup>
                <Label>Teléfono 2</Label>
                <Input value={formData.phone2}
                  onChange={e => setFormData(prev => ({ ...prev, phone2: e.target.value }))}
                  placeholder="Segundo número" />
              </FormGroup>
            </Col>
            <Col md="3">
              <FormGroup>
                <Label>Correo Electrónico</Label>
                <Input type="email" value={formData.email}
                  onChange={e => setFormData(prev => ({ ...prev, email: e.target.value }))}
                  placeholder="email@ejemplo.com" />
              </FormGroup>
            </Col>
            <Col md="3">
              <FormGroup>
                <Label>Factura (NIT / CF)</Label>
                <Input value={formData.invoiceTaxId} disabled={Boolean(editLocks.nit)}
                  title={editLocks.nit || undefined}
                  onChange={e => setFormData(prev => ({ ...prev, invoiceTaxId: e.target.value }))}
                  placeholder="NIT o CF" />
              </FormGroup>
            </Col>
          </Row>

          <hr />
          <fieldset disabled={Boolean(editLocks.items)} title={editLocks.items || undefined}
            style={{ border: 0, padding: 0, margin: 0, minWidth: 0, opacity: editLocks.items ? 0.7 : 1 }}>
          <h6 className="text-muted mb-2">
            PRODUCTOS
            <Button color="success" size="sm" className="ml-2" onClick={addItem}
              style={{ padding: "2px 8px", fontSize: 11 }}>
              + Agregar producto
            </Button>
          </h6>
          {(formData.items || []).map((item, idx) => (
            <div key={idx} style={{
              border: "1px solid #e0e0e0", borderRadius: 6, padding: "10px 12px",
              marginBottom: 8, background: idx % 2 === 0 ? "#fafafa" : "#fff"
            }}>
              <Row className="align-items-end">
                <Col md="8">
                  <FormGroup className="mb-1">
                    <Label style={{ fontSize: 11 }}>Producto *</Label>
                    <ProductSelector products={products} value={item.productId}
                      onChange={(p) => handleItemProductSelect(idx, p)} />
                  </FormGroup>
                </Col>
                <Col md="4">
                  <FormGroup className="mb-1">
                    <Label style={{ fontSize: 11 }}>Color</Label>
                    <ColorSelector colors={colors} value={item.colorId}
                      onChange={(c) => handleItemColorSelect(idx, c)} />
                  </FormGroup>
                </Col>
              </Row>
              <Row className="align-items-end mt-1">
                <Col md="2">
                  <FormGroup className="mb-1">
                    <Label style={{ fontSize: 11 }}>Talla</Label>
                    <Input bsSize="sm" value={item.size}
                      onChange={e => updateItem(idx, "size", e.target.value)}
                      placeholder="M, L..." />
                  </FormGroup>
                </Col>
                <Col md="2">
                  <FormGroup className="mb-1">
                    <Label style={{ fontSize: 11 }}>Cant.</Label>
                    <Input bsSize="sm" type="number" min="1" value={item.quantity}
                      onChange={e => updateItem(idx, "quantity", e.target.value)} />
                  </FormGroup>
                </Col>
                <Col md="3">
                  <FormGroup className="mb-1">
                    <Label style={{ fontSize: 11 }}>P. Unit. (Q)</Label>
                    <Input bsSize="sm" type="number" step="0.01" value={item.unitPrice}
                      onChange={e => updateItem(idx, "unitPrice", e.target.value)}
                      placeholder="Auto" />
                  </FormGroup>
                </Col>
                <Col md="3">
                  <FormGroup className="mb-1">
                    <Label style={{ fontSize: 11 }}>Subtotal</Label>
                    <div style={{ fontWeight: 600, fontSize: 13, minHeight: 31, display: "flex", alignItems: "center" }}>
                      {formatQ((parseFloat(item.unitPrice) || 0) * (parseInt(item.quantity) || 1))}
                    </div>
                  </FormGroup>
                </Col>
                <Col md="2" className="text-right">
                  {formData.items.length > 1 && (
                    <Button color="danger" size="sm" className="btn-icon btn-round"
                      onClick={() => removeItem(idx)}
                      style={{ padding: "2px 6px", marginBottom: 8 }}>
                      <i className="nc-icon nc-simple-remove" />
                    </Button>
                  )}
                </Col>
              </Row>
            </div>
          ))}
          </fieldset>
          <Row className="mt-2">
            <Col md="4">
              <div style={{ fontSize: 13 }}>
                <strong>{formData.items.length}</strong> producto(s)
              </div>
            </Col>
            <Col md="4" className="text-center">
              <div style={{ fontSize: 14, fontWeight: 600, color: "#2e7d32" }}>
                Neto: {formatQ(computedNet)}
              </div>
            </Col>
            <Col md="4" className="text-right">
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                Total: {formatQ(computedTotal)} <small style={{ color: "#999" }}>(+envío Q{computedShipping})</small>
              </div>
            </Col>
          </Row>

          {(onlinePromos.length > 0 || formData.promotionName) && (
            <div style={{ border: "1px dashed #c9a227", borderRadius: 6, padding: "10px 12px", marginTop: 10, background: "#fffbea" }}>
              <Row className="align-items-end">
                <Col md="5">
                  <FormGroup className="mb-1">
                    <Label style={{ fontSize: 11 }}>Promoción</Label>
                    <Input bsSize="sm" type="select" value={promoChoice} disabled={promoBusy}
                      onChange={(e) => setPromoChoice(e.target.value)}>
                      <option value="AUTO">La que dé más descuento</option>
                      {onlinePromos.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Input>
                  </FormGroup>
                </Col>
                <Col md="7" className="mb-1">
                  <Button color="warning" size="sm" disabled={promoBusy || onlinePromos.length === 0} onClick={applyPromotion}>
                    {promoBusy ? "Calculando…" : "Aplicar promoción"}
                  </Button>{" "}
                  {formData.promotionName && (
                    <Button color="secondary" outline size="sm" disabled={promoBusy} onClick={removePromotion}>Quitar</Button>
                  )}
                </Col>
              </Row>
              <div style={{ fontSize: 12, color: "#6b5b00" }}>
                {formData.promotionName
                  ? <>Con <strong>{formData.promotionName}</strong>{formData.promotionDiscount != null ? ` (−Q${Number(formData.promotionDiscount).toFixed(2)})` : ""}. Si cambias productos, cantidades o la forma de pago, vuelve a aplicarla.</>
                  : "Las promociones de Kioscos marcadas «Venta en línea». Se calculan sobre el precio normal."}
                {promoMsg && <div style={{ marginTop: 4 }}>{promoMsg}</div>}
              </div>
            </div>
          )}

          <hr />
          <h6 className="text-muted mb-3">PAGO Y ENVÍO</h6>
          <Row>
            <Col md="4">
              <FormGroup>
                <Label>Forma de Pago *</Label>
                <Input type="select" value={formData.paymentMethod}
                  onChange={e => setFormData(prev => ({ ...prev, paymentMethod: e.target.value }))}>
                  {PAYMENT_METHODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                </Input>
              </FormGroup>
            </Col>
            <Col md="2">
              <FormGroup>
                <Label>Costo Envío</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formData.shippingCost ?? ""}
                  onChange={e => setFormData(prev => ({ ...prev, shippingCost: e.target.value }))}
                  placeholder={`Sugerido: Q ${computedShipping}.00`}
                />
                <div className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                  Sugerido segun pago: Q {computedShipping}.00
                </div>
              </FormGroup>
            </Col>
            <Col md="3">
              <FormGroup>
                <Label>Transporte</Label>
                <Input type="select" value={formData.shippingCarrier}
                  onChange={e => setFormData(prev => ({ ...prev, shippingCarrier: e.target.value }))}>
                  {SHIPPING_CARRIERS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                </Input>
              </FormGroup>
            </Col>
            <Col md="3">
              <FormGroup>
                <Label>Empaque</Label>
                <div className="mt-2">
                  <Label check style={{ cursor: "pointer" }}>
                    <Input type="checkbox" checked={formData.packaging}
                      onChange={e => setFormData(prev => ({ ...prev, packaging: e.target.checked }))} />
                    {" "}Sí, con empaque
                  </Label>
                </div>
              </FormGroup>
            </Col>
          </Row>

          <Row>
            <Col md="4">
              <FormGroup>
                <Label>Autorización</Label>
                <Input value={formData.paymentAuthorization}
                  onChange={e => setFormData(prev => ({ ...prev, paymentAuthorization: e.target.value }))}
                  placeholder="No. autorización" />
              </FormGroup>
            </Col>
            <Col md="4">
              <FormGroup>
                <Label>No. de Guía</Label>
                <Input value={formData.guideNumber}
                  onChange={e => setFormData(prev => ({ ...prev, guideNumber: e.target.value }))}
                  placeholder="Número de guía de envío" />
              </FormGroup>
            </Col>
            <Col md="4">
              <FormGroup>
                <Label>Estado</Label>
                <div className="pt-2">
                  <Badge color="warning">Pendiente (automático)</Badge>
                </div>
              </FormGroup>
            </Col>
          </Row>
          <Row>
            <Col md="12">
              <FormGroup>
                <Label>Observaciones</Label>
                <Input type="textarea" rows="2" value={formData.observations}
                  onChange={e => setFormData(prev => ({ ...prev, observations: e.target.value }))}
                  placeholder="Notas adicionales..." />
              </FormGroup>
            </Col>
          </Row>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => setShowForm(false)}>Cancelar</Button>
          <Button color="primary" onClick={handleSave} disabled={loading}>
            {loading ? <Spinner size="sm" /> : (editingId ? "Actualizar" : "Guardar Venta")}
          </Button>
        </ModalFooter>
      </Modal>

      {/* ─── Modal Import CSV ─────────────────────────────────────── */}
      <Modal isOpen={showImportModal} toggle={() => { setShowImportModal(false); setImportPreview(null); }} size="xl">
        <ModalHeader toggle={() => { setShowImportModal(false); setImportPreview(null); }}>
          Importar Ventas desde CSV
        </ModalHeader>
        <ModalBody>
          {importPreview && (() => {
            const dates = [...new Set(importPreview.map(s => s.saleDate).filter(Boolean))].sort();
            const sellers = [...new Set(importPreview.map(s => s.salesperson).filter(Boolean))];
            const totalNet = importPreview.reduce((s, v) => s + (v.netAmount || 0), 0);
            return (
              <>
                <Alert color="info" style={{ fontSize: 13 }}>
                  <strong>{importPreview.length}</strong> ventas encontradas
                  {" | "}<strong>Fechas:</strong> {dates[0]} a {dates[dates.length - 1]}
                  {" | "}<strong>Vendedores:</strong> {sellers.join(", ")}
                  {" | "}<strong>Total neto:</strong> {formatQ(totalNet)}
                </Alert>
                <div style={{ maxHeight: 420, overflow: "auto", fontSize: 11 }}>
                  <Table size="sm" bordered hover>
                    <thead style={{ position: "sticky", top: 0, background: "#fff", zIndex: 1 }}>
                      <tr>
                        <th>#</th>
                        <th>Fecha</th>
                        <th>Nombre</th>
                        <th>Producto(s)</th>
                        <th>Color</th>
                        <th>Total</th>
                        <th>Envío</th>
                        <th>Neto</th>
                        <th>F. Pago</th>
                        <th>Transporte</th>
                        <th>Vendedor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.map((s, i) => (
                        <tr key={i}>
                          <td>{s.saleNumber}</td>
                          <td>{s.saleDate}</td>
                          <td style={{ maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                            title={s.customerName}>{s.customerName}</td>
                          <td>{s.items?.map(it => it.productName).join(", ")}</td>
                          <td>{s.items?.map(it => it.colorName).filter(Boolean).join(", ")}</td>
                          <td className="text-right">{formatQ(s.totalAmount)}</td>
                          <td className="text-right">{formatQ(s.shippingCost)}</td>
                          <td className="text-right">{formatQ(s.netAmount)}</td>
                          <td>{PAYMENT_METHODS.find(p => p.value === s.paymentMethod)?.label || s.paymentMethod || "—"}</td>
                          <td><CarrierChip carrier={s.shippingCarrier} /></td>
                          <td>{s.salesperson || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              </>
            );
          })()}
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => { setShowImportModal(false); setImportPreview(null); }}>
            Cancelar
          </Button>
          <Button color="success" onClick={handleImportCSV} disabled={importingCSV}>
            {importingCSV ? <><Spinner size="sm" /> Importando...</>
              : <>Importar {importPreview?.length || 0} ventas</>}
          </Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL REGISTRO DE ENVIO ═══ */}
      <Modal isOpen={showShipmentModal} toggle={() => setShowShipmentModal(false)}>
        <ModalHeader toggle={() => setShowShipmentModal(false)}>
          🚚 Preparar envío (antes de producción / bodega)
        </ModalHeader>
        <ModalBody>
          {shipmentSale && (
            <Alert color="light">
              <div><strong>Pedido:</strong> #{shipmentSale.saleNumber || shipmentSale.id}</div>
              <div><strong>Cliente:</strong> {shipmentSale.customerName || "—"}</div>
              <div><strong>Total:</strong> {formatQ(shipmentSale.totalAmount)}</div>
            </Alert>
          )}
          <FormGroup>
            <Label>Transporte *</Label>
            <Input type="select" value={shipmentForm.shippingCarrier}
              onChange={e => setShipmentForm(prev => ({ ...prev, shippingCarrier: e.target.value }))}
              onBlur={autoSaveShipmentPrep}>
              {SHIPPING_CARRIERS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Input>
          </FormGroup>
          <FormGroup>
            <Label>No. Guía (paquetería)</Label>
            <Input value={shipmentForm.guideNumber}
              onChange={e => setShipmentForm(prev => ({ ...prev, guideNumber: e.target.value }))}
              onBlur={autoSaveShipmentPrep}
              placeholder="Opcional si aún no la tienen; con transporte igual se asigna ENVL" />
          </FormGroup>
          <FormGroup className="mb-0">
            <Label>Observaciones</Label>
            <Input type="textarea" rows={3} value={shipmentForm.observations}
              onChange={e => setShipmentForm(prev => ({ ...prev, observations: e.target.value }))}
              onBlur={autoSaveShipmentPrep}
              placeholder="Notas del envío..." />
          </FormGroup>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => setShowShipmentModal(false)}>Cerrar</Button>
          <Button
            color="info"
            onClick={() => shipmentSale && downloadShipmentPdf(shipmentSale)}
            disabled={!shipmentSale}
          >
            Descargar PDF
          </Button>
          <Button
            color="default"
            onClick={() => shipmentSale && void printShipmentDocument(shipmentSale)}
            disabled={!shipmentSale}
          >
            Imprimir
          </Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL CAMBIO ═══ */}
      <Modal isOpen={showExchangeModal} toggle={() => setShowExchangeModal(false)} size="lg">
        <ModalHeader toggle={() => setShowExchangeModal(false)}>
          🔁 Registrar CAMBIO (Q0)
        </ModalHeader>
        <ModalBody>
          {exchangeOriginalSale && (
            <Alert color="light">
              <div><strong>Pedido:</strong> #{exchangeOriginalSale.saleNumber || exchangeOriginalSale.id}</div>
              <div><strong>Cliente:</strong> {exchangeOriginalSale.customerName || "—"}</div>
              <div><strong>Envío relacionado:</strong> {exchangeOriginalSale.shipmentNumber || "—"}</div>
              <div className="mt-2 text-muted" style={{ fontSize: 12 }}>
                {exchangeTargetMode === "EXISTING"
                  ? <>Los productos se agregan al envío elegido a <strong>Q0</strong>, sin crear un ENVL nuevo.</>
                  : <>El cambio se crea como un nuevo envío con monto <strong>Q0</strong> y con un <strong>ENVL nuevo</strong>.</>}
              </div>
            </Alert>
          )}

          <FormGroup tag="fieldset" className="mb-3" disabled={Boolean(exchangeCreatedSale)}>
            <Label className="d-block">Envío del cambio</Label>
            <FormGroup check inline>
              <Label check>
                <Input
                  type="radio"
                  name="exchangeTargetMode"
                  checked={exchangeTargetMode === "NEW"}
                  onChange={() => {
                    setExchangeTargetMode("NEW");
                    setExchangeTargetSale(null);
                    // «Ya va en el envío destino» solo existe con envío existente
                    setExchangeItems(prev => prev.map(p => p.replaceMode === "NOLINE" ? { ...p, ...EMPTY_EXCHANGE_REPLACEMENT } : p));
                  }}
                />{" "}
                Envío nuevo
              </Label>
            </FormGroup>
            <FormGroup check inline>
              <Label check>
                <Input
                  type="radio"
                  name="exchangeTargetMode"
                  checked={exchangeTargetMode === "EXISTING"}
                  onChange={() => setExchangeTargetMode("EXISTING")}
                />{" "}
                Agregar a un envío existente
              </Label>
            </FormGroup>
          </FormGroup>

          {exchangeTargetMode === "EXISTING" && !exchangeCreatedSale && (
            <div className="mb-3">
              {exchangeTargetSale ? (
                <div
                  style={{
                    background: "#E8F4F8",
                    border: "1px solid #9FD3E3",
                    borderRadius: 6,
                    color: "#1F2D3D",
                    padding: "10px 14px",
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#0A4C60", textTransform: "uppercase" }}>
                    Envío seleccionado
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>
                    {exchangeTargetSale.shipmentNumber}{" "}
                    {getExchangeStatusChip(exchangeTargetSale.status)}
                  </div>
                  <div>
                    Pedido #{exchangeTargetSale.saleNumber || exchangeTargetSale.id}
                    {" · "}{exchangeTargetSale.customerName || "—"}
                    {" · "}{exchangeTargetSale.saleDate || "—"}
                  </div>
                  {["ENVIADO", "ENTREGADO"].includes(exchangeTargetSale.status) && (
                    <div style={{ marginTop: 4, fontSize: 12, color: "#6B4A00" }}>
                      Este envío ya salió: el cambio solo se registra en él (no se vuelve a despachar
                      ni se descuenta inventario de Bodega PT).
                    </div>
                  )}
                  <Button color="link" size="sm" className="p-0 mt-1" onClick={() => setExchangeTargetSale(null)}>
                    Cambiar envío
                  </Button>
                </div>
              ) : (
                <>
                  <Input
                    value={exchangeShipmentQuery}
                    onChange={(e) => setExchangeShipmentQuery(e.target.value)}
                    placeholder="Buscar por ENVL, cliente o No. de pedido..."
                    autoFocus
                  />
                  <div
                    style={{
                      maxHeight: 240,
                      overflowY: "auto",
                      border: "1px solid #D5D9DE",
                      borderRadius: 6,
                      background: "#fff",
                      color: "#1F2D3D",
                    }}
                    className="mt-2"
                  >
                    {exchangeShipmentLoading ? (
                      <div style={{ padding: 12, color: "#4A5568" }}><Spinner size="sm" /> Buscando...</div>
                    ) : exchangeShipmentResults.length === 0 ? (
                      <div style={{ padding: 12, color: "#4A5568" }}>No se encontraron envíos.</div>
                    ) : (
                      <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
                        <thead>
                          <tr style={{ background: "#F1F4F7", position: "sticky", top: 0 }}>
                            {["ENVL", "Pedido", "Cliente", "Fecha", "Estado"].map((h) => (
                              <th
                                key={h}
                                style={{
                                  padding: "6px 10px",
                                  color: "#2B3138",
                                  fontSize: 11,
                                  textTransform: "uppercase",
                                  letterSpacing: 0.3,
                                  borderBottom: "1px solid #D5D9DE",
                                  textAlign: "left",
                                }}
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {exchangeShipmentResults.map((s) => {
                            const blocked = EXCHANGE_TARGET_BLOCKED_STATUSES.includes(s.status);
                            return (
                              <tr
                                key={s.id}
                                className="exchange-shipment-row"
                                style={{
                                  cursor: blocked ? "not-allowed" : "pointer",
                                  color: blocked ? "#7B8794" : "#1F2D3D",
                                  borderBottom: "1px solid #EBEEF1",
                                }}
                                title={blocked
                                  ? `No se puede elegir: el envío está ${s.status}`
                                  : "Clic para seleccionar este envío"}
                                onClick={() => { if (!blocked) setExchangeTargetSale(s); }}
                                onMouseEnter={(e) => { if (!blocked) e.currentTarget.style.background = "#E8F4F8"; }}
                                onMouseLeave={(e) => { e.currentTarget.style.background = ""; }}
                              >
                                <td style={{ padding: "6px 10px", fontWeight: 700 }}>{s.shipmentNumber}</td>
                                <td style={{ padding: "6px 10px" }}>#{s.saleNumber || s.id}</td>
                                <td style={{ padding: "6px 10px" }}>{s.customerName || "—"}</td>
                                <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>{s.saleDate || "—"}</td>
                                <td style={{ padding: "6px 10px" }}>{getExchangeStatusChip(s.status)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          <Row className="mb-3">
            <Col md="4">
              <Label>Transporte</Label>
              <Input type="select" value={exchangeForm.shippingCarrier}
                onChange={(e) => setExchangeForm(prev => ({ ...prev, shippingCarrier: e.target.value }))}>
                {SHIPPING_CARRIERS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </Input>
            </Col>
            <Col md="4">
              <Label>No. Guía (opcional)</Label>
              <Input value={exchangeForm.guideNumber}
                onChange={(e) => setExchangeForm(prev => ({ ...prev, guideNumber: e.target.value }))}
                placeholder="Guía del cambio (si aplica)" />
            </Col>
            <Col md="4">
              <Label>Observaciones</Label>
              <Input value={exchangeForm.observations}
                onChange={(e) => setExchangeForm(prev => ({ ...prev, observations: e.target.value }))}
                placeholder="Notas del cambio..." />
            </Col>
          </Row>

          <FormGroup tag="fieldset" className="mb-3" disabled={Boolean(exchangeCreatedSale)}>
            <Label className="d-block">¿El producto que devuelve el cliente ya está en bodega?</Label>
            {[
              ["NO", "No, aún no llega (queda por recibir)"],
              ["BUENO", "Sí, en buen estado"],
              ["DAÑADO", "Sí, dañado o usado"],
            ].map(([value, label]) => (
              <FormGroup check inline key={value}>
                <Label check>
                  <Input type="radio" name="exchangeProductIn" checked={exchangeProductIn === value}
                    onChange={() => setExchangeProductIn(value)} />{" "}
                  {label}
                </Label>
              </FormGroup>
            ))}
            <div className="text-muted" style={{ fontSize: 12 }}>
              {exchangeProductIn === "NO"
                ? "No entra a inventario. Cuando llegue, recíbalo en «Cambios y devoluciones» → «Por recibir»."
                : exchangeProductIn === "BUENO"
                ? "Entra ahora mismo a Devoluciones."
                : "Entra ahora mismo a Devoluciones no aptas; no se vuelve a despachar."}
            </div>
          </FormGroup>

          <h6 className="mb-2">Items a reenviar</h6>
          <p className="text-muted" style={{ fontSize: 12 }}>
            En «Se envía» elija si va el mismo artículo
            o uno distinto (otro producto, color o talla). Si el envío destino ya lleva el producto que se
            manda (p. ej. la venta nueva), elija «Ya va en el envío destino» e indique cuál es: el cambio queda
            registrado con ambos productos, pero no se agrega ninguna línea al envío.
          </p>
          {exchangeItems.length === 0 ? (
            <Alert color="warning">No se encontraron items para el cambio.</Alert>
          ) : (
            <Table bordered size="sm">
              <thead className="text-primary">
                <tr>
                  <th style={{ width: 50 }}>OK</th>
                  <th style={{ width: 90 }}>Devuelve</th>
                  <th>Producto</th>
                  <th style={{ width: 130 }}>Color / Talla</th>
                  <th style={{ width: 90 }}>Cantidad</th>
                  <th style={{ width: 160 }}>Se envía</th>
                </tr>
              </thead>
              <tbody>
                {exchangeItems.map((it) => {
                  const patchItem = (patch) =>
                    setExchangeItems(prev => prev.map(p => p.key === it.key ? { ...p, ...patch } : p));
                  const other = it.replaceMode === "OTHER" || it.replaceMode === "NOLINE";
                  const alreadyInShipment = it.replaceMode === "NOLINE";
                  return (
                    <React.Fragment key={it.key}>
                      <tr>
                        <td className="text-center">
                          <Input
                            type="checkbox"
                            checked={Boolean(it.selected)}
                            onChange={(e) => patchItem({ selected: e.target.checked })}
                          />
                        </td>
                        <td><strong>{it.productCode || "—"}</strong></td>
                        <td>{it.productName || "—"}</td>
                        <td>{[it.colorName, it.size].filter(Boolean).join(" / ") || "—"}</td>
                        <td>
                          <Input
                            type="number"
                            min={1}
                            max={it.maxQuantity || 1}
                            value={it.quantity}
                            onChange={(e) => {
                              const next = parseInt(e.target.value, 10);
                              const max = it.maxQuantity || 1;
                              patchItem({ quantity: Number.isFinite(next) ? Math.min(Math.max(next, 1), max) : 1 });
                            }}
                          />
                        </td>
                        <td>
                          <Input
                            type="select"
                            bsSize="sm"
                            style={{ minWidth: 130 }}
                            value={it.replaceMode || "SAME"}
                            disabled={Boolean(exchangeCreatedSale)}
                            onChange={(e) => patchItem(
                              e.target.value === "OTHER"
                                ? { replaceMode: "OTHER" }
                                : e.target.value === "NOLINE"
                                  ? { replaceMode: "NOLINE" }
                                  : { ...EMPTY_EXCHANGE_REPLACEMENT }
                            )}
                          >
                            <option value="SAME">Mismo artículo</option>
                            <option value="OTHER">Otro artículo</option>
                            {exchangeTargetMode === "EXISTING" && (
                              <option value="NOLINE">Ya va en el envío destino</option>
                            )}
                          </Input>
                        </td>
                      </tr>
                      {other && (
                        <tr style={{ background: "#f4f9fb" }}>
                          <td />
                          <td colSpan={5}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "#0A4C60", marginBottom: 4 }}>
                              {alreadyInShipment
                                ? `Producto que se envió a cambio de ${it.productCode || "esta línea"} (ya va en el envío destino, no se agrega al envío):`
                                : `Se enviará en lugar de ${it.productCode || "esta línea"}:`}
                            </div>
                            <Row className="align-items-end">
                              <Col md="6">
                                <Label style={{ fontSize: 11 }}>Producto *</Label>
                                <ProductSelector
                                  products={products}
                                  value={it.replProductId}
                                  onChange={(p) => patchItem({ replProductId: p.id })}
                                />
                              </Col>
                              <Col md="4">
                                <Label style={{ fontSize: 11 }}>Color</Label>
                                <ColorSelector
                                  colors={colors}
                                  value={it.replColorId}
                                  onChange={(c) => patchItem({ replColorId: c.id })}
                                />
                              </Col>
                              <Col md="2">
                                <Label style={{ fontSize: 11 }}>Talla</Label>
                                <Input
                                  bsSize="sm"
                                  value={it.replSize || ""}
                                  onChange={(e) => patchItem({ replSize: e.target.value })}
                                  placeholder="M, L..."
                                />
                              </Col>
                            </Row>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </Table>
          )}

          {exchangeCreatedSale && (
            <Alert color="success" className="mt-3">
              {exchangeRegisteredOnly ? "CAMBIO registrado. " : exchangeAddedToExisting ? "CAMBIO agregado al envío existente. " : "CAMBIO creado. "}
              ENVL: <strong>{exchangeCreatedSale.shipmentNumber || "—"}</strong>
              <div className="mt-1">
                {exchangeProductIn === "NO"
                  ? "El producto del cliente quedó por recibir; no está en inventario. "
                  : "El producto del cliente ya entró a bodega. "}
                {exchangeRegisteredOnly
                  ? "El cambio quedó registrado con el producto enviado; al envío no se le agregó ninguna línea."
                  : exchangeAddedToExisting
                  ? "Los productos del cambio se agregaron al envío a Q0."
                  : "El envío nuevo queda en Q0."}
              </div>
              {!exchangeAddedToExisting && (
                <div className="mt-2">
                  <Button color="info" size="sm" onClick={() => void downloadExchangePdf(exchangeCreatedSale)}>
                    Descargar PDF
                  </Button>{" "}
                  <Button color="default" size="sm" onClick={() => printExchangeDocument(exchangeCreatedSale)}>
                    Imprimir
                  </Button>
                </div>
              )}
            </Alert>
          )}
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => setShowExchangeModal(false)}>Cerrar</Button>
          <Button color="primary" onClick={handleCreateExchange}
            disabled={creatingExchange || Boolean(exchangeCreatedSale) || (exchangeTargetMode === "EXISTING" && !exchangeTargetSale)}>
            {creatingExchange
              ? <><Spinner size="sm" /> Guardando...</>
              : (exchangeTargetMode === "EXISTING" ? "Agregar al envío" : "Crear CAMBIO")}
          </Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL: EL PRODUCTO DEL CAMBIO AÚN NO HA LLEGADO ═══ */}
      {undoReceptionEvent && (
        <ReceptionReasonModal
          title={undoReceptionEvent.receptionStatus === "NO_RECIBIDO" ? "Reabrir recepción" : "Aún no ha llegado"}
          text={undoReceptionEvent.receptionStatus === "NO_RECIBIDO"
            ? `El cambio ${undoReceptionEvent.exchangeShipmentNumber || undoReceptionEvent.id} vuelve a «Por recibir».`
            : `Se sacan de inventario las unidades del cambio ${undoReceptionEvent.exchangeShipmentNumber || undoReceptionEvent.id} y queda «Por recibir» hasta que lleguen.`}
          confirmLabel="Dejar por recibir"
          onClose={() => setUndoReceptionEvent(null)}
          onConfirm={async (reason) => {
            await undoReturnReception(undoReceptionEvent.id, reason);
            setUndoReceptionEvent(null);
            handleReceptionChanged("El cambio quedó por recibir.");
          }}
        />
      )}

      {/* ═══ MODAL DEVOLUCIÓN ═══ */}
      <Modal isOpen={showReturnModal} toggle={() => setShowReturnModal(false)}>
        <ModalHeader toggle={() => setShowReturnModal(false)}>
          🔄 Registrar Devolución
        </ModalHeader>
        <ModalBody>
          <p className="text-muted mb-3">
            Al marcar como devolución, los productos se ingresarán automáticamente al inventario de devoluciones.
          </p>
          <FormGroup>
            <Label>Razón de la devolución</Label>
            <Input type="textarea" rows={3} value={returnReason}
              onChange={e => setReturnReason(e.target.value)}
              placeholder="Ej: Cliente no le quedó la talla, producto dañado en transporte..." />
          </FormGroup>
          <FormGroup>
            <Label>Condición del producto</Label>
            <Input type="select" value={returnCondition} onChange={e => setReturnCondition(e.target.value)}>
              <option value="BUENO">Bueno (revendible)</option>
              <option value="DAÑADO">Dañado</option>
              <option value="USADO">Usado</option>
            </Input>
          </FormGroup>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => setShowReturnModal(false)}>Cancelar</Button>
          <Button color="dark" onClick={handleReturn}>Confirmar Devolución</Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL ANULACIÓN ═══ */}
      <Modal isOpen={showVoidModal} toggle={() => setShowVoidModal(false)} size="lg">
        <ModalHeader toggle={() => setShowVoidModal(false)}>
          ❌ Anular Venta{voidPreview && voidPreview.saleNumber ? ` #${voidPreview.saleNumber}` : ""}
        </ModalHeader>
        <ModalBody>
          {voidPreviewLoading && (
            <div className="text-muted mb-3"><Spinner size="sm" /> Revisando qué pasa con el producto…</div>
          )}
          {voidPreviewError && <Alert color="danger">{voidPreviewError}</Alert>}
          {voidPreview && !voidPreview.canVoid && (
            <Alert color="warning">{voidPreview.blockReason}</Alert>
          )}
          {voidPreview && voidPreview.canVoid && (
            <>
              <h6 className="mb-2">¿Qué pasa con el producto?</h6>
              <Table size="sm" bordered responsive className="mb-2">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th className="text-center">Cant.</th>
                    <th>Situación</th>
                    <th>Al anular</th>
                  </tr>
                </thead>
                <tbody>
                  {(voidPreview.lines || []).map((l, i) => {
                    const sit = VOID_SITUATIONS[l.situation] || { label: l.situation, color: "secondary" };
                    return (
                      <tr key={i}>
                        <td>
                          <div>{l.productCode ? `${l.productCode} · ` : ""}{l.productName || "—"}</div>
                          <small className="text-muted">
                            {[l.colorName, l.size ? `Talla ${l.size}` : null].filter(Boolean).join(" · ")}
                          </small>
                        </td>
                        <td className="text-center">{l.quantity}</td>
                        <td>
                          <Badge color={sit.color}>{sit.label}</Badge>
                          {l.source && <div><small className="text-muted">{l.source}</small></div>}
                        </td>
                        <td>
                          <small>
                            {l.returnsToWarehouse
                              ? <strong>Regresa a {voidDestination === "PT" ? "Bodega PT"
                                : voidDestination === "DEVOLUCIONES" ? "Devoluciones" : "la bodega que elija"}</strong>
                              : l.detail}
                          </small>
                          {l.returnsToWarehouse && <div><small className="text-muted">{l.detail}</small></div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              <p className="text-muted small mb-3">{voidPreview.summary}</p>

              {voidNeedsDestination && (
                <FormGroup tag="fieldset" className="mb-3">
                  <Label className="font-weight-bold">
                    ¿A qué bodega regresan las {voidPreview.unitsToReturn} pieza(s)?
                  </Label>
                  <FormGroup check>
                    <Label check>
                      <Input type="radio" name="voidDestination" checked={voidDestination === "PT"}
                        onChange={() => setVoidDestination("PT")} />{" "}
                      <strong>Bodega PT</strong> — el producto está bien y vuelve a estar disponible para vender.
                    </Label>
                  </FormGroup>
                  <FormGroup check>
                    <Label check>
                      <Input type="radio" name="voidDestination" checked={voidDestination === "DEVOLUCIONES"}
                        onChange={() => setVoidDestination("DEVOLUCIONES")} />{" "}
                      <strong>Devoluciones</strong> — queda aparte para revisarlo.
                    </Label>
                  </FormGroup>
                </FormGroup>
              )}
            </>
          )}
          <FormGroup>
            <Label>Razón de la anulación</Label>
            <Input type="textarea" rows={3} value={voidReason}
              onChange={e => setVoidReason(e.target.value)}
              placeholder="Ej: Cliente canceló el pedido, error en la orden..." />
          </FormGroup>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => setShowVoidModal(false)}>Cancelar</Button>
          <Button color="danger" onClick={handleVoid} disabled={!canConfirmVoid}
            title={voidNeedsDestination && !voidDestination ? "Elija a qué bodega regresa el producto" : undefined}>
            {voidSubmitting ? <Spinner size="sm" /> : "Confirmar Anulación"}
          </Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL ANULAR ENVÍO ═══ */}
      <Modal isOpen={showCancelDispatchModal} toggle={() => setShowCancelDispatchModal(false)}>
        <ModalHeader toggle={() => setShowCancelDispatchModal(false)}>
          Anular envío
        </ModalHeader>
        <ModalBody>
          <p className="text-muted mb-3">
            Se anula el despacho (estado ENVIADO). El stock regresa a <strong>bodega de devoluciones</strong>
            y la venta queda lista para volver a despachar (OPL o directo).
          </p>
          <FormGroup>
            <Label>Razón</Label>
            <Input type="textarea" rows={3} value={cancelDispatchReason}
              onChange={e => setCancelDispatchReason(e.target.value)}
              placeholder="Ej: Guía incorrecta, se despachó por error..." />
          </FormGroup>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => setShowCancelDispatchModal(false)}>Cancelar</Button>
          <Button color="warning" onClick={handleCancelDispatch}>Confirmar anulación de envío</Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL RESULTADO FULFILLMENT ═══ */}
      <Modal isOpen={showFulfillmentModal} toggle={() => setShowFulfillmentModal(false)} size="lg">
        <ModalHeader toggle={() => setShowFulfillmentModal(false)}>
          📦 Resultado del Procesamiento — Bodega PT / Devoluciones
        </ModalHeader>
        <ModalBody>
          {fulfillmentResult && (
            <>
              {!fulfillmentResult.bodegaPtFound && (
                <Alert color="warning" className="mb-3">
                  ⚠ No se encontró la ubicación <strong>BODEGA_PT</strong> o <strong>Bodega Devoluciones</strong> configurada en el sistema.
                  Todas las ventas fueron enviadas a producción.
                </Alert>
              )}

              {/* Ventas despachadas desde inventario */}
              {(fulfillmentResult.fulfilledFromInventory || []).length > 0 && (
                <div className="mb-4">
                  <h6 className="text-success font-weight-bold mb-2">
                    ✅ Despachadas desde Inventario ({fulfillmentResult.fulfilledCount})
                  </h6>
                  <p className="text-muted mb-2" style={{ fontSize: 12 }}>
                    Estas ventas tenían stock disponible en Bodega PT / Devoluciones. El inventario fue descontado y las ventas
                    pasaron a estado <strong>PRODUCIDO</strong> — listas para enviar.
                  </p>
                  <Table size="sm" bordered responsive>
                    <thead style={{ backgroundColor: "#d4edda" }}>
                      <tr>
                        <th># Venta</th>
                        <th>Cliente</th>
                        <th>N° envío</th>
                        <th>Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fulfillmentResult.fulfilledFromInventory.map((f, i) => (
                        <tr key={i}>
                          <td><Badge color="success">{f.saleNumber}</Badge></td>
                          <td>{f.customerName}</td>
                          <td>
                            {f.shipmentNumber ? (
                              <Badge color="primary">{f.shipmentNumber}</Badge>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                          <td><small className="text-muted">{f.message}</small></td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}

              {/* Órdenes de producción creadas */}
              {(fulfillmentResult.productionOrdersCreated || []).length > 0 && (
                <div className="mb-3">
                  <h6 className="text-primary font-weight-bold mb-2">
                    🏭 Órdenes de Producción Creadas ({fulfillmentResult.productionCount})
                  </h6>
                  <p className="text-muted mb-2" style={{ fontSize: 12 }}>
                    Estas ventas no tenían stock suficiente en Bodega PT / Devoluciones.
                    Se generaron órdenes de producción y tareas para su fabricación.
                  </p>
                  <Table size="sm" bordered responsive>
                    <thead style={{ backgroundColor: "#cce5ff" }}>
                      <tr>
                        <th>Código OP</th>
                        <th>Cliente</th>
                        <th>Ventas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fulfillmentResult.productionOrdersCreated.map((p, i) => (
                        <tr key={i}>
                          <td><Badge color="primary">{p.productionOrderCode}</Badge></td>
                          <td>{p.customerName}</td>
                          <td>{p.salesCount} venta(s)</td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                  {fulfillmentResult.tasksError && (
                    <Alert color="warning" className="mt-2 mb-0">
                      <small>⚠ Atención en generación de tareas: {fulfillmentResult.tasksError}</small>
                    </Alert>
                  )}
                </div>
              )}

              {(fulfillmentResult.kioskOutflows || []).length > 0 && (
                <div className="mb-3">
                  <h6 className="text-dark font-weight-bold mb-2">
                    Boleta salida kiosko (cuero → oficina / OPL)
                  </h6>
                  <p className="text-muted mb-2" style={{ fontSize: 12 }}>
                    Se descontó material en kiosko según faltante frente a taller; no suma inventario en destino.
                  </p>
                  <Table size="sm" bordered responsive>
                    <thead style={{ backgroundColor: "#fff3cd" }}>
                      <tr>
                        <th>Boleta</th>
                        <th>Material</th>
                        <th>Kiosko</th>
                        <th className="text-right">Cant.</th>
                        <th>Venta</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(fulfillmentResult.kioskOutflows || []).map((k, i) => (
                        <tr key={i}>
                          <td><Badge color="warning">{k.ticketNumber}</Badge></td>
                          <td style={{ fontSize: 11 }}>{k.materialName || k.materialId}</td>
                          <td style={{ fontSize: 11 }}>{k.kioskName || k.kioskLocationId}</td>
                          <td className="text-right">{k.quantity}</td>
                          <td><Badge color="secondary">{k.saleNumber}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}

              {/* Sin resultados */}
              {fulfillmentResult.fulfilledCount === 0 && fulfillmentResult.productionCount === 0 && (
                <Alert color="info">No se procesó ninguna venta.</Alert>
              )}
            </>
          )}
        </ModalBody>
        <ModalFooter>
          <Button color="primary" onClick={() => setShowFulfillmentModal(false)}>Entendido</Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL ¿DE DÓNDE SALE? (listo para despacho) ═══ */}
      <Modal isOpen={sourceRows !== null} toggle={closeSourceModal} size="lg">
        <ModalHeader toggle={closeSourceModal}>¿De dónde sale cada producto?</ModalHeader>
        <ModalBody>
          <div className="text-muted mb-3" style={{ fontSize: 12 }}>
            Al confirmar se descuenta de la bodega elegida y las ventas quedan listas para despacho.
            Lo normal en venta en línea es sacar primero de <strong>Devoluciones</strong>.
          </div>
          {sourceError && <Alert color="danger" className="mb-3">{sourceError}</Alert>}
          <Table size="sm" bordered responsive style={{ fontSize: 12 }}>
            <thead className="thead-light">
              <tr>
                <th>Venta</th>
                <th>Producto</th>
                <th className="text-right">Pide</th>
                <th className="text-right">Devoluciones</th>
                <th className="text-right">Bodega PT</th>
                <th style={{ width: 210 }}>¿De dónde sale?</th>
              </tr>
            </thead>
            <tbody>
              {(sourceRows || []).map((r) => {
                const key = String(r.saleItemId);
                return (
                  <tr key={key}>
                    <td>
                      <strong>#{r.saleNumber}</strong>
                      <div className="text-muted">{r.customerName}</div>
                    </td>
                    <td>
                      <strong>{r.productCode}</strong> {r.productName}
                      {r.colorName && <span className="text-muted"> · {r.colorName}</span>}
                      {r.size && <span className="text-muted"> · Talla {r.size}</span>}
                    </td>
                    <td className="text-right"><strong>{Number(r.quantity || 0)}</strong></td>
                    <td className="text-right">{Number(r.stockDevoluciones || 0)}</td>
                    <td className="text-right">{Number(r.stockBodegaPt || 0)}</td>
                    <td>
                      <div style={{ display: "flex", gap: 6 }}>
                        {[["DEVOLUCIONES", "Devoluciones"], ["BODEGA_PT", "Bodega PT"]].map(([code, label]) => (
                          <Button
                            key={code}
                            color={sourceChoices[key] === code ? "success" : "secondary"}
                            outline={sourceChoices[key] !== code}
                            size="sm"
                            disabled={loadingPO}
                            onClick={() => setSourceChoices((prev) => ({ ...prev, [key]: code }))}
                          >
                            {label}
                          </Button>
                        ))}
                      </div>
                      {renderSourceShortage(r, sourceChoices[key])}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" outline onClick={closeSourceModal} disabled={loadingPO}>Cancelar</Button>
          <Button color="primary" onClick={confirmMarkReady} disabled={loadingPO}>
            {loadingPO ? (<><Spinner size="sm" /> Guardando...</>) : "Confirmar y descontar"}
          </Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL RESOLVER VENTA MIXTA ═══ */}
      <Modal isOpen={!!resolveSale} toggle={closeResolveMixedModal} size="lg">
        <ModalHeader toggle={closeResolveMixedModal}>
          Revisar venta {resolveSale ? `#${resolveSale.saleNumber}` : ""}
          {resolveSale?.customerName ? ` · ${resolveSale.customerName}` : ""}
        </ModalHeader>
        <ModalBody>
          {resolveLoading ? (
            <div className="text-center py-3">
              <Spinner size="sm" /> <span className="ml-2">Cargando productos...</span>
            </div>
          ) : (
            <>
              <div className="text-muted mb-3" style={{ fontSize: 12 }}>
                Elija por cada producto si sale de <strong>Devoluciones</strong>, de <strong>Bodega PT</strong> o se
                {" "}<strong>manda a producción</strong>. Esa bodega es la que se descuenta al despachar.
                Si todo sale de bodega, la venta queda lista para despacho.
              </div>

              {resolveError && <Alert color="danger" className="mb-3">{resolveError}</Alert>}

              {resolveItems.length === 0 ? (
                <Alert color="warning">La venta no tiene productos detallados.</Alert>
              ) : (
                <Table size="sm" bordered responsive style={{ fontSize: 12 }}>
                  <thead className="thead-light">
                    <tr>
                      <th>Producto</th>
                      <th className="text-right">Pide</th>
                      <th className="text-right">Devoluciones</th>
                      <th className="text-right">Bodega PT</th>
                      <th style={{ width: 300 }}>¿De dónde sale?</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resolveItems.map((it, idx) => {
                      const key = resolveKey(it, idx);
                      const action = resolveActionOf(it, idx);
                      const missing = action === "DISPATCH" ? resolveMissing(it) : 0;
                      return (
                        <tr key={key}>
                          <td>
                            <strong>{it.productCode}</strong> {it.productName}
                            {it.colorName && <span className="text-muted"> · {it.colorName}</span>}
                            {it.size && <span className="text-muted"> · Talla {it.size}</span>}
                          </td>
                          <td className="text-right"><strong>{Number(it.quantity || 0)}</strong></td>
                          <td className="text-right">{Number(it.stockDevoluciones || 0)}</td>
                          <td className="text-right">{Number(it.stockBodegaPt || 0)}</td>
                          <td>
                            <div style={{ display: "flex", gap: 6 }}>
                              {[["DEVOLUCIONES", "Devoluciones"], ["BODEGA_PT", "Bodega PT"]].map(([code, label]) => {
                                const active = action === "DISPATCH" && resolveWarehouseOf(it, idx) === code;
                                return (
                                  <Button
                                    key={code}
                                    color={active ? "success" : "secondary"}
                                    outline={!active}
                                    size="sm"
                                    onClick={() => {
                                      setResolveAction(key, "DISPATCH");
                                      setResolveWarehouses((prev) => ({ ...prev, [key]: code }));
                                    }}
                                  >
                                    {label}
                                  </Button>
                                );
                              })}
                              <Button
                                color={action === "PRODUCE" ? "primary" : "secondary"}
                                outline={action !== "PRODUCE"}
                                size="sm"
                                onClick={() => setResolveAction(key, "PRODUCE")}
                              >
                                Producción
                              </Button>
                            </div>
                            {missing > 0 ? (
                              <div style={{ color: "#e65100", marginTop: 4 }}>
                                El sistema no tiene {missing}: se ingresará en la bodega elegida.
                              </div>
                            ) : action === "DISPATCH" && renderSourceShortage(it, resolveWarehouseOf(it, idx))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              )}

              {resolveItems.some((it, idx) => resolveActionOf(it, idx) === "DISPATCH" && resolveMissing(it) > 0) && (
                <Alert color="warning" style={{ fontSize: 12 }}>
                  Confirme que la pieza está físicamente en bodega. Se registrará un <strong>ajuste de entrada</strong> en
                  el kardex por lo que falta, y después la salida de esta venta.
                </Alert>
              )}

              {resolveItems.length > 0 && (
                <div className="text-muted" style={{ fontSize: 11 }}>
                  Resumen: {resolveItems.filter((it, idx) => resolveActionOf(it, idx) === "DISPATCH").length} de bodega ·
                  {" "}{resolveItems.filter((it, idx) => resolveActionOf(it, idx) === "PRODUCE").length} a producción
                </div>
              )}
            </>
          )}
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" outline onClick={closeResolveMixedModal} disabled={resolveSubmitting}>
            Cancelar
          </Button>
          <Button
            color="primary"
            onClick={submitResolveMixed}
            disabled={resolveSubmitting || resolveLoading || resolveItems.length === 0}
          >
            {resolveSubmitting ? (<><Spinner size="sm" /> Guardando...</>) : "Confirmar"}
          </Button>
        </ModalFooter>
      </Modal>

      <Modal
        isOpen={Boolean(felInvoiceModal)}
        toggle={closeFelInvoiceModal}
        centered
        size="lg"
      >
        {felInvoiceModal?.phase === "preview" && (() => {
          const sale = felInvoiceModal.sale;
          const preview = buildFelInvoicePreview(sale, felInvoiceModal.invoiceCustomerName);
          const confirming = felInvoiceLoadingId === sale?.id;
          const nitLookupLoading = Boolean(felInvoiceModal.nitLookupLoading);
          const nitLookupError = felInvoiceModal.nitLookupError;
          const hasSatName = Boolean(String(felInvoiceModal.invoiceCustomerName || "").trim())
            || preview?.customerTaxId === "CF";
          const retry = isFelInvoiceRetry(sale);
          const storedTotal = parseFloat(sale?.totalAmount || 0);
          const totalMismatch = preview?.total > 0
            && Math.abs(preview.total - storedTotal) > 0.01;
          return (
            <>
              <ModalHeader toggle={closeFelInvoiceModal}>
                {retry ? "Reintentar" : "Generar"} factura FEL — venta {preview?.saleNumber || sale?.id}
              </ModalHeader>
              <ModalBody>
                {retry && (
                  <Alert color="info" className="py-2">
                    Esta venta ya tiene un intento fallido. Al confirmar se reenvía la certificación FEL
                    (mismo ID de transacción si aplica).
                  </Alert>
                )}
                {totalMismatch && (
                  <Alert color="warning" className="py-2">
                    El total guardado en la venta ({formatQ(storedTotal)}) no coincide con la suma de
                    productos ({formatQ(preview.total)}). La factura usará la suma de líneas.
                  </Alert>
                )}
                {nitLookupLoading && (
                  <Alert color="secondary" className="py-2">
                    Consultando nombre fiscal del NIT en SAT…
                  </Alert>
                )}
                {nitLookupError && (
                  <Alert color="danger" className="py-2">
                    {nitLookupError}
                    <div className="mt-1 small">
                      NIT INCORRECTO/INVALIDO. No se generará factura. Revise/edite el NIT en la venta y vuelva a abrir esta ventana.
                    </div>
                  </Alert>
                )}
                <p className="text-muted small mb-3">
                  Revise los datos que se enviarán a certificación FEL antes de confirmar.
                  El nombre de factura es el de la consulta SAT del NIT (no el nombre de la venta).
                </p>
                {preview && (
                  <>
                    <Row className="mb-3">
                      <Col md="6">
                        <p className="mb-1">
                          <strong>Nombre factura (SAT):</strong>{" "}
                          {nitLookupLoading ? "Consultando…" : preview.customerName}
                        </p>
                        {preview.saleCustomerName
                          && preview.saleCustomerName !== preview.customerName && (
                          <p className="mb-1 text-muted small">
                            <strong>Nombre venta:</strong> {preview.saleCustomerName}
                          </p>
                        )}
                        <p className="mb-1"><strong>NIT / CF:</strong> {preview.customerTaxId}</p>
                        <p className="mb-1"><strong>Dirección:</strong> {preview.address}</p>
                      </Col>
                      <Col md="6">
                        <p className="mb-1"><strong>Teléfono:</strong> {preview.phone}</p>
                        <p className="mb-1"><strong>Correo:</strong> {preview.email}</p>
                        <p className="mb-1"><strong>Fecha de facturación:</strong> {preview.billingDate}</p>
                        <p className="mb-1">
                          <strong>Tipo FEL:</strong> {preview.documentType} (est. {preview.establishmentCode})
                        </p>
                        <p className="mb-0"><strong>Total venta:</strong> {formatQ(preview.total)}</p>
                      </Col>
                    </Row>
                    <Table responsive size="sm" className="mb-0">
                      <thead>
                        <tr>
                          <th>Descripción</th>
                          <th style={{ width: 70 }}>Cant.</th>
                          <th style={{ width: 90 }}>P. unit.</th>
                          <th style={{ width: 90 }}>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.lines.map((line, idx) => (
                          <tr key={idx}>
                            <td>{line.description}</td>
                            <td>{line.quantity}</td>
                            <td>{formatQ(line.unitPrice)}</td>
                            <td>{formatQ(line.lineTotal)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan="3" className="text-right"><strong>Total factura</strong></td>
                          <td><strong>{formatQ(preview.total)}</strong></td>
                        </tr>
                      </tfoot>
                    </Table>
                  </>
                )}
              </ModalBody>
              <ModalFooter>
                <Button color="secondary" outline onClick={closeFelInvoiceModal} disabled={confirming}>
                  Cancelar
                </Button>
                <Button
                  color="success"
                  onClick={confirmGenerateFelInvoice}
                  disabled={confirming || !preview?.lines?.length || nitLookupLoading || !hasSatName}
                >
                  {confirming
                    ? (<><Spinner size="sm" /> Certificando...</>)
                    : (retry ? "Reintentar certificación FEL" : "Generar factura FEL")}
                </Button>
              </ModalFooter>
            </>
          );
        })()}

        {felInvoiceModal?.phase === "result" && (() => {
          const invoice = felInvoiceModal.invoice;
          const isTest = String(invoice?.felSerie || "").toUpperCase().includes("PRUEBAS");
          const canDownloadXml = invoice?.status === "CERTIFIED" && invoice?.hasCertifiedXml;
          const canDownloadFelReport = Boolean(invoice?.felUuid);
          const handleDownloadFelReport = () => {
            try {
              setError("");
              openFelInvoiceReport(invoice.felUuid);
            } catch (e) {
              setError(e.message || "No se pudo abrir la factura FEL.");
            }
          };
          const handleDownloadFelXml = async () => {
            if (!invoice?.id) return;
            try {
              setFelXmlDownloading(true);
              setError("");
              await downloadTaxInvoiceCertifiedXml(invoice.id);
            } catch (e) {
              setError(e.message || "No se pudo descargar el XML certificado.");
            } finally {
              setFelXmlDownloading(false);
            }
          };
          return (
            <>
              <ModalHeader toggle={closeFelInvoiceModal}>Factura FEL generada</ModalHeader>
              <ModalBody>
                <p className="mb-2">
                  <strong>Estado:</strong>{" "}
                  <Badge color={invoice?.status === "CERTIFIED" ? "success" : invoice?.status === "FAILED" ? "danger" : "warning"}>
                    {invoice?.status || "—"}
                  </Badge>
                  {invoice?.documentType && (
                    <>{" "}· <strong>Tipo:</strong> {invoice.documentType}</>
                  )}
                </p>
                {isTest && (
                  <Alert color="warning" className="py-2">
                    Ambiente de <strong>pruebas</strong> INFILE — documento sin validez fiscal.
                  </Alert>
                )}
                {invoice?.customerName && (
                  <p className="mb-1 small">
                    <strong>Nombre factura (SAT):</strong> {invoice.customerName}
                    {invoice?.customerTaxId ? ` · NIT ${invoice.customerTaxId}` : ""}
                  </p>
                )}
                {invoice?.felUuid && (
                  <p className="mb-1 small"><strong>Autorización (UUID):</strong> {invoice.felUuid}</p>
                )}
                {(invoice?.felSerie || invoice?.felNumero) && (
                  <p className="mb-1 small">
                    <strong>Serie / Número:</strong> {invoice.felSerie || "—"} / {invoice.felNumero || "—"}
                  </p>
                )}
                {invoice?.status === "CERTIFIED" && !invoice?.hasCertifiedXml && (
                  <p className="text-muted small mb-0">
                    El XML certificado no quedó almacenado en esta emisión.
                  </p>
                )}
                {invoice?.felError && (
                  <Alert color="danger" className="mb-0 mt-2">{invoice.felError}</Alert>
                )}
              </ModalBody>
              <ModalFooter>
                {canEditFel && invoice?.id && (
                  <Button
                    color="warning"
                    outline
                    type="button"
                    onClick={() => openFelEditModal({
                      id: felInvoiceModal.sale?.id,
                      invoiceId: invoice.id,
                      invoiceFelUuid: invoice.felUuid,
                      invoiceFelSerie: invoice.felSerie,
                      invoiceFelNumero: invoice.felNumero,
                      invoiceFelCertifiedAt: invoice.felCertifiedAt,
                    })}
                  >
                    Corregir factura FEL
                  </Button>
                )}
                {canDownloadFelReport && (
                  <Button color="primary" outline type="button" onClick={handleDownloadFelReport}>
                    Descargar factura PDF
                  </Button>
                )}
                {canDownloadXml && (
                  <Button color="success" outline onClick={handleDownloadFelXml} disabled={felXmlDownloading}>
                    {felXmlDownloading ? (<><Spinner size="sm" /> Descargando...</>) : "Descargar XML certificado"}
                  </Button>
                )}
                <Button color="primary" onClick={closeFelInvoiceModal}>Cerrar</Button>
              </ModalFooter>
            </>
          );
        })()}
      </Modal>

      {driverGuideSales && (
        <DriverGuideModal sales={driverGuideSales} onClose={() => setDriverGuideSales(null)} />
      )}

      <EditTaxInvoiceFelModal
        isOpen={Boolean(felEditTarget)}
        toggle={() => setFelEditTarget(null)}
        invoiceId={felEditTarget?.invoiceId}
        initialValues={{
          felUuid: felEditTarget?.felUuid,
          felSerie: felEditTarget?.felSerie,
          felNumero: felEditTarget?.felNumero,
          felCertifiedAt: felEditTarget?.felCertifiedAt,
        }}
        onSaved={handleFelMetadataSaved}
      />
    </div>
  );
}

export default OnlineSales;
