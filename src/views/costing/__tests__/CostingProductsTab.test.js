import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import CostingProductsTab from "../CostingProductsTab";
import LeatherCostSourceBadge from "../LeatherCostSourceBadge";

jest.mock("xlsx-js-style", () => ({ utils: { book_new: jest.fn(), book_append_sheet: jest.fn() }, writeFile: jest.fn() }));

const settings = {
  leatherAverage: 7.75,
  cinchoLeatherAverage: 7.75,
  labor: { hourlyMesas: 10, hourlyCinchos: 8 },
};

const product = (over = {}) => ({
  productId: 1,
  code: "FOSS-1",
  name: "Bolso",
  categoryCode: "BOLS",
  categoryName: "Bolsas",
  status: "A",
  salePrice: 200,
  materialCost: 20,
  leatherSqft: 2,
  leatherCost: 16,
  leatherMaterialId: 9,
  leatherSku: "CUE-01",
  leatherAvgCost: 8,
  costSource: "MOVING_AVG",
  prdTime: 1,
  laborCost: 10,
  manualCost: null,
  totalCost: 46,
  costPct: 0.23,
  flags: [],
  ...over,
});

test("muestra SKU y costo promedio del cuero en la fila", () => {
  render(
    <div className="kfin cst">
      <CostingProductsTab products={[product()]} settings={settings} onSaved={jest.fn()} notify={jest.fn()} />
    </div>
  );
  expect(screen.getByText(/CUE-01/)).toBeInTheDocument();
  expect(screen.getByText(/Q 8.0000\/pie²/)).toBeInTheDocument();
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
});

test("costSource LIST_AVG_FALLBACK muestra la insignia con tooltip", () => {
  render(
    <div className="kfin cst">
      <CostingProductsTab
        products={[product({ costSource: "LIST_AVG_FALLBACK", leatherAvgCost: 7.75 })]}
        settings={settings}
        onSaved={jest.fn()}
        notify={jest.fn()}
      />
    </div>
  );
  const badge = screen.getByText("Promedio de lista");
  expect(badge).toBeInTheDocument();
  expect(badge).toHaveAttribute("title", expect.stringMatching(/promedio de lista/i));
});

test("filas sin los campos nuevos no se caen ni muestran insignia", () => {
  const legacy = product();
  delete legacy.leatherSku;
  delete legacy.leatherAvgCost;
  delete legacy.leatherMaterialId;
  delete legacy.costSource;
  render(
    <div className="kfin cst">
      <CostingProductsTab products={[legacy]} settings={settings} onSaved={jest.fn()} notify={jest.fn()} />
    </div>
  );
  expect(screen.getByText("FOSS-1")).toBeInTheDocument();
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
});

test("LeatherCostSourceBadge ignora MOVING_AVG y campos ausentes", () => {
  const { rerender } = render(<LeatherCostSourceBadge costSource="MOVING_AVG" />);
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
  rerender(<LeatherCostSourceBadge />);
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
});
