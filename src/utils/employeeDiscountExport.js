import * as XLSX from "xlsx-js-style";

/**
 * «Reporte de Descuentos en Kioscos» por quincena, con el formato del libro de contabilidad: hoja de detalle (Kiosco,
 * Cargo, Nombre, Concepto, Descripción, Unidades, Precio, Total, Quincena de cobro, Año, Observaciones) y hoja Resumen
 * (Kiosco › Nombre › Concepto › Descripción). Los descuentos los escribe contabilidad a mano, para cualquier empleado.
 */

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
/** Cargos fijos que se eligen en cada descuento (igual que en el back). */
export const ROLES = ["Vendedora", "Suplente", "Facturación", "Venta en Línea", "Control de Calidad", "Supervisoras", "Operaciones", "Contabilidad", "Recepción", "Bodega de Despacho"];
/** Áreas que no son kiosco, como en la lista del libro de contabilidad. */
export const AREAS = ["Oficina", "Contabilidad", "Venta en Línea", "Producción", "Operaciones", "Bodega de Despacho", "Supervisión"];
/** Conceptos de la lista del libro de contabilidad (también se puede escribir otro). */
export const CONCEPTS = [
  "Faltante mercaderia",
  "Sobrante de Mercaderia",
  "Faltante empaque",
  "Sobrante empaque",
  "Cruce de Mercaderia",
  "cruce de empaque",
  "Cruce de precios de mercaderia",
  "Cruce de precios de empaque",
  "Empaque duplicado",
  "Mal uso de empaque",
  "Mercaderia en mal estado",
  "Mal control de calidad",
  "Mal despacho de mercaderia",
  "Ingreso de datos incorrectos dentro del inventario",
  "Por no colocar los datos completos de la mercaderia que conto en fisico",
  "Por mal correccion en inventario anterior.",
  "Error al enviar inventario",
  "no operar salida de mercaderia en inventario",
  "Operar envio con codigo de producto incorrecto",
  "Facturación incorrecta",
  "Facturas no Certificadas (Falta de Firma)",
  "Factura sin NIT",
  "Duplicar facturación",
  "cobro impuesto por no anular factura ",
  "Cobro de impuesto por Fact. Incorrecta.",
  "Por no dictar facturas a area operacional",
  "Boletas no dictadas a operaciones",
  "Boletas con Info. Incompleta ",
  "Boletas con Info. Incorrecta",
  "Boletas mal redactadas",
  "Boletas no operada.",
  "Boleta mal operada",
  "Boletas con tachones",
  "Boletas Mal Dictada a Supervisora.",
  "Por duplicar Boleta de Devo. ",
  "Mal Cobro en Boletas de Cambio",
  "Boleta de Cambio Mal Cobrada",
  "Boleta de Cambio con diferencia no Facturado.",
  "Cupon de Cambios mal Redactado",
  "Descuadre caja chica",
  "Faltante de Caja Chica",
  "Descuadre bouchers",
  "Por no traer correcto el cuadre de vouchers",
  "Descuadre ventas",
  "Descuadre gastos general",
  "Faltante efectivo",
  "Sobrante efectivo",
  "Faltante Efectivo / Ventas",
  "Reintegro de Efectivo",
  "Por mandar un cuadre diferente a lo que la papeleria establece, (faltando papeleria que compruebe el cuadre de la liquidacion)",
  "Por no hacer la revisión correccta en papeleria fisica",
  "Por extravio de documentos",
  "Mal Cobro en Tarjeta de Credito o Debito",
  "Cobro de Tarjeta Robada",
  "Por % de tarjeta",
  "Cobro de comision de tarjeta",
  "Faltante general de tarjetas e impuesto",
  "Reembolso por mal Cobro",
  "Por no reportar completo el cambio de $ a Q ",
  "Por mal cobro de promocion de verano",
  "no cobrar envio a cliente",
  "Cobro de Guia",
  "Cobro de Guia Guatex ",
  "Cobro de Exceso de Taxi",
  "Gasto con factura incompleta",
  "compras incorrectas",
  "compras de librería no autorizadas",
  "Llamadas personales",
  "Multa uso de teléfono",
  "Cobros interes por Mora pagos atrasados",
  "Cobro de reconexion de luz",
  "Perdida de mobiliario y equipo ",
  "Día de descuento por no presentarse a laborar",
  "Vales_Anticipo de planilla",
  "Pago de Vacaciones",
  "Complemento de Pago",
];
export const DETAIL_HEADERS = ["Kiosco", "Cargo", "Nombre", "Concepto", "Descripción", "Unidades", "Precio Unitario", "Total", "Quincena de cobro", "Año", "Observaciones "];
const MONEY = '_-[$Q-100A]* #,##0.00_-;\\-[$Q-100A]* #,##0.00_-;_-[$Q-100A]* "-"??_-;_-@_-';

const ymd = (value) => (value ? String(value).slice(0, 10) : "");
const pad = (n) => String(n).padStart(2, "0");
export const dmy = (value) => (value ? `${ymd(value).slice(8, 10)}/${ymd(value).slice(5, 7)}/${ymd(value).slice(0, 4)}` : "");
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ───────── Quincenas ─────────

