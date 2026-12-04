import React from "react";
import { render, screen, within, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import LeatherMovingAvgTable, { LeatherMovingAvgRows } from "../LeatherMovingAvgTable";
import { AVG_COST_NULL_HINT } from "views/materials/leather/leatherModel";
import { fmtMoney } from "utils/financeFormat";
import { getLeatherInventory } from "services/leatherInventoryService";

jest.mock("services/leatherInventoryService", () => ({
  getLeatherInventory: jest.fn(),
}));

const PRECISE_AVG = 7.123456;
const PRECISE_DISPLAY = fmtMoney(PRECISE_AVG, { decimals: 4 });

const dataCells = (sku) => {
  const row = screen.getByRole("rowheader", { name: new RegExp(sku) }).closest("tr");
  return within(row).getAllByRole("cell");
};

test("avgCost 7.123456 se muestra con el formato de 4 decimales del componente, sin arrastre extra", () => {
  render(
    <LeatherMovingAvgRows
      rows={[
        {
          materialId: 1,
          sku: "CUE-PREC",
          name: "Cuero preciso",
          avgCost: PRECISE_AVG,
          lastReceiptDate: "2026-11-20",
          avgCostUpdatedAt: "2026-11-20T14:30:00",
        },
      ]}
    />
  );
  expect(PRECISE_DISPLAY).toBe("Q 7.1235");
  expect(screen.getByText(PRECISE_DISPLAY)).toBeInTheDocument();
  expect(screen.queryByText("Q 7.123456")).not.toBeInTheDocument();
  expect(screen.queryByText("Q 7.1200")).not.toBeInTheDocument();
  expect(screen.queryByText("Q 7.12")).not.toBeInTheDocument();
});

test("sin lastReceiptDate muestra guión en esa columna y deja el promedio", () => {
  render(
    <LeatherMovingAvgRows
      rows={[
        {
          materialId: 2,
          sku: "CUE-NODATE",
          name: "Sin última recepción",
          avgCost: 8.5,
          avgCostUpdatedAt: "2026-11-20T14:30:00",
        },
      ]}
    />
  );
  const [avgCell, lastReceiptCell] = dataCells("CUE-NODATE");
  expect(avgCell).toHaveTextContent("Q 8.5000");
  expect(lastReceiptCell).toHaveTextContent("—");
  expect(lastReceiptCell).not.toHaveTextContent(AVG_COST_NULL_HINT);
});

test("la tabla de promedio ponderado es de solo lectura: sin inputs ni guardar el avg", async () => {
  getLeatherInventory.mockResolvedValue({
    items: [
      {
        materialId: 1,
        sku: "CUE-01",
        name: "Cuero negro",
        avgCost: 8.5,
        lastReceiptDate: "2026-11-20",
        avgCostUpdatedAt: "2026-11-20T00:30:00",
      },
    ],
  });
  render(<LeatherMovingAvgTable />);
  const section = await screen.findByRole("region", { name: "Costo promedio ponderado del cuero" });
  await waitFor(() => expect(within(section).getByText("CUE-01")).toBeInTheDocument());
  expect(within(section).queryByRole("textbox")).not.toBeInTheDocument();
  expect(within(section).queryByRole("spinbutton")).not.toBeInTheDocument();
  expect(within(section).queryByRole("button", { name: /guardar/i })).not.toBeInTheDocument();
  expect(within(section).getByRole("table").querySelectorAll("input")).toHaveLength(0);
});

test("lastReceiptDate y avgCostUpdatedAt se pintan en hora de Guatemala, sin corrimiento de TZ", () => {
  render(
    <LeatherMovingAvgRows
      rows={[
        {
          materialId: 3,
          sku: "CUE-TZ",
          name: "Cuero TZ",
          avgCost: 8,
          lastReceiptDate: "2026-11-20",
          avgCostUpdatedAt: "2026-11-20T00:30:00",
        },
      ]}
    />
  );
  const [, lastReceiptCell, updatedCell] = dataCells("CUE-TZ");
  expect(lastReceiptCell).toHaveTextContent("20/11/2026");
  expect(lastReceiptCell).not.toHaveTextContent("19/11/2026");
  expect(lastReceiptCell).not.toHaveTextContent("21/11/2026");
  expect(updatedCell.textContent).toMatch(/20\/11\/2026/);
  expect(updatedCell.textContent).toMatch(/12:30|00:30/);
  expect(updatedCell.textContent).not.toMatch(/19\/11\/2026/);
  expect(updatedCell.textContent).not.toMatch(/21\/11\/2026/);
});

test("avgCostUpdatedAt con instante Z se convierte a wall-clock de Guatemala", () => {
  render(
    <LeatherMovingAvgRows
      rows={[
        {
          materialId: 4,
          sku: "CUE-Z",
          name: "Cuero Z",
          avgCost: 8,
          lastReceiptDate: "2026-11-20",
          avgCostUpdatedAt: "2026-11-20T06:00:00Z",
        },
      ]}
    />
  );
  const [, , updatedCell] = dataCells("CUE-Z");
  expect(updatedCell.textContent).toMatch(/20\/11\/2026/);
  expect(updatedCell.textContent).toMatch(/12:00|00:00/);
  expect(updatedCell.textContent).not.toMatch(/19\/11\/2026/);
});
