import * as XLSX from "xlsx-js-style";
import { formatNowGt } from "./dateTimeHelper";

/** Avance por orden en piezas: etapas, filtros, textos y exportación a Excel. */

export const ORDER_TYPE_LABELS = {
  NORMAL: "Normal",
  CLIENTE_KIOSKO: "Kiosko",
  VENTA_EN_LINEA: "Venta en línea",
  INTERNA: "Interna",
  MARCAS: "Marcas",
  CINCHOS_FOSSILES: "Cinchos",
};

export const ORDER_STATUS_LABELS = {
  PENDING: "Pendiente",
  IN_PROGRESS: "En proceso",
  IN_QA: "En QA",
};

/** Etapas de la más avanzada a la más atrasada (así se llena la barra, de izquierda a derecha). */
export const STAGES = [
  { key: "done", label: "Terminadas", short: "terminadas", color: "#10b981", text: "#047857", xls: "D1FAE5" },
  { key: "warehouse", label: "En bodega/QA", short: "en bodega/QA", color: "#8b5cf6", text: "#6d28d9", xls: "EDE9FE" },
  { key: "inProgress", label: "En mesa", short: "en mesa", color: "#3b82f6", text: "#1d4ed8", xls: "DBEAFE" },
  { key: "pending", label: "Por iniciar", short: "por iniciar", color: "#fbbf24", text: "#b45309", xls: "FEF3C7" },
  { key: "noTask", label: "Sin tarea", short: "sin tarea", color: "#d1d5db", text: "#4b5563", xls: "F3F4F6" },
];

export const TASK_STATUS = {
  IN_PROGRESS: { label: "En mesa", color: "#1d4ed8", bg: "#dbeafe" },
  PENDING: { label: "Por iniciar", color: "#b45309", bg: "#fef3c7" },
  AWAITING_WAREHOUSE: { label: "En bodega/QA", color: "#6d28d9", bg: "#ede9fe" },
  COMPLETED: { label: "Terminada", color: "#047857", bg: "#d1fae5" },
};

export const WORKFLOW_LABELS = {
  PENDING_LEATHER: "Falta cuero",
  PENDING_DIE_CUT: "Falta troquelar",
  PENDING_TABLE_ENTRY: "Sin mesa asignada",
  PENDING_MATERIAL_DELIVERY: "Faltan materiales",
  READY_TO_START: "Lista para iniciar",
  IN_PRODUCTION: "Trabajándose",
  PENDING_WAREHOUSE_RECEIPT: "Esperando recepción en bodega",
  COMPLETED: "Terminada",
};

export const fmtInt = (v) => Number(v || 0).toLocaleString("es-GT");
export const fmtDate = (v) => {
  if (!v) return "—";
  const [y, m, d] = String(v).slice(0, 10).split("-");
  return d && m && y ? `${d}/${m}/${y.slice(2)}` : String(v);
};

const EMPTY_STAGES = { units: 0, noTask: 0, pending: 0, pendingLeather: 0, pendingDieCut: 0, inProgress: 0, warehouse: 0, done: 0 };

const n0 = (v) => Math.max(0, Number(v || 0));

/**
 * Dónde está cada pieza, de lo más atrasado a lo más avanzado. Parte «por iniciar» en
 * esperando cuero / por troquelar / troquelado, con lo que manda el back.
 */
export const LOCATIONS = [
  { key: "noTask", label: "Sin tarea", short: "sin tarea", color: "#d1d5db", text: "#4b5563", bg: "#f3f4f6" },
  { key: "waitLeather", label: "Esperando cuero", short: "esperando cuero", color: "#f87171", text: "#b91c1c", bg: "#fee2e2" },
  { key: "toDieCut", label: "Por troquelar", short: "por troquelar", color: "#fb923c", text: "#c2410c", bg: "#ffedd5" },
  { key: "dieCut", label: "Troquelado, espera mesa", short: "troqueladas esperando mesa", color: "#fbbf24", text: "#b45309", bg: "#fef3c7" },
  { key: "inProgress", label: "En mesa", short: "en mesa", color: "#3b82f6", text: "#1d4ed8", bg: "#dbeafe" },
  { key: "warehouse", label: "Producido, en bodega/QA", short: "producidas por recibir", color: "#8b5cf6", text: "#6d28d9", bg: "#ede9fe" },
  { key: "done", label: "Terminado", short: "terminadas", color: "#10b981", text: "#047857", bg: "#d1fae5" },
];