/** Quincena como «AAAA-MM-1» (del 1 al 15) o «AAAA-MM-2» (del 16 al fin de mes). */
export function quincenaOf(dateValue) {
  const d = ymd(dateValue);
  return `${d.slice(0, 7)}-${Number(d.slice(8, 10)) <= 15 ? 1 : 2}`;
}

export function shiftQuincena(id, step) {
  const [y, m, h] = id.split("-").map(Number);
  const index = (y * 12 + (m - 1)) * 2 + (h - 1) + step;
  const half = (index % 2) + 1;
  const months = Math.floor(index / 2);
  return `${Math.floor(months / 12)}-${pad((months % 12) + 1)}-${half}`;
}

export function quincenaInfo(id) {
  const [y, m, h] = id.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const month = MONTHS[m - 1];
  const ordinal = h === 1 ? "Primera" : "Segunda";
  return {
    id,
    year: y,
    month: m,
    half: h,
    from: `${y}-${pad(m)}-${h === 1 ? "01" : "16"}`,
    to: `${y}-${pad(m)}-${h === 1 ? "15" : pad(last)}`,
    /** «Primera Quincena Diciembre 26», como en la celda Fecha de la hoja. */
    label: `${ordinal} Quincena ${month} ${String(y).slice(2)}`,
    /** Título del Resumen; «en Kioscos» solo si todo es de kioscos, como en el libro. */
    title: (onlyKiosks) => `Reporte de Descuentos${onlyKiosks ? " en Kioscos" : ""} ${ordinal} Quincena de ${month} ${y}`,
    short: `${h === 1 ? "1 al 15" : `16 al ${last}`} de ${month.toLowerCase()} ${y}`,
  };
}

/** «Diciembre 1.», como en la columna Quincena de cobro. */
export const chargeLabel = (month, half) => `${MONTHS[month - 1]} ${half}.`;
export const quincenaIdOf = (row) => `${row.chargeYear}-${pad(row.chargeMonth)}-${row.chargeHalf}`;

const titleCase = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/(^|[\s(/-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());

/** «CUEROGLAM INTERPLAZA XELA» → «Interplaza Xela», como lo escribe contabilidad. */
export const kioskLabel = (name) => titleCase(String(name || "").replace(/^\s*CUEROGLAM\s+/i, "").trim());

// ───────── Excel ─────────

const font = (extra = {}) => ({ name: "Calibri", sz: 11, color: { rgb: "000000" }, ...extra });
const thin = { style: "thin", color: { rgb: "000000" } };
const box = { top: thin, right: thin, bottom: thin, left: thin };
const medium = { style: "medium", color: { rgb: "000000" } };

function setCell(ws, addr, value, style, extra = {}) {
  const cell = typeof value === "number" ? { t: "n", v: value } : { t: "s", v: value == null ? "" : String(value) };
  ws[addr] = { ...cell, s: style, ...extra };
}

const num = (value) => (value == null || value === "" ? null : Number(value));

function detailSheet(rows, q, preparedBy) {
  const ws = {};
  const center = { horizontal: "center", vertical: "center" };
  setCell(ws, "A3", "Fecha:", { font: font({ bold: true }), alignment: center });
  setCell(ws, "B3", q.label, { font: font(), alignment: center });
  setCell(ws, "E3", "Sobrante = Unidades negativas", { font: font(), fill: { fgColor: { rgb: "FFC000" } }, alignment: center });
  setCell(ws, "A4", "Elaborado por:", { font: font({ bold: true }), alignment: center });
  setCell(ws, "B4", preparedBy || "", { font: font(), alignment: center });
  setCell(ws, "E4", "Faltante= Unidades positivas", { font: font(), fill: { fgColor: { rgb: "FFC000" } }, alignment: center });
  const productBorder = { top: medium, bottom: medium, left: medium, right: medium };
  ["E8", "F8", "G8"].forEach((a, i) =>
    setCell(ws, a, i === 0 ? "Producto | Empaque" : "", { font: font({ bold: true }), alignment: center, border: productBorder })
  );
  DETAIL_HEADERS.forEach((h, c) =>
    setCell(ws, XLSX.utils.encode_cell({ r: 8, c }), h, {
      font: font({ bold: true, sz: 12, color: { rgb: "FFFFFF" } }),
      fill: { fgColor: { rgb: "C00000" } },
      alignment: { ...center, wrapText: true },
      border: box,
    })
  );

  rows.forEach((row, i) => {
    const n = 10 + i;
    const base = { font: font(), alignment: { vertical: "top" }, border: box };
    const units = num(row.units);
    const price = num(row.unitPrice);
    setCell(ws, `A${n}`, kioskLabel(row.kioskName), base);
    setCell(ws, `B${n}`, row.role || "", base);
    setCell(ws, `C${n}`, row.personName, base);
    setCell(ws, `D${n}`, row.concept, base);
    setCell(ws, `E${n}`, row.description || "", { ...base, alignment: { vertical: "top", wrapText: true } });
    if (units != null) setCell(ws, `F${n}`, units, { ...base, alignment: { horizontal: "right", vertical: "top" } }, { z: "0.00" });
    else setCell(ws, `F${n}`, "", base);
    if (price != null) setCell(ws, `G${n}`, price, base, { z: MONEY });
    else setCell(ws, `G${n}`, "", base);
    const total = round2(row.total);
    ws[`H${n}`] =
      units != null && price != null
        ? { t: "n", v: total, f: `+F${n}*G${n}`, z: MONEY, s: base }
        : { t: "n", v: total, z: MONEY, s: base };
    setCell(ws, `I${n}`, chargeLabel(row.chargeMonth, row.chargeHalf), base);
    setCell(ws, `J${n}`, row.chargeYear, base);
    setCell(ws, `K${n}`, row.observations || "", { font: font({ bold: true }), alignment: { vertical: "top", wrapText: true }, border: box });
  });

  const lastRow = Math.max(9 + rows.length, 10);
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: lastRow - 1, c: DETAIL_HEADERS.length - 1 } });
  ws["!merges"] = [XLSX.utils.decode_range("E8:G8")];
  ws["!cols"] = [20.7, 26.4, 30.7, 40, 54, 12, 16, 16, 19, 8, 70].map((wch) => ({ wch }));
  ws["!rows"] = [];
  ws["!rows"][8] = { hpt: 32 };
  ws["!autofilter"] = { ref: `A9:K${lastRow}` };
  return ws;
}

