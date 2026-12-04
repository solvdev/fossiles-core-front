import {
  AVG_COST_NULL_HINT,
  UNIT_COST_REQUIRED_MSG,
  displayStockValue,
  isValidUnitCost,
  leatherInventoryItems,
  overviewStockValue,
} from "./leatherModel";

describe("isValidUnitCost", () => {
  it("exige un número mayor que 0", () => {
    expect(isValidUnitCost("")).toBe(false);
    expect(isValidUnitCost(null)).toBe(false);
    expect(isValidUnitCost(0)).toBe(false);
    expect(isValidUnitCost("0")).toBe(false);
    expect(isValidUnitCost(-1)).toBe(false);
    expect(isValidUnitCost("abc")).toBe(false);
    expect(isValidUnitCost(8.5)).toBe(true);
    expect(isValidUnitCost("8.5")).toBe(true);
  });

  it("tiene mensaje de validación en español", () => {
    expect(UNIT_COST_REQUIRED_MSG).toMatch(/mayor que 0/i);
  });
});

describe("displayStockValue", () => {
  it("prefiere stockValue del back", () => {
    expect(displayStockValue({ stockFt2: 10, avgCost: 8, stockValue: 99 })).toBe(99);
  });

  it("si no hay stockValue, muestra qty × avgCost del back", () => {
    expect(displayStockValue({ stockFt2: 10, avgCost: 8.25 })).toBe(82.5);
  });

  it("con avgCost null o back viejo no inventa un valor de lista", () => {
    expect(displayStockValue({ stockFt2: 10, avgCost: null })).toBeNull();
    expect(displayStockValue({ stockFt2: 10, stockValue: undefined })).toBeNull();
    expect(displayStockValue({})).toBeNull();
  });
});

describe("leatherInventoryItems", () => {
  it("tolera lista o envoltorio y campos ausentes", () => {
    expect(leatherInventoryItems(null)).toEqual([]);
    expect(leatherInventoryItems({ items: [{ materialId: 1, sku: "CUE-1", name: "Negro", avgCost: null }] })).toEqual([
      { materialId: 1, sku: "CUE-1", name: "Negro", avgCost: null, avgCostUpdatedAt: null, lastReceiptDate: null },
    ]);
    expect(leatherInventoryItems([{ id: 2, materialSku: "CUE-2", materialName: "Café" }])).toEqual([
      { materialId: 2, sku: "CUE-2", name: "Café", avgCost: undefined, avgCostUpdatedAt: null, lastReceiptDate: null },
    ]);
  });
});

describe("overviewStockValue", () => {
  it("usa el total del back si viene", () => {
    expect(overviewStockValue({ totals: { stockValue: 120 }, rows: [{ stockFt2: 1, avgCost: 8 }] })).toBe(120);
  });

  it("si el total no viene, suma qty × avgCost", () => {
    expect(
      overviewStockValue({
        rows: [
          { stockFt2: 2, avgCost: 10 },
          { stockFt2: 4, avgCost: 5 },
        ],
      })
    ).toBe(40);
  });
});

describe("hints", () => {
  it("explica el fallback de lista", () => {
    expect(AVG_COST_NULL_HINT).toBe("Sin recepciones: usa promedio de lista");
  });
});
