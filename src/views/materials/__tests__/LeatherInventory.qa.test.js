import React from "react";
import { MemoryRouter } from "react-router-dom";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import LeatherInventory from "../LeatherInventory";
import { UNIT_COST_LABEL, UNIT_COST_REQUIRED_MSG } from "../leather/leatherModel";
import { fmtMoney } from "utils/financeFormat";
import {
  cancelLeatherMovement,
  createLeatherReception,
  getLeatherControlMovements,
  getLeatherControlOverview,
  updateLeatherMovement,
} from "services/leatherInventoryService";
import { getMaterials } from "services/materialService";
import { getSuppliers } from "services/supplierService";
import { showError, showSuccess } from "utils/notificationHelper";

jest.mock("hooks/useLeatherByMaterials", () => () => ({ byMaterials: false, canDeliver: true }));
jest.mock("services/leatherInventoryService");
jest.mock("services/materialService");
jest.mock("services/supplierService");
jest.mock("services/productService", () => ({ getProducts: jest.fn().mockResolvedValue([]) }));
jest.mock("services/productionOrderService", () => ({ getProductionOrderById: jest.fn() }));
jest.mock("utils/notificationHelper", () => ({
  showError: jest.fn(),
  showSuccess: jest.fn(),
}));
jest.mock("xlsx-js-style", () => ({
  utils: { book_new: jest.fn(() => ({})), book_append_sheet: jest.fn(), aoa_to_sheet: jest.fn() },
  writeFile: jest.fn(),
}));

const overview = ({ stockValue = 99, rowStockValue = 99, avgCost = 8, stockFt2 = 10 } = {}) => ({
  from: "2026-12-01",
  to: "2026-12-31",
  price: { pricePerSqft: 7.75, cinchoPricePerSqft: 7.75, isDefault: true, suppliers: 0 },
  totals: {
    stockFt2,
    stockValue,
    deliveredFt2: 2,
    deliveredValue: 16,
    receivedFt2: 10,
    receivedValue: 80,
    receivedPurchaseCost: 80,
    pendingFt2: 0,
    pendingValue: 0,
    withStock: 1,
    leathers: 1,
    deliveries: 1,
    receptions: 1,
    pendingTasks: 0,
    shortages: 0,
  },
  rows: [
    {
      materialId: 1,
      name: "Cuero negro",
      sku: "CUE-01",
      stockFt2,
      stockValue: rowStockValue,
      avgCost,
      lastUnitCost: null,
      deliveredFt2: 2,
      receivedFt2: 10,
      pendingFt2: 0,
    },
  ],
});

const movement = {
  id: 99,
  movementType: "ENTRADA",
  materialId: 1,
  materialName: "Cuero negro",
  quantity: 10,
  movementDate: "2026-12-01",
  deliveredBy: "Ana",
  receivedBy: "Luis",
  unitCost: 8,
};

const stubPopup = () => ({
  document: { write: jest.fn(), close: jest.fn() },
  focus: jest.fn(),
  print: jest.fn(),
});

beforeEach(() => {
  jest.resetAllMocks();
  getLeatherControlOverview.mockResolvedValue(overview());
  getLeatherControlMovements.mockResolvedValue({
    items: [movement],
    total: 1,
    summary: { count: 1, receivedFt2: 10, receivedValue: 80, deliveredFt2: 0, deliveredValue: 0 },
  });
  getMaterials.mockResolvedValue([{ id: 1, name: "Cuero negro", sku: "CUE-01" }]);
  getSuppliers.mockResolvedValue([]);
  createLeatherReception.mockResolvedValue({ id: 100, materialId: 1, quantity: 2, unitCost: 12.3456 });
  updateLeatherMovement.mockResolvedValue({ id: 99 });
  cancelLeatherMovement.mockResolvedValue({ id: 99, cancelled: true });
  window.open = jest.fn(stubPopup);
});

afterEach(cleanup);

const renderView = () =>
  render(
    <MemoryRouter>
      <LeatherInventory />
    </MemoryRouter>
  );

