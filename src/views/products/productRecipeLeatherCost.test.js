import { leatherPreviewUnitCost, recipeLeatherMaterialId } from "./productRecipeLeatherCost";

describe("recipeLeatherMaterialId", () => {
  it("usa leatherMaterialId de la BOM", () => {
    expect(recipeLeatherMaterialId({ leatherMaterialId: 9 })).toBe(9);
    expect(recipeLeatherMaterialId({ leatherMaterialId: "12" })).toBe(12);
  });

  it("si no hay campo, usa el material de cuero primario de la receta", () => {
    const materials = [
      { id: 1, isPrimaryLeather: false },
      { id: 4, isPrimaryLeather: true },
    ];
    expect(recipeLeatherMaterialId({ items: [{ materialId: 1 }, { materialId: 4 }] }, materials)).toBe(4);
  });

  it("sin receta ni id queda null", () => {
    expect(recipeLeatherMaterialId(null)).toBeNull();
    expect(recipeLeatherMaterialId({ items: [] })).toBeNull();
    expect(recipeLeatherMaterialId({ leatherMaterialId: 0 })).toBeNull();
  });
});

describe("leatherPreviewUnitCost", () => {
  it("con materialId usa avgCost del back y no el de lista", () => {
    expect(
      leatherPreviewUnitCost({
        materialId: 9,
        avgCost: 8.5,
        isCincho: false,
        listGeneral: 7.75,
        listCincho: 9,
      })
    ).toBe(8.5);
  });

  it("sin materialId o sin avgCost (back viejo) usa el precio de lista", () => {
    expect(
      leatherPreviewUnitCost({
        materialId: null,
        avgCost: 8.5,
        isCincho: false,
        listGeneral: 7.75,
        listCincho: 9,
      })
    ).toBe(7.75);
    expect(
      leatherPreviewUnitCost({
        materialId: 9,
        avgCost: undefined,
        isCincho: true,
        listGeneral: 7.75,
        listCincho: 9.25,
      })
    ).toBe(9.25);
    expect(
      leatherPreviewUnitCost({
        materialId: 9,
        avgCost: null,
        isCincho: false,
        listGeneral: 7.75,
        listCincho: 9,
      })
    ).toBe(7.75);
  });
});
