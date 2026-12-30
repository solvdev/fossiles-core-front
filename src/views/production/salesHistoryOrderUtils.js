export const MONTH_NAMES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

export const lineKey = (line) => `${line.productId}|${line.colorId ?? ""}|${line.size || ""}`;

/** Mes a producir por defecto: el que viene. Su historial es el mismo mes del año anterior. */
export function defaultHistoryPeriod(today = new Date()) {
  const target = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  return { year: target.getFullYear() - 1, month: target.getMonth() + 1 };
}

/** Cantidad a producir de una línea: lo que escribió el usuario o, si no tocó nada, lo sugerido. */
export function quantityFor(line, edits) {
  const edited = edits[lineKey(line)];
  if (edited === undefined || edited === "") return Number(line.suggested) || 0;
  const n = Math.floor(Number(edited));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Valores iniciales para el formulario de nueva orden: OPK (NORMAL, KIOSCOS) con los productos sin talla y OPC
 * (CINCHOS_FOSSILES, KIOSCOS) con los cinchos, agrupados por producto + color. Esta pantalla no crea órdenes:
 * la orden se revisa y se guarda en Órdenes de producción.
 */
export function buildHistoryOrder(kind, lines, edits, { year, month, growthPercent, coverageMonths }) {
  const isCincho = kind === "OPC";
  const items = new Map();
  (lines || []).forEach((line) => {
    if (Boolean(line.cincho) !== isCincho) return;
    const quantity = quantityFor(line, edits);
    if (quantity <= 0) return;
    const key = `${line.productId}|${line.colorId ?? ""}`;
    const item = items.get(key) || {
      productId: line.productId,
      colorId: line.colorId ?? null,
      quantity: 0,
      sizes: {},
      observations: "",
    };
    item.quantity += quantity;
    if (isCincho && line.size) item.sizes[line.size] = (item.sizes[line.size] || 0) + quantity;
    items.set(key, item);
  });
  const growth = Number(growthPercent) || 0;
  const coverage = Number(coverageMonths) || 1;
  const details = [
    growth !== 0 ? `crecimiento ${growth > 0 ? "+" : ""}${growth}%` : null,
    coverage !== 1 ? `cobertura de ${coverage} meses` : null,
  ].filter(Boolean);
  return {
    orderType: isCincho ? "CINCHOS_FOSSILES" : "NORMAL",
    forKiosk: true,
    customerName: "KIOSCOS",
    observations:
      `Sugerida por las ventas de ${MONTH_NAMES[month - 1]} ${year}, menos existencia y producción en curso` +
      (details.length ? ` (${details.join(", ")}).` : "."),
    distributionId: null,
    distributionNumber: null,
    items: [...items.values()],
  };
}
