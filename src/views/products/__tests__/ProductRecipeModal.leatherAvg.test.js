import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import ProductRecipeModal from "../ProductRecipeModal";
import { getProductById } from "services/productService";
import { getBomsByProductId } from "services/bomService";
import { getMaterials } from "services/materialService";
import { getUoms } from "services/uomService";
import { getProductCategories } from "services/productCategoryService";
import { getCurrentManufacturingCosts } from "services/systemConfigService";
import { getLeatherPrice } from "services/productCostingService";

jest.mock("services/productService", () => ({
  getProductById: jest.fn(),
  updateProduct: jest.fn(),
}));
jest.mock("services/bomService");
jest.mock("services/materialService");
jest.mock("services/uomService");
jest.mock("services/productCategoryService");
jest.mock("services/systemConfigService");
jest.mock("services/productCostingService", () => ({
  getLeatherPrice: jest.fn(),
}));

const product = {
  id: 1,
  code: "FOSS-1",
  name: "Bolso",
  categoryId: 10,
  prdTime: 1,
  salePrice: 200,
  leatherConsumption: 2,
  status: "A",
  requiresMaterials: true,
};

const bomWithLeather = {
  id: 3,
  productId: 1,
  status: "A",
  leatherMaterialId: 9,
  items: [{ materialId: 20, quantity: 1 }],
};

beforeEach(() => {
  jest.resetAllMocks();
  getProductById.mockResolvedValue(product);
  getBomsByProductId.mockResolvedValue([bomWithLeather]);
  getMaterials.mockResolvedValue([{ id: 20, name: "Hilo", sku: "H-1", unitCost: 1, uomId: 1 }]);
  getUoms.mockResolvedValue([{ id: 1, name: "unidad", code: "UN" }]);
  getProductCategories.mockResolvedValue([{ id: 10, code: "BOLS", name: "Bolsas" }]);
  getCurrentManufacturingCosts.mockResolvedValue({ costoHoraCinchos: 0, costoHoraMesas: 10 });
  getLeatherPrice.mockResolvedValue({ pricePerSqft: 7.75, cinchoPricePerSqft: 7.75 });
});

afterEach(cleanup);

const open = () => render(<ProductRecipeModal productId={1} productName="Bolso" isOpen toggle={jest.fn()} />);

test("con leatherMaterialId pide avgCost y lo usa en el preview (qty × unit)", async () => {
  getLeatherPrice.mockImplementation(({ materialId } = {}) =>
    Promise.resolve(
      materialId
        ? { pricePerSqft: 7.75, materialId: 9, avgCost: 8.5, costSource: "MOVING_AVG" }
        : { pricePerSqft: 7.75, cinchoPricePerSqft: 7.75 }
    )
  );
  open();
  await waitFor(() => expect(getLeatherPrice).toHaveBeenCalledWith({ materialId: 9 }));
  expect(await screen.findByText("2.00 ft² × Q8.50/ft²")).toBeInTheDocument();
  expect(screen.getByText("Q 17.00")).toBeInTheDocument();
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
  expect(screen.queryByText(/promedio de proveedores/)).not.toBeInTheDocument();
});

test("muestra Promedio de lista cuando costSource es LIST_AVG_FALLBACK", async () => {
  getLeatherPrice.mockImplementation(({ materialId } = {}) =>
    Promise.resolve(
      materialId
        ? { pricePerSqft: 7.75, materialId: 9, avgCost: 7.75, costSource: "LIST_AVG_FALLBACK" }
        : { pricePerSqft: 7.75 }
    )
  );
  open();
  expect(await screen.findByText("Promedio de lista")).toHaveAttribute(
    "title",
    expect.stringMatching(/promedio de lista/i)
  );
  expect(screen.getByText("2.00 ft² × Q7.75/ft²")).toBeInTheDocument();
});

test("sin material de cuero o sin avgCost (back viejo) mantiene el precio de lista", async () => {
  getBomsByProductId.mockResolvedValue([{ id: 3, productId: 1, status: "A", items: [{ materialId: 20, quantity: 1 }] }]);
  getLeatherPrice.mockResolvedValue({ pricePerSqft: 7.75, cinchoPricePerSqft: 9 });
  open();
  await waitFor(() => expect(getLeatherPrice).toHaveBeenCalled());
  expect(getLeatherPrice.mock.calls.every((c) => !c[0] || !c[0].materialId)).toBe(true);
  expect(await screen.findByText(/2.00 ft² × Q7.75\/ft² \(promedio de proveedores\)/)).toBeInTheDocument();
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
});

test("con materialId pero sin avgCost en la respuesta usa lista y no se cae", async () => {
  getLeatherPrice.mockImplementation(({ materialId } = {}) =>
    Promise.resolve(materialId ? { pricePerSqft: 6.5, materialId: 9 } : { pricePerSqft: 7.75 })
  );
  open();
  await waitFor(() => expect(getLeatherPrice).toHaveBeenCalledWith({ materialId: 9 }));
  expect(await screen.findByText(/2.00 ft² × Q6.50\/ft² \(promedio de proveedores\)/)).toBeInTheDocument();
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
});