/** Piezas en cada lugar (suman lo pedido). */
export function locationUnits(stages) {
  const s = stages || EMPTY_STAGES;
  const pending = n0(s.pending);
  const dieCut = Math.min(n0(s.pendingDieCut), pending);
  const toDieCut = Math.min(n0(s.pendingLeather), pending - dieCut);
  return {
    noTask: n0(s.noTask),
    waitLeather: pending - dieCut - toDieCut,
    toDieCut,
    dieCut,
    inProgress: n0(s.inProgress),
    warehouse: n0(s.warehouse),
    done: n0(s.done),
  };
}

/**
 * Pasos del flujo con las piezas que ya pasaron por cada uno (acumulado):
 * tarea armada → cuero entregado → troquelado → entró a mesa → producido → recibido en bodega.
 */
export function flowSteps(stages) {
  const u = locationUnits(stages);
  const total = n0(stages?.units);
  const received = u.done;
  const produced = received + u.warehouse;
  const onTable = produced + u.inProgress;
  const dieCut = onTable + u.dieCut;
  const leather = dieCut + u.toDieCut;
  const withTask = total - u.noTask;
  return [
    { key: "task", label: "Tarea armada", units: withTask },
    { key: "leather", label: "Cuero entregado", units: leather },
    { key: "dieCut", label: "Troquelado", units: dieCut },
    { key: "table", label: "Entró a mesa", units: onTable },
    { key: "produced", label: "Producido", units: produced },
    { key: "received", label: "Recibido en bodega", units: received },
  ].map((st) => ({ ...st, total, pct: pctOf(st.units, total), complete: total > 0 && st.units >= total }));
}

/** Lugar donde está la mayor parte de lo que falta; «Terminado» si ya no falta nada. */
export function mainLocation(stages) {
  const u = locationUnits(stages);
  const total = n0(stages?.units);
  const done = LOCATIONS[LOCATIONS.length - 1];
  if (total > 0 && u.done >= total) return { ...done, units: u.done, all: true };
  let best = null;
  LOCATIONS.slice(0, -1).forEach((loc) => {
    if (u[loc.key] > 0 && (!best || u[loc.key] > best.units)) best = { ...loc, units: u[loc.key] };
  });
  if (!best) return { ...LOCATIONS[0], units: 0, all: false };
  return { ...best, all: best.units >= total };
}

/** «120 esperando cuero · 30 en mesa · …» para el título de un chip. */
export function locationsText(stages) {
  const u = locationUnits(stages);
  return LOCATIONS.filter((loc) => u[loc.key] > 0).map((loc) => `${fmtInt(u[loc.key])} ${loc.short}`).join(" · ");
}

/** Líneas de una OP agrupadas por producto, con sus colores, para el tablero de estatus. */
export function linesByProduct(lines) {
  const map = new Map();
  (lines || []).forEach((l) => {
    const key = `${l.productId ?? ""}|${l.productCode || ""}|${l.brandName || ""}`;
    if (!map.has(key)) {
      map.set(key, { key, productCode: l.productCode, productName: l.productName, brandName: l.brandName, stages: { ...EMPTY_STAGES }, colors: [] });
    }
    const g = map.get(key);
    addStages(g.stages, l.stages);
    g.colors.push(l);
  });
  return [...map.values()];
}

export const pctOf = (part, total) => (total > 0 ? Math.round((Number(part || 0) * 100) / total) : 0);

/** «120 pzas: 20 terminadas · 10 en bodega/QA · …» sin las etapas en cero. */
export function stagesText(stages) {
  const s = stages || EMPTY_STAGES;
  const parts = STAGES.filter((st) => Number(s[st.key] || 0) > 0).map((st) => `${fmtInt(s[st.key])} ${st.short}`);
  return `${fmtInt(s.units)} pzas${parts.length ? `: ${parts.join(" · ")}` : ""}`;
}

