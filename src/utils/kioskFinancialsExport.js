import * as XLSX from "xlsx-js-style";
import { boldFont, thinBorder } from "./kioskReportExcelStyle";
import { MONTHS_ES } from "./financeFormat";
import { FINANCE_GLOSSARY, RESULT_LABELS, breakEvenModeLabel } from "./kioskFinancialsGlossary";

/**
 * Exportación de Finanzas por kiosco.
 *
 * - buildOriginalSheetLayout: función pura que arma la hoja con el layout ORIGINAL de los
 *   Excel de ventas (etiquetas en la columna B, encabezado en la fila 8: 'Fecha' + kioscos
 *   desde la columna C, filas de días, Total, % Participacion, METAS, % DE META, bloque de
 *   costos con tasas y costos fijos, Total Cto Oper., Diferencia Vta, MARGEN,
 *   Punto de Equilibrio y PE DIARIO), cierre con costo total de operación, ventas totales,
 *   utilidad total y % de utilidad, y el resumen de kioscos A / B / C (categoría manual por kiosco).
 * - exportOriginalSheetExcel: escribe el .xlsx con xlsx-js-style.
 * - downloadElementPdf: PDF de un elemento visible (html2canvas + jsPDF, como kioskCashCloseReport).
 */

/** Fila del encabezado (índice 0) => fila 8 de Excel. */
export const HEADER_ROW_INDEX = 7;
/** Índice de la primera columna de kiosco (C). */
export const FIRST_SITE_COL = 2;

/** Categorías de ventas de los kioscos (se asignan a mano en Costos por kiosco > Sitios). */
export const SALES_CATEGORIES = ["A", "B", "C"];
/** Colores del bloque "Kioscos A / B / C" (verde, amarillo, azul). */
const CATEGORY_FILL = { A: "B6D7A8", B: "FFF2CC", C: "CFE2F3" };
/** Columnas del resumen por categoría: etiqueta (B) + ventas, costo, utilidad, % de utilidad y kioscos (C..G). */
const CATEGORY_LAST_COL = FIRST_SITE_COL + 4;

// Formato de moneda Excel con quetzales (positivos y negativos)
const moneyFmt = '"Q"#,##0.00;-"Q"#,##0.00';
const pctFmt = "0.0%";
const dateFmt = "dd/mm/yyyy";

const VARIABLE_BLOCKS = [
  { label: "Costo del Pdcto", rate: "productCostPct", calc: "productCost" },
  { label: "Comision de venta", rate: "salesCommissionPct", calc: "salesCommission" },
  { label: "Comision tarjeta", rate: "cardCommissionPct", calc: "cardCommission" },
  { label: "IVA", rate: "taxPct", calc: "tax" },
];

const excelSerial = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  if (!m) return iso || "";
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) + 25569;
};

const numOrNull = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** Un día sin operación no queda en blanco en el Excel: se escribe 0. */
const numOrZero = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Tasas del mes por sitio desde getKioskConfig(). */
export const ratesBySiteFromConfig = (config, month) => {
  const out = {};
  (config?.sites || []).forEach((s) => {
    const m = (s.months || []).find((x) => x.month === month);
    if (m) out[s.siteId] = m;
  });
  return out;
};

/**
 * @param {object} args
 * @param {number} args.year
 * @param {number} args.month 1..12
 * @param {object} args.matrix respuesta de /daily-matrix
 * @param {object} args.pnl respuesta de /pnl (con `month`)
 * @param {object} args.config respuesta de /config (para tasas)
 * @param {{code:string,name:string}[]} args.categories categorías fijas ordenadas
 * @param {Object<string,string>} [args.siteCategories] siteId -> "A" | "B" | "C" (categoría de ventas manual)
 * @param {object} [args.prevMatrix] /daily-matrix del mismo mes del año anterior (mismos kioscos del filtro); con él
 *   se agregan las columnas de comparativo por día y el comparativo del total.
 * @param {string} [args.today] "YYYY-MM-DD" de hoy: sólo se comparan los días ya cerrados (antes de hoy).
 * @returns {{aoa: any[][], rows: {kind:string, fmt:string}[], colCount:number, siteCount:number,
 *   totalCol:number, cumCol:number, prevCol:number|null, headerRow:number, sheetName:string}}
 */
