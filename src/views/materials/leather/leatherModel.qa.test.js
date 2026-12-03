import { displayStockValue, overviewStockValue } from "./leatherModel";

test("cantidad negativa × avgCost no produce NaN", () => {
  expect(displayStockValue({ stockFt2: -3, avgCost: 8 })).toBe(-24);
  expect(Number.isNaN(displayStockValue({ stockFt2: -3, avgCost: 8 }))).toBe(false);
});

test("avgCost null no produce NaN ni 0 inventado", () => {
  expect(displayStockValue({ stockFt2: 10, avgCost: null })).toBeNull();
  expect(displayStockValue({ stockFt2: -3, avgCost: null })).toBeNull();
});

test("overviewStockValue ignora qty × avg cuando el total del back viene distinto", () => {
  expect(
    overviewStockValue({
      totals: { stockValue: 99 },
      rows: [{ stockFt2: 10, avgCost: 8, stockValue: 80 }],
    })
  ).toBe(99);
});