/** Texto de la fecha de entrega: «Atrasada 3 días», «Hoy», «Mañana», «Faltan 5 días». */
export function deliveryLabel(order) {
  const d = order?.daysToDelivery;
  if (d == null) return { text: "Sin fecha", tone: "#6b7280", bg: "#f3f4f6" };
  if (d < 0) return { text: `Atrasada ${Math.abs(d)} ${Math.abs(d) === 1 ? "día" : "días"}`, tone: "#b91c1c", bg: "#fee2e2" };
  if (d === 0) return { text: "Entrega hoy", tone: "#b45309", bg: "#fef3c7" };
  if (d === 1) return { text: "Entrega mañana", tone: "#b45309", bg: "#fef3c7" };
  if (d <= 3) return { text: `Faltan ${d} días`, tone: "#b45309", bg: "#fffbeb" };
  return { text: `Faltan ${d} días`, tone: "#047857", bg: "#ecfdf5" };
}

// LocalDateTime de Java (hora Guatemala, sin zona) → Date. Guatemala es siempre UTC-6.
const GT_OFFSET_H = 6;
const parseGt = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value || ""));
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + GT_OFFSET_H, +m[5]));
};

/** «08:15» si es de hoy; «27/10 08:15» si es de otro día. */
export function timeLabel(value, todayYmd) {
  if (!value) return "";
  const text = String(value);
  const hhmm = text.slice(11, 16);
  if (todayYmd && text.slice(0, 10) === todayYmd) return hhmm;
  return `${text.slice(8, 10)}/${text.slice(5, 7)} ${hhmm}`;
}