export const buildOriginalSheetLayout = ({
  year,
  month,
  matrix,
  pnl,
  config,
  categories = [],
  siteCategories = {},
  prevMatrix = null,
  today = null,
}) => {
  // Categoría de ventas (A, B o C) de cada kiosco: dato manual de Costos por kiosco > Sitios
  const categoryOfId = (siteId) => {
    const c = String(siteCategories[siteId] ?? siteCategories[String(siteId)] ?? "").toUpperCase();
    return SALES_CATEGORIES.includes(c) ? c : "";
  };
  const categoryRank = (siteId) => {
    const i = SALES_CATEGORIES.indexOf(categoryOfId(siteId));
    return i === -1 ? SALES_CATEGORIES.length : i;
  };
  // Columnas agrupadas por categoría (A, B, C y al final sin categoría); dentro de cada una, el orden original
  const sites = (matrix?.sites && matrix.sites.length ? matrix.sites : pnl?.sites || [])
    .map((s, i) => ({ siteId: s.siteId, name: s.name, i }))
    .sort((a, b) => categoryRank(a.siteId) - categoryRank(b.siteId) || a.i - b.i)
    .map(({ siteId, name }) => ({ siteId, name }));
  const siteCount = sites.length;
  const totalCol = FIRST_SITE_COL + siteCount;
  const cumCol = totalCol + 1;
  // Comparativo contra el año anterior: mismo día, diferencia y % (a la derecha del acumulado)
  const hasCompare = !!prevMatrix;
  const prevYear = year - 1;
  const prevCol = hasCompare ? cumCol + 1 : null;
  const diffCol = hasCompare ? cumCol + 2 : null;
  const varCol = hasCompare ? cumCol + 3 : null;
  const lastMainCol = hasCompare ? varCol : cumCol;
  const colCount = Math.max(lastMainCol + 1, CATEGORY_LAST_COL + 1);

  const pnlBySite = {};
  (pnl?.sites || []).forEach((s) => {
    pnlBySite[s.siteId] = s;
  });
  const rates = ratesBySiteFromConfig(config, month);
  const totals = pnl?.totals || {};

  const aoa = [];
  const rows = [];
  // meta.wide: la fila usa columnas más allá del acumulado; meta.cellFmt: formato propio por columna.
  const push = (kind, fmt, cells, meta = {}) => {
    const row = new Array(colCount).fill(null);
    Object.entries(cells).forEach(([col, value]) => {
      row[Number(col)] = value === undefined ? null : value;
    });
    aoa.push(row);
    rows.push({ kind, fmt, ...meta });
  };

  const monthName = (MONTHS_ES[month - 1] || "").toUpperCase();

  // Filas 1..7 (título y contexto).
  push("blank", "text", {});
  push("title", "text", { 1: "REPORTE DE VENTAS Y COSTOS POR KIOSCO" });
  push("blank", "text", {});
  push("subtitle", "text", { 1: `MES: ${monthName} ${year}` });
  push("note", "text", { 1: "Montos en quetzales (Q), IVA incluido. Celda vacía = sin dato; 0 = venta cero." });
  push(
    "note",
    "text",
    hasCompare
      ? {
          1: `Comparativo: cada día contra la misma fecha de ${prevYear} (mismos kioscos del filtro). El total compara sólo los días ya cerrados. Kioscos ordenados por categoría A, B, C.`,
        }
      : {}
  );
  push("blank", "text", {});

  // Fila 8: encabezado.
  const header = { 1: "Fecha", [totalCol]: "Total por día", [cumCol]: "Acumulado" };
  if (hasCompare) {
    header[prevCol] = `Mismo día ${prevYear}`;
    header[diffCol] = `Diferencia vs ${prevYear}`;
    header[varCol] = `% vs ${prevYear}`;
  }
  sites.forEach((s, i) => {
    header[FIRST_SITE_COL + i] = s.name;
  });
  push("header", "text", header, { cmp: hasCompare });

  // Ventas del año anterior por "MM-DD" (el 29 de febrero no tiene par).
  const prevByMonthDay = {};
  (prevMatrix?.days || []).forEach((d) => {
    if (d && d.date) prevByMonthDay[String(d.date).slice(5, 10)] = numOrZero(d.total);
  });
  // Un día cuenta para el comparativo si ya cerró (antes de hoy) y existe en el año anterior.
  const isClosed = (iso) => !today || String(iso || "").slice(0, 10) < today;
  let compareCur = 0;
  let comparePrev = 0;
  const growth = (cur, prev) => (prev > 0 ? (cur - prev) / prev : null);

  // Filas de días.
  (matrix?.days || []).forEach((day) => {
    const cells = { 1: excelSerial(day.date), [totalCol]: numOrZero(day.total), [cumCol]: numOrZero(day.cumulative) };
    sites.forEach((s, i) => {
      const v = day.values ? day.values[s.siteId] ?? day.values[String(s.siteId)] : null;
      cells[FIRST_SITE_COL + i] = numOrZero(v);
    });
    if (hasCompare) {
      const prev = prevByMonthDay[String(day.date || "").slice(5, 10)];
      if (prev !== undefined && isClosed(day.date)) {
        const cur = numOrZero(day.total);
        compareCur += cur;
        comparePrev += prev;
        cells[prevCol] = prev;
        cells[diffCol] = cur - prev;
        cells[varCol] = growth(cur, prev);
      }
    }
    push("date", "money", cells, { cmp: hasCompare, cellFmt: hasCompare ? { [varCol]: "pct" } : undefined });
  });

  const perSite = (label, kind, fmt, getSite, totalValue, cumValue) => {
    const cells = { 1: label, [totalCol]: totalValue === undefined ? null : totalValue };
    if (cumValue !== undefined) cells[cumCol] = cumValue;
    sites.forEach((s, i) => {
      cells[FIRST_SITE_COL + i] = numOrNull(getSite(s));
    });
    push(kind, fmt, cells);
  };

  const P = (s) => pnlBySite[s.siteId] || {};
  const R = (s) => rates[s.siteId] || {};

  // Total y participación / metas.
  const siteTotals = matrix?.siteTotals || {};
  perSite(
    "Total",
    "total",
    "money",
    (s) => siteTotals[s.siteId] ?? siteTotals[String(s.siteId)] ?? P(s).sales,
    numOrNull(matrix?.grandTotal ?? totals.sales)
  );
  if (hasCompare) {
    // Total del mes (días cerrados) contra las mismas fechas del año anterior
    const totalRow = aoa[aoa.length - 1];
    totalRow[prevCol] = comparePrev;
    totalRow[diffCol] = compareCur - comparePrev;
    totalRow[varCol] = growth(compareCur, comparePrev);
    Object.assign(rows[rows.length - 1], { cmp: true, cellFmt: { [varCol]: "pct" } });
  }
  perSite("% Participación", "pct", "pct", (s) => P(s).participationPct, numOrNull(totals.participationPct));
  perSite("METAS", "money", "money", (s) => P(s).goal, numOrNull(totals.goal));
  perSite("% DE META", "pct", "pct", (s) => P(s).goalPct, numOrNull(totals.goalPct));
  const categoryOf = (s) => categoryOfId(s.siteId);
  const categoryCells = { 1: "CATEGORÍA VENTAS" };
  sites.forEach((s, i) => {
    categoryCells[FIRST_SITE_COL + i] = categoryOf(s);
  });
  push("category", "text", categoryCells);

  push("blank", "text", {});
  push("section", "text", { 1: "COSTOS" });
  push("section", "text", { 1: "Costos Variables" });
  // El costo del producto usa el % efectivo del P&L: costo real de lo vendido (versión de costos vigente en
  // la fecha de cada venta) más el % estimado solo en lo que no tiene costo. Sin versiones, es el % configurado.
  const effectiveRate = (b, s) =>
    b.rate === "productCostPct" && P(s).variable?.productCostPct != null ? P(s).variable.productCostPct : R(s)[b.rate];
  VARIABLE_BLOCKS.forEach((b) => {
    perSite(
      b.label,
      "rate",
      "pct",
      (s) => effectiveRate(b, s),
      b.rate === "productCostPct" ? numOrNull(totals.variable?.productCostPct) : null
    );
    perSite("", "calc", "money", (s) => P(s).variable?.[b.calc], numOrNull(totals.variable?.[b.calc]));
  });
  // Bono por meta de la encargada (Q500 desde 90 % de la meta, Q800 desde 100 %; desde septiembre 2026)
  perSite("Bono por meta", "calc", "money", (s) => P(s).variable?.bonus, numOrNull(totals.variable?.bonus));
  perSite("Total costos variables", "subtotal", "money", (s) => P(s).variable?.total, numOrNull(totals.variable?.total));

  push("section", "text", { 1: "Costos Fijos" });
  categories.forEach((c) => {
    perSite(
      c.name,
      "calc",
      "money",
      (s) => P(s).fixed?.byCategory?.[c.code],
      numOrNull(totals.fixed?.byCategory?.[c.code])
    );
  });
  perSite("Total costos fijos", "subtotal", "money", (s) => P(s).fixed?.total, numOrNull(totals.fixed?.total));

  perSite(RESULT_LABELS.totalCost, "grand", "money", (s) => P(s).totalCost, numOrNull(totals.totalCost));
  perSite(
    `${RESULT_LABELS.profit} (${RESULT_LABELS.profitFormula})`,
    "grand",
    "money",
    (s) => P(s).difference,
    numOrNull(totals.difference)
  );
  perSite(
    `${RESULT_LABELS.margin} (${RESULT_LABELS.marginFormula})`,
    "grand",
    "pct",
    (s) => P(s).margin,
    numOrNull(totals.margin)
  );
  perSite(
    `${RESULT_LABELS.breakEven} (${breakEvenModeLabel(pnl?.breakEvenMode)})`,
    "grand",
    "money",
    (s) => P(s).breakEven,
    numOrNull(totals.breakEven)
  );
  perSite(RESULT_LABELS.breakEvenDaily, "grand", "money", (s) => P(s).breakEvenDaily, numOrNull(totals.breakEvenDaily));

  // Fin del P&L por kiosco (Punto de equilibrio diario).
  const pnlRowCount = aoa.length;

  // Cierre: totales de todos los kioscos.
  push("blank", "text", {});
  const summary = (label, value, fmt) => push("summary", fmt, { 1: label, [FIRST_SITE_COL]: value });
  summary("Costo total de operación", numOrNull(totals.totalCost), "money");
  summary("Ventas totales", numOrNull(matrix?.grandTotal ?? totals.sales), "money");
  if (hasCompare) {
    summary(`Ventas ${prevYear} (mismas fechas)`, comparePrev, "money");
    summary(`Diferencia vs ${prevYear}`, compareCur - comparePrev, "money");
    summary(`% vs ${prevYear}`, growth(compareCur, comparePrev), "pct");
  }
  push("blank", "text", {});
  summary("Utilidad total", numOrNull(totals.difference), "money");
  summary("% de utilidad", numOrNull(totals.margin), "pct");

  // Resumen por categoría de ventas (A, B, C) con los kioscos que tengan esa categoría.
  push("blank", "text", {});
  const catCol = (n) => FIRST_SITE_COL + n;
  push(
    "catheader",
    "text",
    {
      1: "Categoría de ventas",
      [catCol(0)]: "Ventas",
      [catCol(1)]: "Costo de operación",
      [catCol(2)]: "Utilidad",
      [catCol(3)]: "% de utilidad",
      [catCol(4)]: "Kioscos",
    },
    { wide: true }
  );
  const catRows = [...SALES_CATEGORIES, ""].map((letter) => {
    const members = sites.filter((s) => categoryOf(s) === letter);
    const sum = (key) => members.reduce((acc, s) => acc + (numOrNull(P(s)[key]) ?? 0), 0);
    const sales = sum("sales");
    const cost = sum("totalCost");
    const profit = sum("difference");
    return {
      letter,
      count: members.length,
      sales,
      cost,
      profit,
      margin: sales > 0 ? profit / sales : null,
    };
  });
  const anyCategorized = catRows.some((r) => r.letter && r.count > 0);
  catRows.forEach((r) => {
    if (!r.letter && !(anyCategorized && r.count > 0)) return; // "Sin categoría" sólo si hay kioscos sin asignar
    push(
      r.letter ? `cat${r.letter}` : "cat0",
      "money",
      {
        1: r.letter ? `Kioscos ${r.letter}` : "Kioscos sin categoría",
        [catCol(0)]: r.sales,
        [catCol(1)]: r.cost,
        [catCol(2)]: r.profit,
        [catCol(3)]: r.margin,
        [catCol(4)]: r.count,
      },
      { wide: true, cellFmt: { [catCol(3)]: "pct", [catCol(4)]: "count" } }
    );
  });
  push("note", "text", { 1: "La categoría A, B o C de cada kiosco se asigna a mano en Costos por kiosco > Sitios." });

  // Filas del reporte propiamente dicho; lo que sigue es el glosario.
  const coreRowCount = aoa.length;
  push("blank", "text", {});
  push("section", "text", { 1: "GLOSARIO" });
  FINANCE_GLOSSARY.forEach((g) => push("glossary", "text", { 1: g.term, [FIRST_SITE_COL]: g.definition }));

  return {
    pnlRowCount,
    coreRowCount,
    aoa,
    rows,
    colCount,
    siteCount,
    totalCol,
    cumCol,
    prevCol,
    lastMainCol,
    headerRow: HEADER_ROW_INDEX,
    sheetName: `Reporte de Vtas ${String(month).padStart(2, "0")}-${year}`,
  };
};