const openReception = async () => {
  renderView();
  await screen.findByText("Control de Cuero");
  fireEvent.click(screen.getByRole("button", { name: /Recepción/ }));
  await screen.findByLabelText(UNIT_COST_LABEL);
  fireEvent.click(await screen.findByRole("button", { name: /Cuero negro/ }));
  return screen.getByRole("dialog");
};

const addLine = (dialog, { qty, unitCost }) => {
  fireEvent.change(within(dialog).getByPlaceholderText("0.000"), { target: { value: qty } });
  fireEvent.change(within(dialog).getByLabelText(UNIT_COST_LABEL), { target: { value: unitCost } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));
};

test("el KPI de existencia usa stockValue del back aunque qty × avgCost sea otro", async () => {
  renderView();
  const kpi = await screen.findByRole("group", { name: /En existencia/ });
  expect(kpi.getAttribute("aria-label")).toContain(fmtMoney(99));
  expect(kpi.getAttribute("aria-label")).not.toContain(fmtMoney(80));
});

test("bloquea agregar recepción con unitCost negativo", async () => {
  const dialog = await openReception();
  addLine(dialog, { qty: "2", unitCost: "-1" });
  expect(await screen.findByTestId("reception-error")).toHaveTextContent(UNIT_COST_REQUIRED_MSG);
  expect(createLeatherReception).not.toHaveBeenCalled();
});

test("bloquea agregar recepción con unitCost no numérico", async () => {
  const dialog = await openReception();
  addLine(dialog, { qty: "2", unitCost: "abc" });
  expect(await screen.findByTestId("reception-error")).toHaveTextContent(UNIT_COST_REQUIRED_MSG);
  expect(createLeatherReception).not.toHaveBeenCalled();
});

test("acepta unitCost decimal 12.3456 y lo envía como number", async () => {
  const dialog = await openReception();
  addLine(dialog, { qty: "2", unitCost: "12.3456" });
  fireEvent.change(within(dialog).getByPlaceholderText("Quien recibe"), { target: { value: "Luis" } });
  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: /Registrar recepción/ }));
  });
  await waitFor(() => expect(createLeatherReception).toHaveBeenCalledTimes(1));
  expect(createLeatherReception.mock.calls[0][0].unitCost).toBe(12.3456);
  expect(typeof createLeatherReception.mock.calls[0][0].unitCost).toBe("number");
  await waitFor(() => expect(showSuccess).toHaveBeenCalled());
  await waitFor(() => expect(within(dialog).getByRole("button", { name: /Registrar recepción \(0\)/ })).toBeDisabled());
});

test("editar recepción con éxito cierra el modal y recarga", async () => {
  renderView();
  await screen.findByText("Control de Cuero");
  fireEvent.click(screen.getByRole("tab", { name: "Movimientos" }));
  fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
  await screen.findByText(/Editar Movimiento #99/);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Guardar Cambios" }));
  });
  await waitFor(() => expect(updateLeatherMovement).toHaveBeenCalledWith(99, expect.any(Object)));
  expect(showSuccess).toHaveBeenCalled();
  expect(showError).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByText(/Editar Movimiento #99/)).not.toBeInTheDocument());
  expect(getLeatherControlOverview.mock.calls.length).toBeGreaterThan(1);
});

test("anular recepción con éxito cierra el modal y recarga", async () => {
  renderView();
  await screen.findByText("Control de Cuero");
  fireEvent.click(screen.getByRole("tab", { name: "Movimientos" }));
  fireEvent.click(await screen.findByRole("button", { name: "Anular" }));
  expect(await screen.findByText("Anular Movimiento")).toBeInTheDocument();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Anulación" }));
  });
  await waitFor(() => expect(cancelLeatherMovement).toHaveBeenCalledWith(99, ""));
  expect(showSuccess).toHaveBeenCalled();
  expect(showError).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByText("Anular Movimiento")).not.toBeInTheDocument());
  expect(getLeatherControlOverview.mock.calls.length).toBeGreaterThan(1);
});
