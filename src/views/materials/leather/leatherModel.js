import * as XLSX from "xlsx-js-style";
import { buildTableSheet, numStyle, textStyle, MONEY, QTY } from "utils/reportExcelKit";
import { fmtDateEs } from "utils/financeFormat";

/** Fecha local YYYY-MM-DD (no UTC: en Guatemala después de las 18:00 UTC ya es "mañana"). */
export const localIso = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const PERIOD_PRESETS = [
  { key: "month", label: "Este mes" },
  { key: "prev", label: "Mes anterior" },
  { key: "30", label: "Últimos 30 días" },
  { key: "90", label: "Últimos 90 días" },
  { key: "year", label: "Este año" },
];

export function presetRange(key, today = new Date()) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (key === "prev") {
    const from = new Date(t.getFullYear(), t.getMonth() - 1, 1);
    const to = new Date(t.getFullYear(), t.getMonth(), 0);
    return { from: localIso(from), to: localIso(to) };
  }
  if (key === "30" || key === "90") {
    const from = new Date(t);
    from.setDate(from.getDate() - Number(key) + 1);
    return { from: localIso(from), to: localIso(t) };
  }
  if (key === "year") return { from: localIso(new Date(t.getFullYear(), 0, 1)), to: localIso(t) };
  return { from: localIso(new Date(t.getFullYear(), t.getMonth(), 1)), to: localIso(t) };
}

export function matchPreset(from, to, today = new Date()) {
  const hit = PERIOD_PRESETS.find((p) => {
    const r = presetRange(p.key, today);
    return r.from === from && r.to === to;
  });
  return hit ? hit.key : null;
}

export const MOVEMENT_TYPES = [
  { key: "VIGENTES", label: "Vigentes" },
  { key: "ENTRADA", label: "Recepciones" },
  { key: "SALIDA", label: "Entregas" },
  { key: "ANULADO", label: "Anulados" },
  { key: "", label: "Todos" },
];

export const typeLabel = (t) =>
  t === "ENTRADA" ? "Recepción" : t === "SALIDA" ? "Entrega" : t === "ANULADO" ? "Anulado" : t || "—";

export const typeTone = (t) => (t === "ENTRADA" ? "good" : t === "SALIDA" ? "bad" : "neutral");

/** Referencia legible de un movimiento: proveedor/doc en recepciones, vale/OP/tarea en entregas. */
export function movementReference(m) {
  if (!m) return "—";
  if (m.movementType === "ENTRADA") {
    return [m.supplierName, m.purchaseDocument ? `Doc. ${m.purchaseDocument}` : null].filter(Boolean).join(" · ") || "Recepción";
  }
  const parts = [m.requisitionCode, m.productionOrderCode, m.taskCode].filter(Boolean);
  if (parts.length) return parts.join(" · ");
  return m.movementType === "SALIDA" ? "Entrega sin OP" : "Reversa";
}

export const stockTone = (row) => {
  const stock = Number(row?.stockFt2 || 0);
  if (stock <= 0) return { tone: "bad", label: "Sin existencia" };
  if (Number(row?.shortageFt2 || 0) > 0) return { tone: "bad", label: "No alcanza" };
  if (row?.coverageDays != null && row.coverageDays < 15) return { tone: "mid", label: "Bajo" };
  return { tone: "good", label: "OK" };
};

const num = (v) => (v === null || v === undefined || v === "" ? "" : Number(v));
const fileDate = () => localIso().replace(/-/g, "");
const periodText = (from, to) => `Del ${fmtDateEs(from)} al ${fmtDateEs(to)}`;

export const UNIT_COST_LABEL = "Costo puesto en bodega (sin IVA, incl. flete/DAI)";
export const UNIT_COST_REQUIRED_MSG =
  "Indique el costo puesto en bodega (sin IVA, incl. flete/DAI). Debe ser mayor que 0.";
export const AVG_COST_NULL_HINT = "Sin recepciones: usa promedio de lista";

/** Costo unitario de recepción: número > 0. Vacío, 0 o no numérico no sirven. */
export const isValidUnitCost = (raw) => {
  if (raw === null || raw === undefined || raw === "") return false;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0;
};

const asList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.content)) return payload.content;
  if (Array.isArray(payload?.rows)) return payload.rows;
  return [];
};

/** Inventario / Control de Cuero: acepta lista o envoltorio del back. */
export const leatherInventoryItems = (payload) =>
  asList(payload).map((r) => ({
    materialId: r.materialId ?? r.id ?? null,
    sku: r.sku ?? r.materialSku ?? "",
    name: r.name ?? r.materialName ?? "",
    avgCost: Object.prototype.hasOwnProperty.call(r, "avgCost") ? r.avgCost : undefined,
    avgCostUpdatedAt: r.avgCostUpdatedAt ?? null,
    lastReceiptDate: r.lastReceiptDate ?? null,
  }));