function summarySheet(rows, q, preparedBy) {
  const ws = {};
  const money = (bold) => ({ font: font({ bold }), alignment: { horizontal: "right" } });
  const blue = { fgColor: { rgb: "DDEBF7" } };
  setCell(ws, "B4", q.title(rows.length > 0 && rows.every((x) => x.locationId != null)), { font: font({ bold: true, sz: 16 }), alignment: { horizontal: "center", vertical: "center" } });
  setCell(ws, "B6", "Fecha", { font: font({ bold: true }) });
  setCell(ws, "C6", dmy(q.to), { font: font(), alignment: { horizontal: "left" } });
  setCell(ws, "B7", "Elaborado por", { font: font({ bold: true }) });
  setCell(ws, "C7", preparedBy || "", { font: font() });
  const head = { font: font({ bold: true }), fill: blue, border: { bottom: thin, top: thin } };
  setCell(ws, "C9", "DESCUENTOS TOTALES", head);
  setCell(ws, "D9", "Suma de Total", head);
  setCell(ws, "E9", "Observaciones", head);

  let r = 10;
  const line = (label, amount, level, observation) => {
    const bold = level === 0;
    setCell(ws, `C${r}`, label, { font: font({ bold }), alignment: { indent: level * 2, wrapText: true, vertical: "top" }, fill: bold ? blue : undefined });
    setCell(ws, `D${r}`, amount, { ...money(bold), fill: bold ? blue : undefined }, { z: MONEY });
    if (observation) setCell(ws, `E${r}`, observation, { font: font(), alignment: { wrapText: true, vertical: "top" } });
    r += 1;
  };
  const sum = (list) => round2(list.reduce((n, x) => n + Number(x.total || 0), 0));
  const by = (list, key) => {
    const map = new Map();
    list.forEach((x) => {
      const k = key(x);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(x);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], "es"));
  };

  by(rows, (x) => kioskLabel(x.kioskName)).forEach(([kiosk, kioskRows]) => {
    line(kiosk, sum(kioskRows), 0);
    by(kioskRows, (x) => x.personName).forEach(([person, personRows]) => {
      line(person, sum(personRows), 1);
      by(personRows, (x) => x.concept).forEach(([concept, conceptRows]) => {
        line(concept, sum(conceptRows), 2);
        conceptRows.forEach((x) => line(x.description || "(en blanco)", round2(x.total), 3, x.observations));
      });
    });
  });
  setCell(ws, `C${r}`, "Total general", { font: font({ bold: true }), border: { top: thin, bottom: thin } });
  setCell(ws, `D${r}`, sum(rows), { ...money(true), border: { top: thin, bottom: thin } }, { z: MONEY });

  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r, c: 4 } });
  ws["!merges"] = [XLSX.utils.decode_range("B4:E4")];
  ws["!cols"] = [8.3, 14, 80, 16, 70].map((wch) => ({ wch }));
  ws["!rows"] = [];
  ws["!rows"][3] = { hpt: 38 };
  return ws;
}

/** Excel de la quincena con los descuentos guardados (en el orden en que se escribieron). */
export function downloadDiscountExcel(rows, q, preparedBy) {
  const wb = XLSX.utils.book_new();
  const month = MONTHS[q.month - 1];
  XLSX.utils.book_append_sheet(wb, detailSheet(rows, q, preparedBy), `${month} ${q.half}`);
  XLSX.utils.book_append_sheet(wb, summarySheet(rows, q, preparedBy), `Resumen ${month} ${q.year}`);
  XLSX.writeFile(wb, `Descuentos ${q.label.replace(/\s+\d+$/, "")} ${q.year}.xlsx`);
}