/** Tiempo desde una hora del servidor hasta ahora: «2 h 10 min», «3 días». */
export function elapsedLabel(value, now = new Date()) {
  const start = parseGt(value);
  if (!start) return "";
  const min = Math.max(0, Math.round((now.getTime() - start.getTime()) / 60000));
  if (min < 60) return `${min} min`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ${min % 60} min`;
  const days = Math.floor(min / (24 * 60));
  return `${days} ${days === 1 ? "día" : "días"}`;
}

export const taskProductsText = (task) =>
  (task?.lines || [])
    .map((l) => `${l.productCode || l.productName || "?"}${l.colorName ? ` ${l.colorName}` : ""} ×${fmtInt(l.quantity)}`)
    .join(", ");

export const orderTypesIn = (data) =>
  [...new Set((data?.orders || []).map((o) => o.orderType).filter(Boolean))].sort();

const addStages = (acc, s) => {
  Object.keys(EMPTY_STAGES).forEach((k) => {
    acc[k] += Number(s?.[k] || 0);
  });
  return acc;
};

/**
 * Filtra y recalcula totales.
 * - search mira OP, cliente, vendedor, productos de las líneas y códigos de tarea.
 * - onlyWorking: OP con al menos una tarea en mesa ahora.
 * - onlyLate: OP con la fecha de entrega vencida.
 */
export function buildProgressView(data, { orderType = "ALL", search = "", onlyWorking = false, onlyLate = false } = {}) {
  const term = search.trim().toLowerCase();
  const orders = (data?.orders || []).filter((o) => {
    if (orderType !== "ALL" && o.orderType !== orderType) return false;
    if (onlyWorking && !(o.tasksInProgress > 0)) return false;
    if (onlyLate && !o.late) return false;
    if (!term) return true;
    const hay = [
      o.code, o.customerName, o.sellerName,
      ...(o.lines || []).flatMap((l) => [l.productCode, l.productName, l.colorName, l.brandName]),
      ...(o.tasks || []).map((t) => t.code),
    ].filter(Boolean).join(" ").toLowerCase();
    return hay.includes(term);
  });

  const stages = orders.reduce((acc, o) => addStages(acc, o.stages), { ...EMPTY_STAGES });
  const inProgressTaskIds = new Set();
  orders.forEach((o) => (o.tasks || []).forEach((t) => {
    if (t.status === "IN_PROGRESS") inProgressTaskIds.add(t.taskId);
  }));
  const totals = {
    orders: orders.length,
    lateOrders: orders.filter((o) => o.late).length,
    lateUnits: orders.filter((o) => o.late).reduce((s, o) => s + Number(o.stages?.units || 0) - Number(o.stages?.done || 0), 0),
    missingHours: orders.reduce((s, o) => s + orderMissingHours(o), 0),
    lateMissingHours: orders.filter((o) => o.late).reduce((s, o) => s + orderMissingHours(o), 0),
    defaultHours: orders.some((o) => usesDefaultHours(o.lines)),
    ordersWorkingNow: orders.filter((o) => o.tasksInProgress > 0).length,
    tasksInProgress: inProgressTaskIds.size,
    stages,
  };
  return { orders, totals };
}

/** Colores distintos de las líneas de una OP, en orden alfabético. */
export const lineColorsIn = (lines) =>
  [...new Set((lines || []).map((l) => l.colorName).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));

/** Opciones del filtro de etapa dentro de una OP. */
export const LINE_STAGE_FILTERS = [
  { key: "ALL", label: "Todas las etapas" },
  { key: "OPEN", label: "Sin terminar" },
  ...STAGES.map((st) => ({ key: st.key, label: `Con piezas ${st.short}` })),
];

const lineMatchesStage = (stages, stage) => {
  if (!stage || stage === "ALL") return true;
  if (stage === "OPEN") return Number(stages?.units || 0) > Number(stages?.done || 0);
  return Number(stages?.[stage] || 0) > 0;
};

const productMatches = (l, term, color) => {
  if (color && color !== "ALL" && (l.colorName || "") !== color) return false;
  if (!term) return true;
  return [l.productCode, l.productName, l.colorName, l.brandName].filter(Boolean).join(" ").toLowerCase().includes(term);
};

/**
 * Filtra las líneas (productos) de una OP abierta y las tareas que llevan esos productos.
 * - search mira código, nombre, color y marca del producto.
 * - color: nombre exacto del color o "ALL".
 * - stage: "ALL", "OPEN" (con piezas sin terminar) o la clave de una etapa (con piezas en esa etapa).
 * Las tareas solo se filtran por producto/color (la etapa es de la línea, no de la tarea).
 */
export function filterOrderLines(order, { search = "", color = "ALL", stage = "ALL" } = {}) {
  const term = search.trim().toLowerCase();
  const allLines = order?.lines || [];
  const allTasks = order?.tasks || [];
  const lines = allLines.filter((l) => productMatches(l, term, color) && lineMatchesStage(l.stages, stage));
  const byProduct = term || (color && color !== "ALL");
  const tasks = byProduct
    ? allTasks.filter((t) => (term && String(t.code || "").toLowerCase().includes(term))
      || (t.lines || []).some((tl) => productMatches(tl, term, color)))
    : allTasks;
  const stages = lines.reduce((acc, l) => addStages(acc, l.stages), { ...EMPTY_STAGES });
  return {
    lines, tasks, stages,
    active: Boolean(byProduct || (stage && stage !== "ALL")),
    totalLines: allLines.length,
    totalTasks: allTasks.length,
  };
}

/** Piezas que faltan por terminar (pedidas − terminadas). */
export const missingUnits = (stages) => Math.max(0, Number(stages?.units || 0) - Number(stages?.done || 0));

/** Horas por pieza que usa el sistema cuando el producto no tiene tiempo de producción (igual que el back). */
export const DEFAULT_PRD_HOURS = 0.1;

export const fmtHours = (v) => {
  const n = Number(v || 0);
  return `${n.toLocaleString("es-GT", { minimumFractionDigits: 0, maximumFractionDigits: 1 })} h`;
};

/** Horas que faltan de una línea (o de una fila ya agrupada por código): piezas que faltan × horas por pieza. */
export const lineMissingHours = (line) =>
  line?.missingHours != null
    ? Number(line.missingHours)
    : missingUnits(line?.stages) * Number(line?.prdTimePerUnit ?? DEFAULT_PRD_HOURS);

/** Suma de horas que faltan de varias líneas. */
export const sumMissingHours = (lines) => (lines || []).reduce((s, l) => s + lineMissingHours(l), 0);

/** Horas que faltan de toda una OP. */
export const orderMissingHours = (order) => sumMissingHours(order?.lines);

/** true si alguna línea usó las horas por defecto porque su producto no tiene tiempo cargado. */
export const usesDefaultHours = (lines) => (lines || []).some((l) => l.prdTimeDefault && missingUnits(l.stages) > 0);

/** Cuántas líneas comparten código con otra (para saber si vale la pena unir por código). */
export const hasRepeatedCodes = (lines) => {
  const keys = (lines || []).map((l) => l.productCode || l.productName || `#${l.itemId}`);
  return new Set(keys).size < keys.length;
};