const fillGray = { fgColor: { rgb: "D9D9D9" } };
const fillLight = { fgColor: { rgb: "F2F2F2" } };
const fillBlue = { fgColor: { rgb: "B4C6E7" } };
const baseFont = { name: "Calibri", sz: 11, color: { rgb: "000000" } };
const countFmt = "0";

/** Escribe y descarga el .xlsx con el layout original. */
export const exportOriginalSheetExcel = (args) => {
  const layout = buildOriginalSheetLayout(args);
  const { aoa, rows, colCount, totalCol, cumCol, prevCol, lastMainCol, headerRow, sheetName } = layout;
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  rows.forEach((row, r) => {
    for (let c = 1; c < colCount; c += 1) {
      // Con pocos kioscos las columnas extra sólo se usan en el resumen por categoría;
      // las del comparativo con el año anterior, sólo en el encabezado, los días y el total.
      if (c > cumCol && !row.wide && !(row.cmp && c <= lastMainCol)) continue;
      const isCompareCol = prevCol !== null && c >= prevCol && c <= lastMainCol && !!row.cmp;
      const addr = XLSX.utils.encode_cell({ r, c });
      if (!ws[addr]) ws[addr] = { t: "s", v: "" };
      const cell = ws[addr];
      const isLabel = c === 1;
      const isNumeric = !isLabel && cell.t === "n";
      const isTotalCol = c === totalCol || c === cumCol;

      // Formato numérico por tipo de fila (la fecha va en la columna B).
      if (cell.t === "n") {
        if (row.kind === "date" && isLabel) cell.z = dateFmt;
        else if (row.cellFmt && row.cellFmt[c]) cell.z = row.cellFmt[c] === "pct" ? pctFmt : countFmt;
        else cell.z = row.fmt === "pct" ? pctFmt : moneyFmt;
      }

      const style = { font: baseFont, alignment: {} };
      const isCategoryBlock = ["catA", "catB", "catC", "cat0"].includes(row.kind);
      const bordered =
        ["header", "date", "total", "pct", "rate", "calc", "subtotal", "grand", "section", "category", "summary", "catheader"].includes(row.kind) ||
        isCategoryBlock;
      if (bordered) style.border = thinBorder;
      if (row.kind === "title") style.font = { ...boldFont, sz: 14 };
      if (row.kind === "subtitle") style.font = { ...boldFont, sz: 12 };
      if (row.kind === "note") style.font = { ...baseFont, italic: true, color: { rgb: "666666" } };
      if (row.kind === "glossary") {
        style.alignment = { wrapText: true, vertical: "top" };
        if (isLabel) style.font = boldFont;
      }
      if (row.kind === "category") {
        // Letra A/B/C de cada kiosco, centrada y con el color de su categoría
        style.font = boldFont;
        style.alignment = { horizontal: "center" };
        if (!isLabel && CATEGORY_FILL[cell.v]) style.fill = { fgColor: { rgb: CATEGORY_FILL[cell.v] } };
      } else if (row.kind === "summary") {
        style.font = boldFont;
        style.fill = fillLight;
      } else if (row.kind === "catheader") {
        style.font = boldFont;
        style.fill = fillGray;
        style.alignment = { horizontal: "center", vertical: "center", wrapText: true };
      } else if (isCategoryBlock) {
        style.font = boldFont;
        if (row.kind !== "cat0") style.fill = { fgColor: { rgb: CATEGORY_FILL[row.kind.slice(3)] } };
      } else if (row.kind === "header") {
        style.font = boldFont;
        style.fill = fillGray;
        style.alignment = { horizontal: "center", vertical: "center", wrapText: true };
      } else if (row.kind === "section") {
        style.font = boldFont;
        style.fill = fillBlue;
      } else if (["total", "subtotal", "grand"].includes(row.kind)) {
        style.font = boldFont;
        style.fill = fillLight;
      }
      if (isTotalCol && ["date", "calc"].includes(row.kind)) style.font = boldFont;
      if (!isLabel && bordered && !["header", "category", "catheader"].includes(row.kind)) {
        style.alignment = { horizontal: "right" };
      }
      if (isLabel && row.kind === "category") style.alignment = { horizontal: "left" };
      if (isLabel && row.kind === "date") style.alignment = { horizontal: "left" };
      // Diferencias negativas en rojo (sin depender sólo del color: el signo '-' del número se conserva).
      if (isNumeric && row.kind === "grand" && cell.v < 0) style.font = { ...boldFont, color: { rgb: "C00000" } };
      if (isCompareCol) {
        style.border = thinBorder;
        if (row.kind === "header") style.fill = { fgColor: { rgb: "FCE4D6" } };
        // Caída contra el año anterior en rojo (el signo '-' se conserva)
        if (isNumeric && c > prevCol && cell.v < 0) style.font = { ...style.font, color: { rgb: "C00000" } };
      }
      cell.s = style;
    }
  });

  ws["!cols"] = [
    { wch: 2 },
    { wch: 48 },
    ...Array.from({ length: totalCol - FIRST_SITE_COL }, () => ({ wch: 14 })),
    { wch: 16 },
    { wch: 16 },
    ...(prevCol !== null ? [{ wch: 16 }, { wch: 16 }, { wch: 12 }] : []),
  ];
  ws["!rows"] = [];
  ws["!rows"][headerRow] = { hpt: 32 };
  // Glosario: la definición ocupa varias columnas combinadas (texto envuelto) y la fila se alta según su largo.
  const mergeEnd = Math.min(colCount - 1, FIRST_SITE_COL + 7);
  ws["!merges"] = [];
  rows.forEach((row, r) => {
    if (row.kind !== "glossary") return;
    ws["!merges"].push({ s: { r, c: FIRST_SITE_COL }, e: { r, c: mergeEnd } });
    const text = String(aoa[r][FIRST_SITE_COL] || "");
    ws["!rows"][r] = { hpt: 15 * Math.max(1, Math.ceil(text.length / 100)) };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const fileName = `Finanzas_Kioscos_${args.year}-${String(args.month).padStart(2, "0")}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
};

/**
 * PDF (apaisado) de un elemento visible. Las áreas con scroll se expanden en el clon para
 * capturar tablas completas; los gráficos (canvas) se copian tal cual.
 */
export const downloadElementPdf = async (element, { title, filename }) => {
  if (!element) return false;
  const [{ jsPDF }, html2canvasModule] = await Promise.all([import("jspdf"), import("html2canvas")]);
  const html2canvas = html2canvasModule.default || html2canvasModule;

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: "#ffffff",
    windowWidth: Math.max(element.scrollWidth, 1100),
    onclone: (doc) => {
      doc.querySelectorAll(".kfin-scroll").forEach((el) => {
        el.style.overflow = "visible";
        el.style.maxHeight = "none";
      });
      doc.querySelectorAll(".kfin-noprint").forEach((el) => {
        el.style.display = "none";
      });
      doc.querySelectorAll(".kfin-table th, .kfin-table td").forEach((el) => {
        el.style.position = "static";
      });
    },
  });

  const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "letter" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 28;
  const headerH = title ? 22 : 0;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2 - headerH;
  const imgHeight = (canvas.height * usableWidth) / canvas.width;

  let offset = 0;
  let first = true;
  while (offset < imgHeight - 0.5) {
    if (!first) pdf.addPage();
    if (title) {
      pdf.setFontSize(11);
      pdf.setTextColor(60);
      pdf.text(title, margin, margin + 8);
    }
    // Recorta la porción de la imagen que corresponde a esta página.
    const sliceH = Math.min(usableHeight, imgHeight - offset);
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = Math.max(1, Math.round((sliceH * canvas.width) / usableWidth));
    const ctx = slice.getContext("2d");
    ctx.drawImage(
      canvas,
      0,
      Math.round((offset * canvas.width) / usableWidth),
      canvas.width,
      slice.height,
      0,
      0,
      slice.width,
      slice.height
    );
    pdf.addImage(slice.toDataURL("image/png"), "PNG", margin, margin + headerH, usableWidth, sliceH);
    offset += usableHeight;
    first = false;
  }
  pdf.save(filename);
  return true;
};

/* ------------------------------------------------------------------ */
/* Proyecciones (Excel)                                                */
/* ------------------------------------------------------------------ */

const MONTHS_SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const GROWTH_SOURCE = { SITE: "propio", COMPANY: "global", OVERRIDE: "fijo", NONE: "sin base" };
const METHOD = { WEEKDAY: "Promedio por día de la semana", RUN_RATE: "Promedio diario del mes", INSUFFICIENT: "Sin historia suficiente" };

const numOrBlank = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
/** Meta sugerida: la proyección redondeada al múltiplo de 100 más cercano (Q). */
export const roundSuggestedGoal = (value) => (value === null || value === undefined ? null : Math.round(Number(value) / 100) * 100);
const growthText = (factor) => {
  const pct = (Number(factor) - 1) * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(1)} %`;
};

/**
 * Hojas del Excel de proyecciones (función pura): cierre del mes, proyección del año siguiente, metas sugeridas y
 * notas del método. Cada hoja trae `aoa`, `header` (índice de la fila de encabezado), `pctCols` (columnas en %) y
 * `widths`.
 */
export const buildForecastSheets = ({ monthEnd, nextYear }) => {
  const sheets = [];
  const note = "Proyección sencilla y explicable: no considera feriados, promociones, cierres extraordinarios, cambios de precio ni inflación.";

  if (monthEnd) {
    const monthName = MONTHS_ES[monthEnd.month - 1] || "";
    const aoa = [
      ["CIERRE PROYECTADO DEL MES"],
      [`${monthName} ${monthEnd.year} · datos al ${monthEnd.asOf} · ${monthEnd.daysElapsed} días completos, ${monthEnd.daysRemaining} por proyectar (incluye hoy)`],
      ["Cada día esperado = promedio de ese día de la semana en las últimas 8 semanas. Rango del 80 %. P&L con los costos y tasas vigentes de cada kiosco."],
      [note],
      [],
      ["Kiosco", "Ventas al día", "Cierre proyectado", "Rango bajo (80 %)", "Rango alto (80 %)", "Meta", "% meta al cierre", "Utilidad proyectada", "Margen proyectado", "Método"],
    ];
    const header = aoa.length - 1;
    (monthEnd.sites || []).forEach((s) => {
      aoa.push([
        s.name, numOrBlank(s.actualToDate), numOrBlank(s.projected), numOrBlank(s.low), numOrBlank(s.high),
        numOrBlank(s.goal), numOrBlank(s.goalPctProjected), numOrBlank(s.difference), numOrBlank(s.margin), METHOD[s.method] || s.method,
      ]);
    });
    const t = monthEnd.totals || {};
    aoa.push([
      "Total", numOrBlank(t.actualToDate), numOrBlank(t.projected), null, null, numOrBlank(t.goal),
      numOrBlank(t.goalPctProjected), numOrBlank(t.difference), numOrBlank(t.margin), null,
    ]);
    sheets.push({ name: "Cierre del mes", aoa, header, pctCols: [6, 8], widths: [30, 16, 18, 18, 18, 14, 16, 18, 16, 32] });
  }

  if (nextYear) {
    const aoa = [
      [`PROYECCIÓN DE VENTAS ${nextYear.targetYear}`],
      [`Cada mes de ${nextYear.targetYear} = el mismo mes de ${nextYear.baseYear} (real; proyectado en el mes en curso y los que faltan) × el crecimiento. Datos al ${nextYear.asOf}.`],
      [
        nextYear.growthMode === "OVERRIDE"
          ? `Crecimiento fijo para todos los kioscos: ${growthText(1 + Number(nextYear.overrideGrowthPct) / 100)}.`
          : `Crecimiento por kiosco (mismas fechas contra ${nextYear.baseYear}); sin base comparable se usa el global: ${
              nextYear.companyGrowthFactor === null || nextYear.companyGrowthFactor === undefined ? "—" : growthText(nextYear.companyGrowthFactor)
            }.`,
      ],
      ["Los meses marcados con * se estimaron con el nivel del kiosco × el índice estacional (el kiosco aún no tenía ese mes el año anterior)."],
      [note],
      [],
      ["Kiosco", "Crecimiento", "Origen", ...MONTHS_SHORT, `Total ${nextYear.targetYear}`, `Real + proy. ${nextYear.baseYear}`, "Utilidad proyectada", "Margen proyectado"],
    ];
    const header = aoa.length - 1;
    (nextYear.sites || []).forEach((s) => {
      aoa.push([
        s.name, numOrBlank(s.growthFactor) === null ? null : Number(s.growthFactor) - 1,
        `${GROWTH_SOURCE[s.growthSource] || s.growthSource}${s.growthCapped ? " (limitado)" : ""}`,
        ...(s.months || []).map((m) => numOrBlank(m.sales)),
        numOrBlank(s.sales), numOrBlank(s.baseSales), numOrBlank(s.difference), numOrBlank(s.margin),
      ]);
    });
    const t = nextYear.totals;
    aoa.push([
      "Total", null, null, ...((t && t.months) || []).map((m) => numOrBlank(m.sales)),
      t ? numOrBlank(t.sales) : null, t ? numOrBlank(t.baseSales) : null, t ? numOrBlank(t.difference) : null, t ? numOrBlank(t.margin) : null,
    ]);
    // Los meses estimados llevan * en una columna aparte de notas (el valor se mantiene numérico)
    const estimatedNotes = (nextYear.sites || [])
      .filter((s) => (s.months || []).some((m) => m.estimated))
      .map((s) => `${s.name}: ${(s.months || []).filter((m) => m.estimated).map((m) => MONTHS_SHORT[m.month - 1]).join(", ")}`);
    if (estimatedNotes.length) {
      aoa.push([]);
      aoa.push(["* Meses estimados"]);
      estimatedNotes.forEach((line) => aoa.push([line]));
    }
    if (nextYear.skippedSites && nextYear.skippedSites.length) {
      aoa.push([]);
      aoa.push([`Sin historia suficiente (menos de 2 meses), no se proyectan: ${nextYear.skippedSites.join(", ")}`]);
    }
    sheets.push({
      name: `Proyección ${nextYear.targetYear}`, aoa, header, pctCols: [1, 3 + 12 + 3],
      widths: [30, 13, 16, ...Array(12).fill(13), 16, 18, 18, 16],
    });

    const goals = [
      [`METAS SUGERIDAS ${nextYear.targetYear}`],
      [`Proyección de ventas redondeada a Q100. Punto de partida para capturar en Metas de Kioskos; revísala kiosco por kiosco.`],
      [],
      ["Kiosco", ...MONTHS_SHORT, `Total ${nextYear.targetYear}`],
    ];
    const goalsHeader = goals.length - 1;
    const totalsByMonth = new Array(12).fill(0);
    (nextYear.sites || []).forEach((s) => {
      const rounded = (s.months || []).map((m) => roundSuggestedGoal(m.sales));
      rounded.forEach((v, i) => {
        totalsByMonth[i] += v || 0;
      });
      goals.push([s.name, ...rounded, rounded.reduce((a, v) => a + (v || 0), 0)]);
    });
    goals.push(["Total", ...totalsByMonth, totalsByMonth.reduce((a, v) => a + v, 0)]);
    sheets.push({ name: "Metas sugeridas", aoa: goals, header: goalsHeader, pctCols: [], widths: [30, ...Array(12).fill(12), 16] });
  }
  return sheets;
};

/** Escribe y descarga el Excel de proyecciones. */
export const exportForecastExcel = ({ monthEnd, nextYear }) => {
  const sheets = buildForecastSheets({ monthEnd, nextYear });
  const wb = XLSX.utils.book_new();
  sheets.forEach((sheet) => {
    const ws = XLSX.utils.aoa_to_sheet(sheet.aoa);
    sheet.aoa.forEach((row, r) => {
      row.forEach((value, c) => {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = ws[addr];
        if (!cell) return;
        if (r === 0) {
          cell.s = { font: { ...boldFont, sz: 14 } };
        } else if (r === sheet.header) {
          cell.s = { font: boldFont, fill: fillGray, border: thinBorder, alignment: { horizontal: c === 0 ? "left" : "center", wrapText: true } };
        } else if (r > sheet.header && row.length > 1) {
          const isTotal = row[0] === "Total";
          const style = { border: thinBorder, font: isTotal ? boldFont : baseFont };
          if (cell.t === "n") {
            cell.z = sheet.pctCols.includes(c) ? pctFmt : moneyFmt;
            style.alignment = { horizontal: "right" };
          }
          if (isTotal) style.fill = fillLight;
          cell.s = style;
        } else if (r > 0 && r < sheet.header) {
          cell.s = { font: { ...baseFont, italic: true, color: { rgb: "666666" } } };
        }
      });
    });
    ws["!cols"] = sheet.widths.map((wch) => ({ wch }));
    ws["!rows"] = [];
    ws["!rows"][sheet.header] = { hpt: 32 };
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  });
  const year = nextYear ? nextYear.targetYear : monthEnd ? monthEnd.year : "";
  const fileName = `Finanzas_Kioscos_Proyeccion_${year}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
};
