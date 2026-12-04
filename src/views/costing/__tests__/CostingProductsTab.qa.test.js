import React from "react";
import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import CostingProductsTab from "../CostingProductsTab";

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
  leatherCost: 16.5,
  leatherMaterialId: 9,
  leatherSku: "CUE-01",
  leatherAvgCost: 8.25,
  costSource: "MOVING_AVG",
  prdTime: 1,
  laborCost: 10,
  manualCost: null,
  totalCost: 46.5,
  costPct: 0.2325,
  flags: [],
  ...over,
});

const renderTab = (products) =>
  render(
    <div className="kfin cst">
      <CostingProductsTab products={products} settings={settings} onSaved={jest.fn()} notify={jest.fn()} />
    </div>
  );

const leatherCell = () => {
  const row = screen.getByText("FOSS-1").closest("tr");
  return within(row).getAllByRole("cell")[3];
};

test("leatherMaterialId null no tumba la fila ni inventa insignia", () => {
  renderTab([product({ leatherMaterialId: null, leatherSku: null, leatherAvgCost: null, costSource: null })]);
  expect(screen.getByText("FOSS-1")).toBeInTheDocument();
  expect(screen.getByText("Bolso")).toBeInTheDocument();
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/\bNaN\b/);
});

test("el costo de cuero de la fila es el del back; el 7.75 de lista no se cuela", () => {
  renderTab([product()]);
  const cell = leatherCell();
  expect(cell).toHaveTextContent("Q 16.50");
  expect(cell).toHaveTextContent("CUE-01");
  expect(cell).toHaveTextContent("Q 8.2500/pie²");
  expect(cell).not.toHaveTextContent("Q 15.50");
  expect(cell).not.toHaveTextContent("Q 7.75");
  expect(cell).not.toHaveTextContent("Q 7.7500");
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
});