export const hasAvgCostField = (row) => row != null && Object.prototype.hasOwnProperty.call(row, "avgCost");

/**
 * Valor de existencia para mostrar: el `stockValue` del back si viene;
 * si no, qty × avgCost del back. Nunca usa el promedio de lista.
 */
export const displayStockValue = (row) => {
  if (!row) return null;
  if (row.stockValue !== null && row.stockValue !== undefined && row.stockValue !== "") {
    const provided = Number(row.stockValue);
    if (Number.isFinite(provided)) return provided;
  }
  if (!hasAvgCostField(row) || row.avgCost === null || row.avgCost === undefined || row.avgCost === "") return null;
  const qty = Number(row.stockFt2);
  const avg = Number(row.avgCost);
  if (!Number.isFinite(qty) || !Number.isFinite(avg)) return null;
  return qty * avg;
};

export const overviewStockValue = (overview) => {
  const totals = overview?.totals;
  if (totals && totals.stockValue !== null && totals.stockValue !== undefined && totals.stockValue !== "") {
    const n = Number(totals.stockValue);
    if (Number.isFinite(n)) return n;
  }
  return (overview?.rows || []).reduce((sum, row) => sum + (Number(displayStockValue(row)) || 0), 0);
};

/** Los cueros de cincho («CUERO DE CINCHO …») se valorizan a su propio precio. */
export const isCinchoLeather = (name) => String(name || "").toUpperCase().includes("CINCHO");

export const leatherPriceFor = (price, name) =>
  Number((isCinchoLeather(name) ? price?.cinchoPricePerSqft : price?.pricePerSqft) || 0);

const pricesText = (price) =>
  `Valor a Q ${Number(price?.pricePerSqft || 0).toFixed(2)}/pie² · cuero de cincho Q ${Number(price?.cinchoPricePerSqft || 0).toFixed(2)}/pie²`;

