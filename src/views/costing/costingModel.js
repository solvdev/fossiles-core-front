/**
 * Lógica de la pantalla Costeo de productos (sin React, se prueba sola).
 * El costo del cuero lo calcula solo el back (promedio ponderado móvil); aquí se muestran
 * leatherAvgCost / leatherCost / costSource. No hay promedio de precios de cuero.
 */

export const FLAG_LABELS = {
  SIN_RECETA: { label: "Sin receta", tone: "bad", help: "El producto no tiene BOM: no suma materiales." },
  SIN_MATERIALES: { label: "Receta sin costo", tone: "bad", help: "La receta existe pero sus materiales suman Q 0." },
  MATERIALES_SIN_COSTO: {
    label: "Materiales sin costo",
    tone: "mid",
    help: "Algún material de la receta no tiene costo unitario: no suma.",
  },
  SIN_CUERO: { label: "Sin cuero", tone: "mid", help: "No tiene receta de cuero por color ni consumo en la ficha." },
  SIN_TIEMPO: { label: "Sin tiempo", tone: "mid", help: "Sin horas por pieza: la mano de obra queda en Q 0." },
  COSTO_MANUAL: {
    label: "Costo manual",
    tone: "neutral",
    help: "Costo fijo (reventa o ajuste): reemplaza materiales + cuero + mano de obra.",
  },
};

/** Avisos que dejan el costo incompleto (el costo manual no cuenta como problema). */
export const PROBLEM_FLAGS = ["SIN_RECETA", "SIN_MATERIALES", "MATERIALES_SIN_COSTO", "SIN_CUERO", "SIN_TIEMPO"];

export const PRODUCT_FILTERS = [
  { key: "ALL", label: "Todos" },
  { key: "PROBLEMS", label: "Con datos incompletos" },
  { key: "SIN_TIEMPO", label: "Sin tiempo" },
  { key: "SIN_RECETA", label: "Sin receta" },
  { key: "SIN_MATERIALES", label: "Receta sin costo" },
  { key: "SIN_CUERO", label: "Sin cuero" },
  { key: "COSTO_MANUAL", label: "Costo manual" },
  { key: "CHANGED", label: "Cambió vs. versión vigente" },
];

const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

export const round = (v, d = 2) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return null;
  const f = 10 ** d;
  return Math.round(Number(v) * f) / f;
};

/** Costo por hora = (planilla + bodega) ÷ minutos × 60 (mesas: minutos × número de mesas). */
export const hourlyCost = (payroll, warehouse, minutes, tables = 1) => {
  const m = num(minutes);
  const t = num(tables);
  if (!m || m <= 0 || !t || t <= 0) return 0;
  return round((((num(payroll) || 0) + (num(warehouse) || 0)) / (m * t)) * 60, 4);
};

export const COST_SOURCE_MOVING_AVG = "MOVING_AVG";
export const COST_SOURCE_LIST_AVG_FALLBACK = "LIST_AVG_FALLBACK";

/** El back costea con promedio de lista cuando el cuero aún no tiene recepciones. */
export const isListAvgFallback = (row) => row?.costSource === COST_SOURCE_LIST_AVG_FALLBACK;

/** Costo promedio del cuero que mandó el back (nunca se calcula aquí). */
export const leatherAvgCostOf = (row) => {
  if (!row || row.leatherAvgCost === null || row.leatherAvgCost === undefined || row.leatherAvgCost === "") return null;
  const n = Number(row.leatherAvgCost);
  return Number.isFinite(n) ? n : null;
};

/** ¿El costo actual difiere del de la versión vigente (más de 1 centavo)? */
export const changedVsSaved = (row) =>
  row.savedCost === null || row.savedCost === undefined
    ? true
    : Math.abs(Number(row.totalCost) - Number(row.savedCost)) > 0.01;

export const hasProblem = (row) => (row.flags || []).some((f) => PROBLEM_FLAGS.includes(f));

