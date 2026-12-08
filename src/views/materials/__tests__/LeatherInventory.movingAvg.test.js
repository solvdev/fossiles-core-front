import React from "react";
import { MemoryRouter } from "react-router-dom";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import LeatherInventory from "../LeatherInventory";
import { UNIT_COST_LABEL, UNIT_COST_REQUIRED_MSG } from "../leather/leatherModel";
import {
  cancelLeatherMovement,
  createLeatherReception,
  getLeatherControlMovements,
  getLeatherControlOverview,
  updateLeatherMovement,
} from "services/leatherInventoryService";
import { getMaterials } from "services/materialService";
import { getSuppliers } from "services/supplierService";
import { showError } from "utils/notificationHelper";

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

const LATER_MOVEMENTS_MSG =
  "No se puede anular la recepción: el cuero ya tiene movimientos posteriores.";

const overview = {
  from: "2026-12-01",
  to: "2026-12-31",
  price: { pricePerSqft: 7.75, cinchoPricePerSqft: 7.75, isDefault: true, suppliers: 0 },
  totals: {
    stockFt2: 10,
    stockValue: 80,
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
      stockFt2: 10,
      stockValue: 80,
      avgCost: 8,
      lastUnitCost: null,
      deliveredFt2: 2,
      receivedFt2: 10,
      pendingFt2: 0,
    },
  ],
};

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

beforeEach(() => {
  jest.resetAllMocks();
  getLeatherControlOverview.mockResolvedValue(overview);
  getLeatherControlMovements.mockResolvedValue({
    items: [movement],
    total: 1,
    summary: { count: 1, receivedFt2: 10, receivedValue: 80, deliveredFt2: 0, deliveredValue: 0 },
  });
  getMaterials.mockResolvedValue([{ id: 1, name: "Cuero negro", sku: "CUE-01" }]);
  getSuppliers.mockResolvedValue([]);
  createLeatherReception.mockResolvedValue({ id: 100, materialId: 1, quantity: 2, unitCost: 8.5 });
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
  const quick = await screen.findByRole("button", { name: /Cuero negro/ });
  fireEvent.click(quick);
  return screen.getByRole("dialog");
};

test("bloquea agregar recepción sin costo puesto en bodega > 0", async () => {
  const dialog = await openReception();
  fireEvent.change(within(dialog).getByPlaceholderText("0.000"), { target: { value: "2" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));
  expect(await screen.findByTestId("reception-error")).toHaveTextContent(UNIT_COST_REQUIRED_MSG);
  expect(showError).toHaveBeenCalledWith(UNIT_COST_REQUIRED_MSG);
  expect(createLeatherReception).not.toHaveBeenCalled();
  expect(within(dialog).getByRole("button", { name: /Registrar recepción/ })).toBeDisabled();
});

test("bloquea agregar con costo 0 y muestra el label de costo puesto", async () => {
  const dialog = await openReception();
  expect(within(dialog).getByText(/Costo puesto en bodega \(sin IVA, incl. flete\/DAI\)/)).toBeInTheDocument();
  fireEvent.change(within(dialog).getByPlaceholderText("0.000"), { target: { value: "2" } });
  fireEvent.change(within(dialog).getByLabelText(UNIT_COST_LABEL), { target: { value: "0" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));
  expect(await screen.findByTestId("reception-error")).toHaveTextContent(UNIT_COST_REQUIRED_MSG);
  expect(createLeatherReception).not.toHaveBeenCalled();
});

test("muestra el 400 del back al anular una recepción con movimientos posteriores y no cambia estado", async () => {
  cancelLeatherMovement.mockRejectedValue(new Error(LATER_MOVEMENTS_MSG));
  renderView();
  await screen.findByText("Control de Cuero");
  fireEvent.click(screen.getByRole("tab", { name: "Movimientos" }));
  fireEvent.click(await screen.findByRole("button", { name: "Anular" }));
  expect(await screen.findByText("Anular Movimiento")).toBeInTheDocument();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Confirmar Anulación" }));
  });
  expect(await screen.findByTestId("movement-action-error")).toHaveTextContent(LATER_MOVEMENTS_MSG);
  expect(showError).toHaveBeenCalledWith(LATER_MOVEMENTS_MSG);
  expect(screen.getByText("Anular Movimiento")).toBeInTheDocument();
  expect(screen.getAllByText("Cuero negro").length).toBeGreaterThan(0);
  expect(getLeatherControlOverview).toHaveBeenCalledTimes(1);
  expect(cancelLeatherMovement).toHaveBeenCalledWith(99, "");
});

test("muestra el 400 del back al editar una recepción con movimientos posteriores y deja el modal abierto", async () => {
  updateLeatherMovement.mockRejectedValue(new Error(LATER_MOVEMENTS_MSG));
  renderView();
  await screen.findByText("Control de Cuero");
  fireEvent.click(screen.getByRole("tab", { name: "Movimientos" }));
  fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
  await screen.findByText(/Editar Movimiento #99/);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Guardar Cambios" }));
  });
  expect(await screen.findByTestId("movement-action-error")).toHaveTextContent(LATER_MOVEMENTS_MSG);
  expect(showError).toHaveBeenCalledWith(LATER_MOVEMENTS_MSG);
  expect(screen.getByText(/Editar Movimiento #99/)).toBeInTheDocument();
  expect(getLeatherControlOverview).toHaveBeenCalledTimes(1);
});

test("superficie el 400 del POST de recepción sin cerrar el modal", async () => {
  createLeatherReception.mockRejectedValue(new Error("El costo unitario es obligatorio y debe ser mayor que 0."));
  const dialog = await openReception();
  fireEvent.change(within(dialog).getByPlaceholderText("0.000"), { target: { value: "2" } });
  fireEvent.change(within(dialog).getByLabelText(UNIT_COST_LABEL), { target: { value: "8.5" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));
  fireEvent.change(within(dialog).getByPlaceholderText("Quien recibe"), { target: { value: "Luis" } });
  await act(async () => {
    fireEvent.click(within(dialog).getByRole("button", { name: /Registrar recepción/ }));
  });
  await waitFor(() => expect(createLeatherReception).toHaveBeenCalled());
  expect(await screen.findByTestId("reception-error")).toHaveTextContent(
    "El costo unitario es obligatorio y debe ser mayor que 0."
  );
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});
