import * as XLSX from "xlsx-js-style";

/**
 * «Reporte de Descuentos en Kioscos» por quincena, con el formato del libro de contabilidad: hoja de detalle (Kiosco,
 * Cargo, Nombre, Concepto, Descripción, Unidades, Precio, Total, Quincena de cobro, Año, Observaciones) y hoja Resumen
 * (Kiosco › Nombre › Concepto › Descripción). Faltante = unidades positivas, sobrante = negativas.
 * La pantalla y el Excel salen del mismo modelo (buildDiscountModel).
 */

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
export const ROLES = ["Vendedora", "Suplente", "Supervisoras", "Operaciones", "Contabilidad", "Bodega de Despacho"];
export const DETAIL_HEADERS = ["Kiosco", "Cargo", "Nombre", "Concepto", "Descripción", "Unidades", "Precio Unitario", "Total", "Quincena de cobro", "Año", "Observaciones "];
const MONEY = '_-[$Q-100A]* #,##0.00_-;\\-[$Q-100A]* #,##0.00_-;_-[$Q-100A]* "-"??_-;_-@_-';

const ymd = (value) => (value ? String(value).slice(0, 10) : "");
const pad = (n) => String(n).padStart(2, "0");
export const dmy = (value) => (value ? `${ymd(value).slice(8, 10)}/${ymd(value).slice(5, 7)}/${ymd(value).slice(0, 4)}` : "");

// ───────── Quincenas ─────────

/** Quincena como «AAAA-MM-1» (del 1 al 15) o «AAAA-MM-2» (del 16 al fin de mes). */
export function quincenaOf(dateValue) {
  const d = ymd(dateValue);
  return `${d.slice(0, 7)}-${Number(d.slice(8, 10)) <= 15 ? 1 : 2}`;
}

