/** Lógica pura de la pestaña Recetas (Costeo de productos). */

const norm = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Coincide si todas las palabras de la búsqueda aparecen en alguno de los textos. */
export const matches = (query, ...texts) => {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm(texts.join(" "));
  return words.every((w) => hay.includes(w));
};

/** Costo de una línea de receta: cantidad × costo unitario × medida (la medida solo si es > 0 y ≠ 1). */
export const lineCost = (line) => {
  const qty = Number(line.quantity);
  const unit = Number(line.unitCost);
  if (!Number.isFinite(qty) || !Number.isFinite(unit) || line.unitCost === null || line.unitCost === undefined) {
    return null;
  }
  const m = Number(line.measurement);
  const factor = Number.isFinite(m) && m > 0 && m !== 1 ? m : 1;
  return qty * unit * factor;
};

export const filterProducts = (products, { search = "", category = "", exclude = null } = {}) =>
  (products || []).filter(
    (p) =>
      p.productId !== exclude &&
      (!category || (p.category || "Sin categoría") === category) &&
      matches(search, p.code, p.name, p.category)
  );

export const categoriesOf = (rows) =>
  [...new Set((rows || []).map((r) => r.category || "Sin categoría"))].sort((a, b) => a.localeCompare(b));

/** Recetas (bom) distintas dentro de las líneas de un producto, en el orden en que llegan. */
export const bomsOf = (lines) => {
  const seen = new Map();
  (lines || []).forEach((l) => {
    if (!seen.has(l.bomId)) seen.set(l.bomId, { bomId: l.bomId, bomName: l.bomName, bomColor: l.bomColor, items: 0 });
    seen.get(l.bomId).items += 1;
  });
  return [...seen.values()];
};

/** Rango de pie² entre los colores de un producto. */
export const leatherRange = (row) => {
  const qs = (row.colors || []).map((c) => Number(c.qtyPerUnit)).filter(Number.isFinite);
  if (!qs.length) return null;
  return { min: Math.min(...qs), max: Math.max(...qs), varies: Math.min(...qs) !== Math.max(...qs) };
};

export const filterLeather = (rows, { search = "", category = "", onlyVarying = false, activeOnly = true } = {}) =>
  (rows || []).filter((r) => {
    if (activeOnly && r.status && !["A", "ACTIVE"].includes(String(r.status).toUpperCase())) return false;
    if (category && (r.category || "Sin categoría") !== category) return false;
    if (onlyVarying && !leatherRange(r)?.varies) return false;
    return matches(search, r.code, r.name, r.category);
  });

const draftKey = (productId, colorId) => `${productId}:${colorId ?? ""}`;
export { draftKey };

/** Borradores { "productId:colorId": "1.75" } → cambios para el back (solo valores válidos > 0). */
export const leatherUpdatesFromDrafts = (drafts) =>
  Object.entries(drafts || {})
    .filter(([, v]) => v !== "" && Number(v) > 0)
    .map(([k, v]) => {
      const [productId, colorId] = k.split(":");
      return {
        productId: Number(productId),
        colorId: colorId === "" ? null : Number(colorId),
        allColors: false,
        qtyPerUnit: Number(v),
      };
    });

/** Texto de resultado de una operación en lote. */
export const resultMessage = (res, verb) => {
  const parts = [`${res.changed} ${res.changed === 1 ? "línea" : "líneas"} ${verb}.`];
  if (res.skipped) parts.push(`${res.skipped} sin cambio.`);
  if (res.warnings?.length) parts.push(res.warnings.slice(0, 4).join(" "));
  if (res.warnings?.length > 4) parts.push(`(+${res.warnings.length - 4} avisos más)`);
  return parts.join(" ");
};
