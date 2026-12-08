import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  leatherConsumption: 2.5,
  status: "A",
  requiresMaterials: true,
};

const bom = (id, leatherMaterialId, name) => ({
  id,
  productId: 1,
  status: "A",
  bomName: name,
  leatherMaterialId,
  items: [{ materialId: 20, quantity: 1 }],
});

beforeEach(() => {
  jest.resetAllMocks();
  getProductById.mockResolvedValue(product);
  getBomsByProductId.mockResolvedValue([bom(3, 9, "BOM cuero 9")]);
  getMaterials.mockResolvedValue([{ id: 20, name: "Hilo", sku: "H-1", unitCost: 1, uomId: 1 }]);
  getUoms.mockResolvedValue([{ id: 1, name: "unidad", code: "UN" }]);
  getProductCategories.mockResolvedValue([{ id: 10, code: "BOLS", name: "Bolsas" }]);
  getCurrentManufacturingCosts.mockResolvedValue({ costoHoraCinchos: 0, costoHoraMesas: 10 });
  getLeatherPrice.mockResolvedValue({ pricePerSqft: 7.75, cinchoPricePerSqft: 7.75 });
});

afterEach(cleanup);

const open = () => render(<ProductRecipeModal productId={1} productName="Bolso" isOpen toggle={jest.fn()} />);

const leatherBlock = async () => {
  const label = await screen.findByText((text, el) => el?.tagName === "SMALL" && text.trim().startsWith("Cuero"));
  return label.closest("div");
};

test("el preview es exactamente avgCost × pie² (7.123456 × 2.5) y no el 7.75 de lista", async () => {
  getLeatherPrice.mockImplementation(({ materialId } = {}) =>
    Promise.resolve(
      materialId
        ? { pricePerSqft: 7.75, materialId: 9, avgCost: 7.123456, costSource: "MOVING_AVG" }
        : { pricePerSqft: 7.75, cinchoPricePerSqft: 7.75 }
    )
  );
  open();
  await waitFor(() => expect(getLeatherPrice).toHaveBeenCalledWith({ materialId: 9 }));
  const total = (7.123456 * 2.5).toFixed(2);
  expect(await screen.findByText(`Q ${total}`)).toBeInTheDocument();
  expect(screen.getByText(/2\.50 ft² × Q7\.12\/ft²/)).toBeInTheDocument();
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
  expect(screen.queryByText(`Q ${(7.75 * 2.5).toFixed(2)}`)).not.toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/\bNaN\b/);
});

test("avgCost null no muestra NaN y cae al precio de lista", async () => {
  getLeatherPrice.mockImplementation(({ materialId } = {}) =>
    Promise.resolve(
      materialId
        ? { pricePerSqft: 6.5, materialId: 9, avgCost: null, costSource: null }
        : { pricePerSqft: 7.75 }
    )
  );
  open();
  await waitFor(() => expect(getLeatherPrice).toHaveBeenCalledWith({ materialId: 9 }));
  const block = await leatherBlock();
  expect(within(block).getByText("Q 16.25")).toBeInTheDocument();
  expect(within(block).getByText(/2\.50 ft² × Q6\.50\/ft² \(promedio de proveedores\)/)).toBeInTheDocument();
  expect(within(block).queryByText("Promedio de lista")).not.toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/\bNaN\b/);
});

test("cambiar el cuero de la BOM vuelve a pedir leather-price con el nuevo materialId", async () => {
  getBomsByProductId.mockResolvedValue([bom(3, 9, "BOM cuero 9"), bom(4, 11, "BOM cuero 11")]);
  getLeatherPrice.mockImplementation(({ materialId } = {}) => {
    if (materialId === 11) {
      return Promise.resolve({ pricePerSqft: 7.75, materialId: 11, avgCost: 9.25, costSource: "MOVING_AVG" });
    }
    if (materialId === 9) {
      return Promise.resolve({ pricePerSqft: 7.75, materialId: 9, avgCost: 8.5, costSource: "MOVING_AVG" });
    }
    return Promise.resolve({ pricePerSqft: 7.75, cinchoPricePerSqft: 7.75 });
  });
  open();
  await waitFor(() => expect(getLeatherPrice).toHaveBeenCalledWith({ materialId: 11 }));
  await screen.findByText(/2\.50 ft² × Q9\.25\/ft²/);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "3" } });
  await waitFor(() => expect(getLeatherPrice).toHaveBeenCalledWith({ materialId: 9 }));
  expect(await screen.findByText(/2\.50 ft² × Q8\.50\/ft²/)).toBeInTheDocument();
  expect(screen.queryByText("Promedio de lista")).not.toBeInTheDocument();
  const withId = getLeatherPrice.mock.calls.filter((c) => c[0] && c[0].materialId);
  expect([...new Set(withId.map((c) => c[0].materialId))].sort((a, b) => a - b)).toEqual([9, 11]);
});
