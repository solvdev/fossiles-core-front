import * as costingModel from "./costingModel";
import { isListAvgFallback, leatherAvgCostOf, previewRow } from "./costingModel";

describe("costingModel leather cost", () => {
  it("ya no exporta ni calcula el promedio simple de precios de cuero", () => {
    expect(costingModel.leatherAverage).toBeUndefined();
    expect(Object.keys(costingModel)).not.toContain("leatherAverage");
  });

  it("usa leatherAvgCost del back y no promedia filas de precio", () => {
    expect(leatherAvgCostOf({ leatherAvgCost: 8.1234 })).toBe(8.1234);
    expect(leatherAvgCostOf({ leatherAvgCost: null })).toBeNull();
    expect(leatherAvgCostOf({})).toBeNull();
    expect(leatherAvgCostOf(undefined)).toBeNull();
  });

  it("marca LIST_AVG_FALLBACK sin exigir el campo en backs viejos", () => {
    expect(isListAvgFallback({ costSource: "LIST_AVG_FALLBACK" })).toBe(true);
    expect(isListAvgFallback({ costSource: "MOVING_AVG" })).toBe(false);
    expect(isListAvgFallback({})).toBe(false);
    expect(isListAvgFallback(undefined)).toBe(false);
  });

  it("previewRow deja el leatherCost del back y no lo recalcula", () => {
    const row = {
      productId: 1,
      categoryCode: "BOLS",
      materialCost: 10,
      leatherCost: 16.5,
      leatherAvgCost: 8.25,
      laborCost: 5,
      prdTime: 0.5,
      totalCost: 31.5,
      salePrice: 100,
    };
    const next = previewRow(row, { prdTime: 1 }, { mesas: 10, cinchos: 8 });
    expect(next.leatherCost).toBe(16.5);
    expect(next.leatherAvgCost).toBe(8.25);
    expect(next.laborCost).toBe(10);
    expect(next.totalCost).toBe(36.5);
  });
});