/** Excel de existencias valorizadas. */
export function exportStockExcel({ rows, from, to, price }) {
  const columns = [
    { label: "Cuero", width: 32, get: (r) => r.name, style: () => textStyle },
    { label: "SKU", width: 12, get: (r) => r.sku, style: () => textStyle },
    { label: "Color", width: 14, get: (r) => r.colorName || "", style: () => textStyle },
    { label: "Existencia (pie²)", width: 16, get: (r) => num(r.stockFt2), style: () => numStyle(QTY), total: "sum" },
    { label: "Valor (Q)", width: 15, get: (r) => num(displayStockValue(r)), style: () => numStyle(MONEY), total: "sum", totalFmt: MONEY },
    { label: "Costo prom. ponderado", width: 16, get: (r) => num(r.avgCost), style: () => numStyle(MONEY) },
    { label: "Recibido periodo (pie²)", width: 16, get: (r) => num(r.receivedFt2), style: () => numStyle(QTY), total: "sum" },
    { label: "Entregado periodo (pie²)", width: 16, get: (r) => num(r.deliveredFt2), style: () => numStyle(QTY), total: "sum" },
    { label: "Entregado periodo (Q)", width: 16, get: (r) => num(r.deliveredValue), style: () => numStyle(MONEY), total: "sum", totalFmt: MONEY },
    { label: "Por entregar (pie²)", width: 15, get: (r) => num(r.pendingFt2), style: () => numStyle(QTY), total: "sum" },
    { label: "Faltante (pie²)", width: 14, get: (r) => num(r.shortageFt2), style: () => numStyle(QTY), total: "sum" },
    { label: "Uso diario (pie²)", width: 13, get: (r) => num(r.avgDailyUse), style: () => numStyle(QTY) },
    { label: "Cobertura (días)", width: 13, get: (r) => (r.coverageDays == null ? "" : r.coverageDays), style: () => numStyle("#,##0") },
    { label: "Último costo compra", width: 14, get: (r) => num(r.lastUnitCost), style: () => numStyle(MONEY) },
    { label: "Último movimiento", width: 14, get: (r) => r.lastMovementDate || "", style: () => textStyle },
  ];
  const ws = buildTableSheet({
    title: "Control de Cuero — Existencias valorizadas",
    subtitle: `${periodText(from, to)} · ${pricesText(price)}`,
    columns,
    rows,
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Existencias");
  XLSX.writeFile(wb, `control_cuero_existencias_${fileDate()}.xlsx`);
}

/** Excel de movimientos (lo filtrado). */
export function exportMovementsExcel({ items, from, to, price, filterText }) {
  const signed = (r, t) => (r.movementType === t ? num(r.quantity) : "");
  const columns = [
    { label: "Fecha", width: 12, get: (r) => r.movementDate, style: () => textStyle },
    { label: "Tipo", width: 12, get: (r) => typeLabel(r.movementType), style: () => textStyle },
    { label: "Cuero", width: 30, get: (r) => r.materialName, style: () => textStyle },
    { label: "Color", width: 12, get: (r) => r.colorName || "", style: () => textStyle },
    { label: "Recibido (pie²)", width: 14, get: (r) => signed(r, "ENTRADA"), style: () => numStyle(QTY), total: "sum" },
    { label: "Entregado (pie²)", width: 14, get: (r) => signed(r, "SALIDA"), style: () => numStyle(QTY), total: "sum" },
    { label: "Valor (Q)", width: 14, get: (r) => (r.movementType === "ANULADO" ? "" : num(r.value)), style: () => numStyle(MONEY) },
    { label: "Costo compra/pie²", width: 14, get: (r) => num(r.unitCost), style: () => numStyle(MONEY) },
    { label: "Referencia", width: 30, get: (r) => movementReference(r), style: () => textStyle },
    { label: "Producto", width: 28, get: (r) => [r.productCode, r.productName].filter(Boolean).join(" - "), style: () => textStyle },
    { label: "Entregó", width: 22, get: (r) => r.deliveredBy || "", style: () => textStyle },
    { label: "Recibió", width: 22, get: (r) => r.receivedBy || "", style: () => textStyle },
    { label: "Saldo después (pie²)", width: 14, get: (r) => num(r.balanceAfter), style: () => numStyle(QTY) },
    { label: "Observaciones", width: 40, get: (r) => r.observations || "", style: () => textStyle },
  ];
  const ws = buildTableSheet({
    title: "Control de Cuero — Movimientos",
    subtitle: `${periodText(from, to)}${filterText ? ` · ${filterText}` : ""} · ${pricesText(price)}`,
    columns,
    rows: items,
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Movimientos");
  XLSX.writeFile(wb, `control_cuero_movimientos_${fileDate()}.xlsx`);
}

/** Excel del kardex de un cuero, con saldo inicial. */
export function exportKardexExcel(kardex) {
  const opening = {
    movementDate: kardex.from,
    movementType: "",
    reference: "Saldo inicial",
    detail: "",
    inFt2: null,
    outFt2: null,
    balanceFt2: kardex.openingFt2,
    balanceValue: kardex.openingValue,
  };
  const rows = [opening, ...(kardex.rows || [])];
  const columns = [
    { label: "Fecha", width: 12, get: (r) => r.movementDate, style: () => textStyle },
    { label: "Tipo", width: 12, get: (r) => (r.movementType ? typeLabel(r.movementType) : ""), style: () => textStyle },
    { label: "Referencia", width: 28, get: (r) => r.reference || "", style: () => textStyle },
    { label: "Detalle", width: 34, get: (r) => r.detail || "", style: () => textStyle },
    { label: "Entrada (pie²)", width: 13, get: (r) => num(r.inFt2), style: () => numStyle(QTY), total: "sum" },
    { label: "Salida (pie²)", width: 13, get: (r) => num(r.outFt2), style: () => numStyle(QTY), total: "sum" },
    { label: "Saldo (pie²)", width: 13, get: (r) => num(r.balanceFt2), style: () => numStyle(QTY) },
    { label: "Entrada (Q)", width: 13, get: (r) => num(r.inValue), style: () => numStyle(MONEY), total: "sum", totalFmt: MONEY },
    { label: "Salida (Q)", width: 13, get: (r) => num(r.outValue), style: () => numStyle(MONEY), total: "sum", totalFmt: MONEY },
    { label: "Saldo (Q)", width: 14, get: (r) => num(r.balanceValue), style: () => numStyle(MONEY) },
    { label: "Entregó", width: 22, get: (r) => r.deliveredBy || "", style: () => textStyle },
    { label: "Recibió", width: 22, get: (r) => r.receivedBy || "", style: () => textStyle },
  ];
  const ws = buildTableSheet({
    title: `Kardex de cuero — ${kardex.materialName || ""} (${kardex.materialSku || ""})`,
    subtitle: `${periodText(kardex.from, kardex.to)} · Valor a Q ${leatherPriceFor(kardex.price, kardex.materialName).toFixed(2)}/pie²`,
    columns,
    rows,
    totalLabel: "MOVIMIENTO DEL PERIODO",
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Kardex");
  XLSX.writeFile(wb, `kardex_cuero_${(kardex.materialSku || kardex.materialId || "").toString().replace(/[^\w-]/g, "")}_${fileDate()}.xlsx`);
}
