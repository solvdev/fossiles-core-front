import {
  costSourceLabel,
  countByDirection,
  filterKardexRows,
  movementLabel,
  normalizeKardexRow,
  signedQty,
  sortKardexRows,
  splitFifoNote,
  summarizeKardex,
  summaryFromServer,
  typesPresent,
} from "../kardexModel";
import { buildKardexWorkbook } from "../kardexExport";

const MAT = [
  { id: 1, materialId: 7, materialSku: "M-7", materialName: "Hilo", movementType: "ENTRY", referenceType: "PURCHASE_ORDER", referenceNumber: "OC-1", quantity: 100, quantityBefore: 0, quantityAfter: 100, cantidadEntrada: 100, costoUnitarioEntrada: 2, totalEntrada: 200, movementDate: "2026-11-01T09:00:00", description: "Compra inicial" },
  { id: 2, materialId: 7, materialSku: "M-7", materialName: "Hilo", movementType: "EXIT", referenceType: "PRODUCTION_ORDER", referenceNumber: "OP-5", quantity: -30, quantityBefore: 100, quantityAfter: 70, cantidadSalida: 30, costoUnitarioSalida: 2, totalSalida: 60, movementDate: "2026-11-03T10:00:00", description: "Consumo [FIFO: 30 @ Q2.00]", lotesFifo: [{ fechaEntrada: "2026-11-01T09:00:00", cantidad: 70, costoUnitario: 2, total: 140 }] },
  { id: 3, materialId: 7, materialSku: "M-7", materialName: "Hilo", movementType: "ADJUSTMENT", quantity: -5, quantityBefore: 70, quantityAfter: 65, movementDate: "2026-11-04T08:00:00", description: "Merma" },
];

const PROD = [
  { id: 10, productId: 1, productCode: "B-7", productName: "Cincho B-7", colorName: "Café", locationId: 1, locationName: "Bodega PT", movementType: "PRODUCTION_ENTRY", quantity: 20, quantityBefore: 0, quantityAfter: 20, movementDate: "2026-11-02T08:00:00" },
  { id: 11, productId: 1, productCode: "B-7", productName: "Cincho B-7", colorName: "Café", locationId: 1, locationName: "Bodega PT", movementType: "ONLINE_SALE_PREPARE", quantity: 2, quantityBefore: 20, quantityAfter: 18, movementDate: "2026-11-03T08:00:00" },
  { id: 12, productId: 1, productCode: "B-7", productName: "Cincho B-7", colorName: "Café", locationId: 1, locationName: "Bodega PT", movementType: "TRANSFER_OUT", referenceType: "TRANSFER", referenceId: 9, quantity: -8, quantityBefore: 18, quantityAfter: 10, movementDate: "2026-11-04T08:00:00" },
  { id: 13, productId: 1, productCode: "B-7", productName: "Cincho B-7", colorName: "Café", locationId: 1, movementType: "ALGO_NUEVO", quantity: -1, quantityBefore: 10, quantityAfter: 9, movementDate: "2026-11-05T08:00:00" },
];

describe("normalización", () => {
  it("materiales: entra, sale y ajuste con su saldo", () => {
    const [a, b, c] = MAT.map((r, i) => normalizeKardexRow(r, i));
    expect([a.direction, a.qtyIn, a.qtyOut, a.after]).toEqual(["IN", 100, 0, 100]);
    expect([b.direction, b.qtyIn, b.qtyOut, b.after]).toEqual(["OUT", 0, 30, 70]);
    expect([c.direction, c.change]).toEqual(["ADJUST", -5]);
    expect(a.typeLabel).toBe("Entrada por compra");
    expect(b.typeLabel).toBe("Salida a producción");
    expect(b.fifo).toBe("30 @ Q2.00");
    expect(b.description).toBe("Consumo");
    expect(b.lots).toHaveLength(1);
  });

  it("producto: la cantidad con signo del servidor manda la columna, aunque venga positiva en una salida", () => {
    const rows = PROD.map((r, i) => normalizeKardexRow(r, i));
    expect(rows[1].direction).toBe("OUT");
    expect(rows[1].qtyOut).toBe(2); // ONLINE_SALE_PREPARE llegó con +2 y es una salida
    expect(rows[2].qtyOut).toBe(8);
    expect(rows[0].qtyIn).toBe(20);
  });

  it("un tipo desconocido se nombra en español claro y toma la dirección del signo", () => {
    const r = normalizeKardexRow(PROD[3], 3);
    expect(r.typeLabel).toBe("Algo nuevo");
    expect(r.direction).toBe("OUT");
  });

  it("nombres de movimiento consistentes", () => {
    expect(movementLabel("SHIPMENT")).toBe("Envío");
    expect(movementLabel("ENTRY")).toBe("Entrada");
    expect(movementLabel("TRANSFER_IN")).toBe("Transferencia: entra");
    expect(movementLabel("RESERVE_RELEASE")).toBe("Entrega desde la reserva");
    expect(normalizeKardexRow({ movementType: "RESERVE_RELEASE", quantity: 1 }).direction).toBe("OUT");
    expect(signedQty(-3)).toBe("−3");
    expect(signedQty(12)).toBe("+12");
  });

  it("separa la nota FIFO de la descripción", () => {
    expect(splitFifoNote("Salida [FIFO: 3 @ Q1.00] listo")).toEqual({ text: "Salida  listo".replace("  ", " ").trim(), fifo: "3 @ Q1.00" });
    expect(splitFifoNote("Sin nota")).toEqual({ text: "Sin nota", fifo: "" });
  });
});