export function shiftQuincena(id, step) {
  const [y, m, h] = id.split("-").map(Number);
  let index = (y * 12 + (m - 1)) * 2 + (h - 1) + step;
  const half = (index % 2) + 1;
  index = Math.floor(index / 2);
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}-${half}`;
}

export function quincenaInfo(id) {
  const [y, m, h] = id.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const month = MONTHS[m - 1];
  const ordinal = h === 1 ? "Primera" : "Segunda";
  return {
    id,
    year: y,
    from: `${y}-${pad(m)}-${h === 1 ? "01" : "16"}`,
    to: `${y}-${pad(m)}-${h === 1 ? "15" : pad(last)}`,
    /** «Primera Quincena Diciembre 26», como en la celda Fecha de la hoja. */
    label: `${ordinal} Quincena ${month} ${String(y).slice(2)}`,
    /** «Diciembre 1.», como en la columna Quincena de cobro. */
    charge: `${month} ${h}.`,
    title: `Reporte de Descuentos en Kioscos ${ordinal} Quincena de ${month} ${y}`,
    short: `${h === 1 ? "1 al 15" : `16 al ${last}`} de ${month.toLowerCase()} ${y}`,
  };
}

// ───────── Modelo ─────────

const titleCase = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/(^|[\s(/-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());

/** «CUEROGLAM INTERPLAZA XELA» → «Interplaza Xela», como lo escribe contabilidad. */
export const kioskLabel = (name) => titleCase(String(name || "").replace(/^\s*CUEROGLAM\s+/i, "").trim());

export function conceptOf(row) {
  if (row.units > 0) return row.packaging ? "Faltante empaque" : "Faltante mercaderia";
  return row.packaging ? "Sobrante empaque" : "Sobrante de Mercaderia";
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Agrupa las diferencias por kiosco aplicando lo que contabilidad ajustó en pantalla.
 * prefs: { people: {locationId: nombre}, roles: {locationId: cargo}, off: [key], prices: {key: precio}, withSurplus }.
 */
export function buildDiscountModel(data, prefs, { kioskIds } = {}) {
  if (!data) return { groups: [], total: 0, rowCount: 0 };
  const off = new Set(prefs.off || []);
  const countById = new Map((data.counts || []).map((c) => [c.countId, c]));
  const groups = new Map();
  (data.counts || []).forEach((c) => {
    if (kioskIds && !kioskIds.has(c.locationId)) return;
    if (!groups.has(c.locationId)) {
      groups.set(c.locationId, {
        locationId: c.locationId,
        kiosk: kioskLabel(c.kiosk),
        encargada: c.encargada || "",
        person: prefs.people?.[c.locationId] ?? (c.encargada || ""),
        role: prefs.roles?.[c.locationId] || "Vendedora",
        counts: [],
        rows: [],
        total: 0,
      });
    }
    groups.get(c.locationId).counts.push(c);
  });
  (data.rows || []).forEach((r) => {
    const group = groups.get(r.locationId);
    if (!group) return;
    if (r.units < 0 && !prefs.withSurplus) return;
    const count = countById.get(r.countId);
    const price = Number(prefs.prices?.[r.key] ?? r.unitPrice ?? 0) || 0;
    const included = !off.has(r.key);
    const liq = count ? `LIQ. DEL ${dmy(count.periodFrom)} AL ${dmy(count.periodTo)}` : "";
    const row = {
      ...r,
      concept: conceptOf(r),
      price: round2(price),
      total: round2(r.units * price),
      included,
      observationText: [liq, r.observation].filter(Boolean).join(". "),
    };
    group.rows.push(row);
    if (included) group.total = round2(group.total + row.total);
  });
  const list = [...groups.values()].sort((a, b) => a.kiosk.localeCompare(b.kiosk, "es"));
  list.forEach((g) => g.rows.sort((a, b) => b.units - a.units || a.description.localeCompare(b.description, "es")));
  return {
    groups: list,
    total: round2(list.reduce((n, g) => n + g.total, 0)),
    rowCount: list.reduce((n, g) => n + g.rows.filter((r) => r.included).length, 0),
  };
}

// ───────── Excel ─────────

const font = (extra = {}) => ({ name: "Calibri", sz: 11, color: { rgb: "000000" }, ...extra });
const thin = { style: "thin", color: { rgb: "000000" } };
const box = { top: thin, right: thin, bottom: thin, left: thin };
const medium = { style: "medium", color: { rgb: "000000" } };

function setCell(ws, addr, value, style, extra = {}) {
  const cell = typeof value === "number" ? { t: "n", v: value } : { t: "s", v: value == null ? "" : String(value) };
  ws[addr] = { ...cell, s: style, ...extra };
}

function detailSheet(model, q, preparedBy) {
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

  let r = 9;
  model.groups.forEach((g) => {
    g.rows
      .filter((row) => row.included)
      .forEach((row) => {
        const excelRow = r + 1;
        const base = { font: font(), alignment: { vertical: "top" }, border: box };
        setCell(ws, `A${excelRow}`, g.kiosk, base);
        setCell(ws, `B${excelRow}`, g.role, base);
        setCell(ws, `C${excelRow}`, g.person, base);
        setCell(ws, `D${excelRow}`, row.concept, base);
        setCell(ws, `E${excelRow}`, row.description, { ...base, alignment: { vertical: "top", wrapText: true } });
        setCell(ws, `F${excelRow}`, row.units, { ...base, alignment: { horizontal: "right", vertical: "top" } }, { z: "0.00" });
        setCell(ws, `G${excelRow}`, row.price, base, { z: MONEY });
        ws[`H${excelRow}`] = { t: "n", v: row.total, f: `+F${excelRow}*G${excelRow}`, z: MONEY, s: base };
        setCell(ws, `I${excelRow}`, q.charge, base);
        setCell(ws, `J${excelRow}`, q.year, base);
        setCell(ws, `K${excelRow}`, row.observationText, {
          font: font({ bold: true }),
          alignment: { vertical: "top", wrapText: true },
          border: box,
        });
        r += 1;
      });
  });

  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(r, 9), c: DETAIL_HEADERS.length - 1 } });
  ws["!merges"] = [XLSX.utils.decode_range("E8:G8")];
  ws["!cols"] = [20.7, 26.4, 30.7, 40, 54, 12, 16, 16, 19, 8, 70].map((wch) => ({ wch }));
  ws["!rows"] = [];
  ws["!rows"][8] = { hpt: 32 };
  ws["!autofilter"] = { ref: `A9:K${Math.max(r, 10)}` };
  return ws;
}

function summarySheet(model, q, preparedBy) {
  const ws = {};
  const money = (bold) => ({ font: font({ bold }), alignment: { horizontal: "right" } });
  setCell(ws, "B4", q.title, { font: font({ bold: true, sz: 16 }), alignment: { horizontal: "center", vertical: "center" } });
  setCell(ws, "B6", "Fecha", { font: font({ bold: true }) });
  setCell(ws, "C6", dmy(q.to), { font: font(), alignment: { horizontal: "left" } });
  setCell(ws, "B7", "Elaborado por", { font: font({ bold: true }) });
  setCell(ws, "C7", preparedBy || "", { font: font() });
  const head = { font: font({ bold: true }), fill: { fgColor: { rgb: "DDEBF7" } }, border: { bottom: thin, top: thin } };
  setCell(ws, "C9", "DESCUENTOS TOTALES", head);
  setCell(ws, "D9", "Suma de Total", head);
  setCell(ws, "E9", "Observaciones", head);

  let r = 10;
  const line = (label, amount, level, observation) => {
    const bold = level === 0;
    setCell(ws, `C${r}`, label, {
      font: font({ bold }),
      alignment: { indent: level * 2, wrapText: true, vertical: "top" },
      fill: bold ? { fgColor: { rgb: "DDEBF7" } } : undefined,
    });
    setCell(ws, `D${r}`, amount, { ...money(bold), fill: bold ? { fgColor: { rgb: "DDEBF7" } } : undefined }, { z: MONEY });
    if (observation) setCell(ws, `E${r}`, observation, { font: font(), alignment: { wrapText: true, vertical: "top" } });
    r += 1;
  };
  const sum = (rows) => round2(rows.reduce((n, x) => n + x.total, 0));
  const by = (rows, key) => {
    const map = new Map();
    rows.forEach((x) => {
      const k = key(x);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(x);
    });
    return [...map.entries()];
  };

  model.groups.forEach((g) => {
    const rows = g.rows.filter((x) => x.included);
    if (!rows.length) return;
    line(g.kiosk, sum(rows), 0);
    line(g.person || "(sin nombre)", sum(rows), 1);
    by(rows, (x) => x.concept).forEach(([concept, list]) => {
      line(concept, sum(list), 2);
      list.forEach((x) => line(x.description, x.total, 3, x.observationText));
    });
  });
  setCell(ws, `C${r}`, "Total general", { font: font({ bold: true }), border: { top: thin, bottom: thin } });
  setCell(ws, `D${r}`, model.total, { ...money(true), border: { top: thin, bottom: thin } }, { z: MONEY });

  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r, c: 4 } });
  ws["!merges"] = [XLSX.utils.decode_range("B4:E4")];
  ws["!cols"] = [8.3, 14, 80, 16, 70].map((wch) => ({ wch }));
  ws["!rows"] = [];
  ws["!rows"][3] = { hpt: 38 };
  return ws;
}

export function downloadDiscountExcel(model, q, preparedBy) {
  const wb = XLSX.utils.book_new();
  const [, m] = q.id.split("-").map(Number);
  XLSX.utils.book_append_sheet(wb, detailSheet(model, q, preparedBy), `${MONTHS[m - 1]} ${q.id.endsWith("-1") ? "1" : "2"}`);
  XLSX.utils.book_append_sheet(wb, summarySheet(model, q, preparedBy), `Resumen ${MONTHS[m - 1]} ${q.year}`);
  XLSX.writeFile(wb, `Descuentos Kioscos ${q.label.replace(/\s+\d+$/, "")} ${q.year}.xlsx`);
}