const normalize = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Filtra productos por texto, categoría, estado (activos) y aviso. */
export const filterProducts = (rows, { search = "", category = "", filter = "ALL", activeOnly = true } = {}) => {
  const q = normalize(search).trim();
  return (rows || []).filter((r) => {
    if (activeOnly && r.status && String(r.status).toUpperCase() !== "A" && String(r.status).toUpperCase() !== "ACTIVE") {
      return false;
    }
    if (category && r.categoryCode !== category) return false;
    if (q && !normalize(`${r.code} ${r.name}`).includes(q)) return false;
    if (filter === "ALL") return true;
    if (filter === "PROBLEMS") return hasProblem(r);
    if (filter === "CHANGED") return changedVsSaved(r);
    return (r.flags || []).includes(filter);
  });
};

/**
 * Vista previa de una fila con cambios sin guardar: horas → mano de obra; costo manual → total.
 * hourly: { mesas, cinchos }. draft: { prdTime?, manualCost?, clearManualCost? }.
 */
export const previewRow = (row, draft, hourly) => {
  if (!draft) return row;
  const isCincho = row.categoryCode === "FOSS";
  const rate = isCincho ? hourly.cinchos : hourly.mesas;
  const hours = draft.prdTime !== undefined ? num(draft.prdTime) || 0 : num(row.prdTime) || 0;
  const laborCost = draft.prdTime !== undefined ? round(hours * (rate || 0), 4) : num(row.laborCost) || 0;
  let manualCost = num(row.manualCost);
  if (draft.clearManualCost) manualCost = null;
  if (draft.manualCost !== undefined && draft.manualCost !== "") manualCost = num(draft.manualCost);
  const base = (num(row.materialCost) || 0) + (num(row.leatherCost) || 0) + laborCost;
  const totalCost = manualCost !== null ? manualCost : round(base, 4);
  const price = num(row.salePrice);
  return {
    ...row,
    prdTime: hours,
    laborCost,
    manualCost,
    totalCost,
    costPct: price && price > 0 ? totalCost / price : null,
  };
};

/** Arma el cuerpo de PUT /products a partir de los borradores (solo campos tocados). */
export const buildProductUpdates = (drafts) =>
  Object.entries(drafts || {})
    .map(([productId, d]) => {
      const u = { productId: Number(productId) };
      if (d.prdTime !== undefined && d.prdTime !== "") u.prdTime = Number(d.prdTime);
      if (d.clearManualCost) u.clearManualCost = true;
      else if (d.manualCost !== undefined && d.manualCost !== "") {
        u.manualCost = Number(d.manualCost);
        if (d.manualNote) u.manualNote = d.manualNote;
      }
      return u;
    })
    .filter((u) => Object.keys(u).length > 1);

/** Resumen de la lista visible: costo promedio y % promedio sobre el precio (solo con precio y costo). */
export const summarize = (rows) => {
  const list = rows || [];
  const withPct = list.filter((r) => num(r.costPct) !== null && num(r.totalCost) > 0);
  const avgPct = withPct.length ? withPct.reduce((a, r) => a + Number(r.costPct), 0) / withPct.length : null;
  const withCost = list.filter((r) => num(r.totalCost) > 0);
  const avgCost = withCost.length ? withCost.reduce((a, r) => a + Number(r.totalCost), 0) / withCost.length : null;
  return {
    count: list.length,
    problems: list.filter(hasProblem).length,
    changed: list.filter(changedVsSaved).length,
    avgPct,
    avgCost,
  };
};

export const filterMaterials = (rows, { search = "", supplier = "", usedOnly = false, leatherOnly = false } = {}) => {
  const q = normalize(search).trim();
  return (rows || []).filter((m) => {
    if (usedOnly && !m.usedInProducts) return false;
    if (leatherOnly && !m.leather) return false;
    if (supplier && (m.supplierName || "Sin proveedor") !== supplier) return false;
    if (q && !normalize(`${m.sku} ${m.name} ${m.supplierName || ""}`).includes(q)) return false;
    return true;
  });
};