/**
 * Junta las líneas que tienen el mismo código de producto (p. ej. un Giorgio en varios colores)
 * en una sola fila con las etapas sumadas. Respeta el orden de la primera aparición.
 */
export function groupLinesByCode(lines) {
  const groups = new Map();
  (lines || []).forEach((l) => {
    const key = l.productCode || l.productName || `#${l.itemId}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        itemId: `code:${key}`, productCode: l.productCode, productName: l.productName, brandName: l.brandName || "",
        colorName: "", colors: [], lineCount: 0, receivedUnits: 0, extraUnits: 0, overAssignedUnits: 0,
        missingHours: 0, prdTimeDefault: false,
        stages: { ...EMPTY_STAGES },
      };
      groups.set(key, g);
    }
    g.lineCount += 1;
    g.missingHours += lineMissingHours(l);
    if (l.prdTimeDefault) g.prdTimeDefault = true;
    if (l.colorName && !g.colors.includes(l.colorName)) g.colors.push(l.colorName);
    if (l.brandName && g.brandName && g.brandName !== l.brandName) g.brandName = "";
    g.receivedUnits += Number(l.receivedUnits || 0);
    g.extraUnits += Number(l.extraUnits || 0);
    g.overAssignedUnits += Number(l.overAssignedUnits || 0);
    addStages(g.stages, l.stages);
  });
  return [...groups.values()].map((g) => ({ ...g, colors: g.colors.sort((a, b) => a.localeCompare(b, "es")) }));
}

// ==================== Excel ====================

const border = { style: "thin", color: { rgb: "D1D5DB" } };
const cellBorder = { top: border, right: border, bottom: border, left: border };
const headStyle = {
  font: { bold: true, color: { rgb: "FFFFFF" } },
  fill: { fgColor: { rgb: "1F2937" } },
  alignment: { vertical: "center", wrapText: true },
  border: cellBorder,
};
const titleStyle = { font: { bold: true, sz: 14 } };
const metaStyle = { font: { color: { rgb: "6B7280" }, sz: 10 } };
const intStyle = { numFmt: "#,##0", border: cellBorder };
const pctStyle = { numFmt: "0%", border: cellBorder };
const decStyle = { numFmt: "#,##0.0", border: cellBorder };
const textStyle = { border: cellBorder };
const lateTextStyle = { ...textStyle, font: { bold: true, color: { rgb: "B91C1C" } }, fill: { fgColor: { rgb: "FEF2F2" } } };
const boldTextStyle = { ...textStyle, font: { bold: true } };
const totalStyle = { font: { bold: true }, fill: { fgColor: { rgb: "F3F4F6" } }, border: cellBorder };
const totalIntStyle = { ...totalStyle, numFmt: "#,##0" };
const totalPctStyle = { ...totalStyle, numFmt: "0%" };
const totalDecStyle = { ...totalStyle, numFmt: "#,##0.0" };
const stageHead = (rgb) => ({ ...headStyle, fill: { fgColor: { rgb } }, font: { bold: true, color: { rgb: "111827" } } });
const stageCell = (rgb) => ({ ...intStyle, fill: { fgColor: { rgb } } });

/** columns: [{ label, width, value(row), type: "text"|"int"|"dec"|"pct", style?(row), head? }] */
function buildSheet(title, subtitle, columns, rows, totalRow) {
  const aoa = [
    [{ v: title, s: titleStyle }],
    [{ v: subtitle, s: metaStyle }],
    [],
    columns.map((c) => ({ v: c.label, s: c.head || headStyle })),
  ];
  rows.forEach((r) => {
    aoa.push(columns.map((c) => {
      const v = c.value(r);
      const custom = c.style ? c.style(r) : null;
      if (c.type === "int") return { v: Number(v || 0), t: "n", s: custom || intStyle };
      if (c.type === "pct") return { v: Number(v || 0), t: "n", s: custom || pctStyle };
      if (c.type === "dec") return { v: Number(v || 0), t: "n", s: custom || decStyle };
      return { v: v ?? "", t: "s", s: custom || textStyle };
    }));
  });
  if (totalRow) {
    aoa.push(columns.map((c, i) => {
      const v = totalRow[i];
      if (v == null || v === "") return { v: "", s: totalStyle };
      if (c.type === "int") return { v: Number(v), t: "n", s: totalIntStyle };
      if (c.type === "pct") return { v: Number(v), t: "n", s: totalPctStyle };
      if (c.type === "dec") return { v: Number(v), t: "n", s: totalDecStyle };
      return { v, t: "s", s: totalStyle };
    }));
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = columns.map((c) => ({ wch: c.width || 14 }));
  ws["!rows"] = [{ hpt: 22 }, {}, {}, { hpt: 30 }];
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 3, c: 0 }, e: { r: 3 + rows.length, c: columns.length - 1 } }) };
  ws["!freeze"] = { xSplit: 0, ySplit: 4 };
  return ws;
}

const ymd = (v) => (v ? String(v).slice(0, 10) : "");
const ymdhm = (v) => (v ? String(v).slice(0, 16).replace("T", " ") : "");
const yesNo = (v) => (v ? "Sí" : "No");

const stageColumns = (get) => STAGES.slice().reverse().map((st) => ({
  label: st.label, width: 11, type: "int", head: stageHead(st.xls), style: () => stageCell(st.xls),
  value: (r) => get(r)?.[st.key] || 0,
}));

export function exportOrderProgressExcel(view, filtersLabel) {
  const meta = `Generado ${formatNowGt()} · OP activas (pendiente, en proceso, en QA)${filtersLabel ? ` · ${filtersLabel}` : ""}`;
  const wb = XLSX.utils.book_new();
  const t = view.totals.stages;

  const orderCols = [
    { label: "OP", width: 13, value: (o) => o.code, style: () => boldTextStyle },
    { label: "Cliente", width: 26, value: (o) => o.customerName || "" },
    { label: "Tipo", width: 13, value: (o) => ORDER_TYPE_LABELS[o.orderType] || o.orderType || "" },
    { label: "Estado", width: 11, value: (o) => ORDER_STATUS_LABELS[o.status] || o.status || "" },
    { label: "Entrega", width: 11, value: (o) => ymd(o.deliveryDate) },
    { label: "Situación", width: 16, value: (o) => deliveryLabel(o).text, style: (o) => (o.late ? lateTextStyle : textStyle) },
    { label: "Piezas pedidas", width: 10, type: "int", value: (o) => o.stages?.units, style: () => ({ ...intStyle, font: { bold: true } }) },
    ...stageColumns((o) => o.stages),
    { label: "% terminado", width: 10, type: "pct", value: (o) => (o.stages?.units ? (o.stages.done || 0) / o.stages.units : 0) },
    { label: "Faltan (pzas)", width: 9, type: "int", value: (o) => missingUnits(o.stages) },
    { label: "Horas que faltan", width: 10, type: "dec", value: (o) => orderMissingHours(o), style: () => ({ ...decStyle, font: { bold: true } }) },
    { label: "Recibidas en bodega", width: 11, type: "int", value: (o) => o.receivedUnits },
    { label: "Tareas", width: 8, type: "int", value: (o) => o.taskCount },
    { label: "Tareas en mesa", width: 9, type: "int", value: (o) => o.tasksInProgress },
    {
      label: "Trabajándose ahora", width: 50,
      value: (o) => (o.tasks || []).filter((tk) => tk.status === "IN_PROGRESS")
        .map((tk) => `${tk.desk != null ? `Mesa ${tk.desk}` : "Sin mesa"}: ${tk.code} (${taskProductsText(tk)})${tk.paused ? " PAUSADA" : ""}${tk.delayed ? " ATRASADA" : ""}`)
        .join(" | "),
    },
  ];
  const stageTotals = STAGES.slice().reverse().map((st) => t[st.key]);
  XLSX.utils.book_append_sheet(wb, buildSheet("Avance por orden (piezas)", meta, orderCols, view.orders, [
    "TOTAL", `${fmtInt(view.totals.orders)} OP`, "", "", "", `${fmtInt(view.totals.lateOrders)} atrasadas`,
    t.units, ...stageTotals, t.units ? t.done / t.units : 0, missingUnits(t), view.totals.missingHours,
    view.orders.reduce((s, o) => s + Number(o.receivedUnits || 0), 0),
    view.orders.reduce((s, o) => s + Number(o.taskCount || 0), 0),
    view.totals.tasksInProgress, "",
  ]), "Resumen por OP");

  const taskRows = view.orders.flatMap((o) => (o.tasks || []).map((tk) => ({ o, tk })));
  const taskCols = [
    { label: "OP", width: 13, value: (r) => r.o.code, style: () => boldTextStyle },
    { label: "Cliente", width: 22, value: (r) => r.o.customerName || "" },
    { label: "Entrega OP", width: 11, value: (r) => ymd(r.o.deliveryDate) },
    { label: "Tarea", width: 12, value: (r) => r.tk.code, style: () => boldTextStyle },
    { label: "Estado", width: 13, value: (r) => TASK_STATUS[r.tk.status]?.label || r.tk.status || "" },
    { label: "Flujo", width: 22, value: (r) => WORKFLOW_LABELS[r.tk.workflowStatus] || r.tk.workflowStatus || "" },
    { label: "Mesa", width: 7, value: (r) => (r.tk.desk != null ? String(r.tk.desk) : r.tk.workedDesk != null ? `(${r.tk.workedDesk})` : "") },
    { label: "Piezas de la OP", width: 9, type: "int", value: (r) => r.tk.units },
    { label: "Productos", width: 40, value: (r) => taskProductsText(r.tk) },
    { label: "Extra de", width: 11, value: (r) => (r.tk.baseOrderCode ? r.tk.baseOrderCode : "") },
    { label: "Programada", width: 11, value: (r) => ymd(r.tk.scheduledDate) },
    { label: "Inició", width: 16, value: (r) => ymdhm(r.tk.startedAt) },
    { label: "Pausada desde", width: 16, value: (r) => (r.tk.paused ? ymdhm(r.tk.pausedAt) : "") },
    { label: "Atrasada", width: 9, value: (r) => (r.tk.delayed ? "Sí" : ""), style: (r) => (r.tk.delayed ? lateTextStyle : textStyle) },
    { label: "Terminó", width: 16, value: (r) => ymdhm(r.tk.completedAt) },
    { label: "Cuero entregado", width: 9, value: (r) => yesNo(r.tk.leatherDelivered) },
    { label: "Materiales entregados", width: 11, value: (r) => (r.tk.requiresMaterials ? yesNo(r.tk.materialsDelivered) : "No lleva") },
    { label: "Troquelado", width: 10, value: (r) => yesNo(r.tk.dieCutReady) },
  ];
  XLSX.utils.book_append_sheet(wb, buildSheet("Tareas por orden", meta, taskCols, taskRows, null), "Tareas");

  const lineRows = view.orders.flatMap((o) => (o.lines || []).map((l) => ({ o, l })));
  const lineCols = [
    { label: "OP", width: 13, value: (r) => r.o.code, style: () => boldTextStyle },
    { label: "Cliente", width: 22, value: (r) => r.o.customerName || "" },
    { label: "Entrega", width: 11, value: (r) => ymd(r.o.deliveryDate) },
    { label: "Código", width: 11, value: (r) => r.l.productCode || "" },
    { label: "Producto", width: 28, value: (r) => r.l.productName || "" },
    { label: "Color", width: 14, value: (r) => r.l.colorName || "" },
    { label: "Marca", width: 12, value: (r) => r.l.brandName || "" },
    { label: "Pedidas", width: 9, type: "int", value: (r) => r.l.stages?.units, style: () => ({ ...intStyle, font: { bold: true } }) },
    ...stageColumns((r) => r.l.stages),
    { label: "Faltan (pzas)", width: 9, type: "int", value: (r) => missingUnits(r.l.stages) },
    { label: "Horas por pieza", width: 9, type: "dec", value: (r) => r.l.prdTimePerUnit ?? DEFAULT_PRD_HOURS },
    { label: "Horas que faltan", width: 10, type: "dec", value: (r) => lineMissingHours(r.l), style: () => ({ ...decStyle, font: { bold: true } }) },
    { label: "Recibidas en bodega", width: 11, type: "int", value: (r) => r.l.receivedUnits },
    { label: "Extras OPL", width: 9, type: "int", value: (r) => r.l.extraUnits },
  ];
  XLSX.utils.book_append_sheet(wb, buildSheet("Avance por línea de producto", meta, lineCols, lineRows, [
    "TOTAL", "", "", "", "", "", "", t.units, ...stageTotals, missingUnits(t), "", view.totals.missingHours, "", "",
  ]), "Por producto");

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `avance_por_orden_${stamp}.xlsx`);
}
