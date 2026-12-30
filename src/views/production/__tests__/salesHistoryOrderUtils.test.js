import { buildHistoryOrder, defaultHistoryPeriod, quantityFor } from "../salesHistoryOrderUtils";

const lines = [
  { productId: 1, colorId: 10, size: "", cincho: false, suggested: 12 },
  { productId: 1, colorId: 11, size: "", cincho: false, suggested: 0 },
  { productId: 2, colorId: 10, size: "34", cincho: true, suggested: 5 },
  { productId: 2, colorId: 10, size: "36", cincho: true, suggested: 3 },
];

describe("salesHistoryOrderUtils", () => {
  it("usa el mismo mes del año anterior al mes que viene", () => {
    expect(defaultHistoryPeriod(new Date(2026, 11, 30))).toEqual({ year: 2026, month: 1 });
    expect(defaultHistoryPeriod(new Date(2027, 2, 5))).toEqual({ year: 2026, month: 4 });
  });

  it("toma lo editado y, si no, lo sugerido", () => {
    expect(quantityFor(lines[0], {})).toBe(12);
    expect(quantityFor(lines[0], { "1|10|": "20" })).toBe(20);
    expect(quantityFor(lines[0], { "1|10|": "-3" })).toBe(0);
    expect(quantityFor(lines[0], { "1|10|": "" })).toBe(12);
  });

  it("arma la OPK sin cinchos ni líneas en cero", () => {
    const order = buildHistoryOrder("OPK", lines, { "1|11|": "4" }, { year: 2026, month: 1, growthPercent: 10, coverageMonths: 1 });
    expect(order.orderType).toBe("NORMAL");
    expect(order.forKiosk).toBe(true);
    expect(order.items).toEqual([
      { productId: 1, colorId: 10, quantity: 12, sizes: {}, observations: "" },
      { productId: 1, colorId: 11, quantity: 4, sizes: {}, observations: "" },
    ]);
    expect(order.observations).toContain("enero 2026");
    expect(order.observations).toContain("+10%");
  });

  it("arma la OPC agrupando tallas por producto y color", () => {
    const order = buildHistoryOrder("OPC", lines, {}, { year: 2026, month: 1, growthPercent: 0, coverageMonths: 1 });
    expect(order.orderType).toBe("CINCHOS_FOSSILES");
    expect(order.items).toEqual([
      { productId: 2, colorId: 10, quantity: 8, sizes: { 34: 5, 36: 3 }, observations: "" },
    ]);
  });
});