describe("filtros, orden y totales", () => {
  const rows = MAT.map((r, i) => normalizeKardexRow(r, i));

  it("ordena lo más reciente primero y se puede invertir", () => {
    expect(sortKardexRows(rows, "desc").map((r) => r.id)).toEqual([3, 2, 1]);
    expect(sortKardexRows(rows, "asc").map((r) => r.id)).toEqual([1, 2, 3]);
  });

  it("filtra por dirección, tipo, fechas y texto", () => {
    expect(filterKardexRows(rows, { direction: "OUT" }).map((r) => r.id)).toEqual([2]);
    expect(filterKardexRows(rows, { type: "ADJUSTMENT" }).map((r) => r.id)).toEqual([3]);
    expect(filterKardexRows(rows, { from: "2026-11-02", to: "2026-11-03" }).map((r) => r.id)).toEqual([2]);
    expect(filterKardexRows(rows, { search: "oc-1" }).map((r) => r.id)).toEqual([1]);
  });

  it("cuenta por dirección y lista solo los tipos que existen", () => {
    expect(countByDirection(rows)).toEqual({ IN: 1, OUT: 1, ADJUST: 1 });
    expect(typesPresent(rows).map((t) => t.key).sort()).toEqual(["ADJUSTMENT", "ENTRY", "EXIT"]);
  });

  it("un solo ítem tiene saldo inicial y final; varios solo el neto", () => {
    const one = summarizeKardex(rows);
    expect(one.single).toBe(true);
    expect([one.totalIn, one.totalOut, one.net]).toEqual([100, 30 + 5, 65]);
    expect([one.opening, one.closing]).toEqual([0, 65]);
    expect(one.valueIn).toBe(200);
    expect(one.valueOut).toBe(60);

    const mixed = summarizeKardex([...rows, normalizeKardexRow({ ...MAT[0], id: 9, materialId: 8 }, 9)]);
    expect(mixed.single).toBe(false);
    expect(mixed.closing).toBeNull();
  });
});

describe("Excel del kardex", () => {
  const rows = sortKardexRows(MAT.map((r, i) => normalizeKardexRow(r, i)), "asc");
  const wb = buildKardexWorkbook({ title: "Kardex de materiales", rows, filtersLabel: "Hilo", showItem: false, showValue: true });

  it("trae Resumen y Movimientos con encabezado, filtros y filas congeladas", () => {
    expect(wb.SheetNames).toEqual(["Resumen", "Movimientos"]);
    const ws = wb.Sheets.Movimientos;
    expect(ws["A4"].v).toBe("Fecha");
    expect(ws["!autofilter"].ref).toMatch(/^A4:/);
    expect(ws["!freeze"]).toEqual({ xSplit: 2, ySplit: 4 });
  });

  it("separa entra, sale y saldo y colorea el movimiento", () => {
    const ws = wb.Sheets.Movimientos;
    const headers = Object.keys(ws).filter((k) => /^[A-Z]+4$/.test(k)).map((k) => ws[k].v);
    const col = (name) => String.fromCharCode(65 + headers.indexOf(name));
    expect(ws[`${col("Entra")}5`].v).toBe(100);
    expect(ws[`${col("Sale")}6`].v).toBe(30);
    expect(ws[`${col("Saldo después")}6`].v).toBe(70);
    expect(ws[`${col("Movimiento")}6`].s.fill.fgColor.rgb).toBe("FEE2E2");
    expect(ws[`${col("Detalle")}6`].v).toContain("FIFO: 30 @ Q2.00");
  });
});

