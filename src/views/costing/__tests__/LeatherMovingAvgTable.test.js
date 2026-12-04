import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { LeatherMovingAvgRows } from "../LeatherMovingAvgTable";
import { AVG_COST_NULL_HINT } from "views/materials/leather/leatherModel";

test("avgCost null muestra guión y el aviso de promedio de lista", () => {
  render(
    <LeatherMovingAvgRows
      rows={[
        {
          materialId: 1,
          sku: "CUE-01",
          name: "Cuero negro",
          avgCost: null,
          lastReceiptDate: null,
          avgCostUpdatedAt: null,
        },
      ]}
    />
  );
  expect(screen.getByText("CUE-01")).toBeInTheDocument();
  expect(screen.getByText("Cuero negro")).toBeInTheDocument();
  expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  expect(screen.getByText(AVG_COST_NULL_HINT)).toBeInTheDocument();
});

test("avgCost numérico se formatea en quetzales y no muestra el aviso", () => {
  render(
    <LeatherMovingAvgRows
      rows={[
        {
          materialId: 2,
          sku: "CUE-02",
          name: "Cuero café",
          avgCost: 8.5,
          lastReceiptDate: "2026-11-20",
          avgCostUpdatedAt: "2026-11-20T14:30:00",
        },
      ]}
    />
  );
  expect(screen.getByText("Q 8.5000")).toBeInTheDocument();
  expect(screen.getByText("20/11/2026")).toBeInTheDocument();
  expect(screen.queryByText(AVG_COST_NULL_HINT)).not.toBeInTheDocument();
});

test("sin campos nuevos (back viejo) no se cae", () => {
  render(<LeatherMovingAvgRows rows={[{ materialId: 3, sku: "CUE-03", name: "Viejo" }]} />);
  expect(screen.getByText("CUE-03")).toBeInTheDocument();
  expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  expect(screen.queryByText(AVG_COST_NULL_HINT)).not.toBeInTheDocument();
});
