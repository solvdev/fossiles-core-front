import React from "react";
import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import LeatherStockPanel from "../LeatherStockPanel";
import { fmtMoney } from "utils/financeFormat";

const noop = jest.fn();

const renderPanel = (rows) =>
  render(
    <LeatherStockPanel
      rows={rows}
      loading={false}
      onReceive={noop}
      onKardex={noop}
      onMovements={noop}
      onTogglePrimary={noop}
    />
  );

const valueCell = (sku) => {
  const row = screen.getByText(sku).closest("tr");
  return within(row).getAllByRole("cell")[3];
};

test("usa stockValue del back aunque qty × avgCost sea distinto", () => {
  renderPanel([
    {
      materialId: 1,
      name: "Cuero negro",
      sku: "CUE-01",
      stockFt2: 10,
      avgCost: 8,
      stockValue: 99,
      deliveredFt2: 0,
      receivedFt2: 0,
      pendingFt2: 0,
    },
  ]);
  expect(valueCell("CUE-01")).toHaveTextContent(fmtMoney(99));
  expect(valueCell("CUE-01")).not.toHaveTextContent(fmtMoney(80));
});

test("si no hay stockValue, muestra qty × avgCost", () => {
  renderPanel([
    {
      materialId: 2,
      name: "Cuero café",
      sku: "CUE-02",
      stockFt2: 10,
      avgCost: 8.25,
      deliveredFt2: 0,
      receivedFt2: 0,
      pendingFt2: 0,
    },
  ]);
  expect(valueCell("CUE-02")).toHaveTextContent(fmtMoney(82.5));
});

test("avgCost null no muestra NaN y deja el valor vacío", () => {
  renderPanel([
    {
      materialId: 3,
      name: "Cuero sin avg",
      sku: "CUE-03",
      stockFt2: 10,
      avgCost: null,
      deliveredFt2: 0,
      receivedFt2: 0,
      pendingFt2: 0,
    },
  ]);
  const cell = valueCell("CUE-03");
  expect(cell).toHaveTextContent("—");
  expect(cell.textContent).not.toMatch(/\bNaN\b/);
  expect(document.body.textContent).not.toMatch(/\bNaN\b/);
});

test("cantidad negativa no tumba la tabla ni muestra NaN", () => {
  renderPanel([
    {
      materialId: 4,
      name: "Cuero negativo",
      sku: "CUE-NEG",
      stockFt2: -3,
      avgCost: 8,
      deliveredFt2: 0,
      receivedFt2: 0,
      pendingFt2: 0,
    },
  ]);
  expect(screen.getByText("CUE-NEG")).toBeInTheDocument();
  expect(screen.getByText("Cuero negativo")).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/\bNaN\b/);
  expect(valueCell("CUE-NEG")).toHaveTextContent(fmtMoney(-24));
});
