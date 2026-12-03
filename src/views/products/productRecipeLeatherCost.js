/** Id de cuero de la receta: campo de la BOM o el material marcado como cuero primario. */
export const recipeLeatherMaterialId = (bom, materials = []) => {
  const fromBom = bom?.leatherMaterialId;
  if (fromBom !== undefined && fromBom !== null && fromBom !== "") {
    const n = Number(fromBom);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const primary = (bom?.items || []).find((item) => {
    const material = materials.find((m) => Number(m.id) === Number(item.materialId));
    return Boolean(material?.isPrimaryLeather);
  });
  const id = primary?.materialId;
  if (id === undefined || id === null || id === "") return null;
  const n = Number(id);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * Costo/pie² para el preview de la receta: avgCost del back si vino; si no, precio de lista (back viejo).
 * No promedia. Multiplicar por pie² lo hace el caller, como hoy.
 */
export const leatherPreviewUnitCost = ({ materialId, avgCost, isCincho, listGeneral, listCincho }) => {
  if (materialId) {
    if (avgCost !== null && avgCost !== undefined && avgCost !== "") {
      const n = Number(avgCost);
      if (Number.isFinite(n)) return n;
    }
  }
  const list = isCincho ? listCincho : listGeneral;
  const n = Number(list);
  return Number.isFinite(n) ? n : 0;
};