// Fila del kardex valorizado (endpoint /kardex/page): costo, valor, saldo en Q y saldo que no cuadra.
const VALUED = [
  { id: 20, itemId: 5, itemCode: "FOSS-19", itemName: "Billetera", colorName: "Negro", locationId: 38, locationName: "Bodega PT", movementType: "PRODUCTION_ENTRY", direction: "IN", quantity: 10, quantityBefore: 0, quantityAfter: 10, unitCost: 65, movementValue: 650, balanceValue: 650, costSource: "VERSION", costFrom: "2026-09-01", balanceBreak: false, previousBalance: null, movementDate: "2026-11-01T08:00:00" },
  { id: 21, itemId: 5, itemCode: "FOSS-19", itemName: "Billetera", colorName: "Negro", locationId: 38, locationName: "Bodega PT", movementType: "SHIPMENT", direction: "OUT", quantity: -4, quantityBefore: 12, quantityAfter: 8, unitCost: 65, movementValue: 260, balanceValue: 520, costSource: "VERSION", costFrom: "2026-09-01", balanceBreak: true, previousBalance: 10, movementDate: "2026-11-02T08:00:00" },
  { id: 22, itemId: 6, itemCode: "SUM-1", itemName: "Bolsa", locationId: 38, movementType: "SHIPMENT", direction: "OUT", quantity: -1, quantityBefore: 3, quantityAfter: 2, unitCost: 0, movementValue: null, balanceValue: null, costSource: "PACKAGING", movementDate: "2026-11-02T09:00:00" },
  { id: 23, itemId: 7, itemCode: "B-7", itemName: "Cincho", locationId: 38, movementType: "ADJUSTMENT_IN", direction: "IN", quantity: 2, quantityBefore: 0, quantityAfter: 2, unitCost: null, movementValue: null, balanceValue: null, costSource: null, movementDate: "2026-11-03T09:00:00" },
];

describe("kardex valorizado", () => {
  const rows = VALUED.map((r, i) => normalizeKardexRow(r, i));

  it("toma costo, valor, saldo en Q y dirección del servidor", () => {
    expect([rows[0].unitCost, rows[0].value, rows[0].balanceValue, rows[0].hasCost]).toEqual([65, 650, 650, true]);
    expect([rows[1].direction, rows[1].qtyOut, rows[1].balanceBreak, rows[1].previousBalance]).toEqual(["OUT", 4, true, 10]);
    expect(rows[0].name).toBe("Billetera");
    expect(rows[0].code).toBe("FOSS-19");
    expect(rows[3].typeLabel).toBe("Ajuste: entra");
  });

  it("sin costo o empaque no se inventa un valor", () => {
    expect([rows[2].hasCost, rows[2].value]).toEqual([false, null]);
    expect([rows[3].hasCost, rows[3].value]).toEqual([false, null]);
    expect(costSourceLabel(rows[2])).toBe("Empaque: sin costo");
    expect(costSourceLabel(rows[3])).toBe("Sin costo");
    expect(costSourceLabel(rows[0])).toBe("Costo vigente desde 01/09/26");
  });

  it("los totales locales suman valores, saldo valorizado y descuadres", () => {
    const sum = summarizeKardex(rows);
    expect(sum.valueIn).toBe(650);
    expect(sum.valueOut).toBe(260);
    expect(sum.withoutCost).toBe(1);
    expect(sum.balanceBreaks).toBe(1);
    expect(sum.series).toBe(3);
    expect(sum.closingValue).toBe(520);
  });

  it("lee los totales del servidor y no suma unidades de materiales distintos", () => {
    const page = {
      costsVisible: true,
      summary: { count: 4, totalIn: 12, totalOut: 5, valueIn: 650, valueOut: 260, series: 3, opening: 0, closing: 12, openingValue: 0, closingValue: 520, closingWithoutCost: 1, withoutCost: 1, balanceBreaks: 1 },
    };
    const s = summaryFromServer(page, "product");
    expect([s.net, s.closing, s.closingValue, s.qtyMeaningful, s.single]).toEqual([7, 12, 520, true, false]);
    expect(summaryFromServer(page, "material").qtyMeaningful).toBe(false);
    expect(summaryFromServer({ costsVisible: false, summary: { series: 1 } }).valueIn).toBeNull();
  });

  it("el Excel lleva costo, valor con signo, saldo valorizado, origen y si cuadra", () => {
    const wb = buildKardexWorkbook({ title: "Kardex", rows: sortKardexRows(rows, "asc"), showItem: true, showValue: true });
    const ws = wb.Sheets.Movimientos;
    const headers = Object.keys(ws).filter((k) => /^[A-Z]+4$/.test(k)).sort((a, b) => a.length - b.length || a.localeCompare(b)).map((k) => ws[k].v);
    const col = (name) => {
      const i = headers.indexOf(name);
      return i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`;
    };
    expect(headers).toEqual(expect.arrayContaining(["Costo unitario (Q)", "Valor (Q)", "Saldo valorizado (Q)", "Origen del costo", "Cuadra"]));
    expect(ws[`${col("Valor (Q)")}5`].v).toBe(650);
    expect(ws[`${col("Valor (Q)")}6`].v).toBe(-260);
    expect(ws[`${col("Saldo valorizado (Q)")}6`].v).toBe(520);
    expect(ws[`${col("Cuadra")}6`].v).toBe("NO");
  });
});
