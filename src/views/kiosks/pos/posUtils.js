import {
  filterCartLinesForPromotion,
  productMatchesAudienceFilter,
  resolveBestTierPercentForLine,
  lineMatchesPromotionTier,
  lineMatchesPromotionAudience,
} from "utils/productAudienceHelper";
import { hasInventorySizeBreakdown } from "utils/inventoryVariantHelper";
import { isPackagingProductCode } from "utils/kioskPackagingHelper";
import { posLineChargesFinalPrice, cartLinesForEntrecuerosVolume, isUnitPriceEdited } from "./posPriceOverride";
import {
  appendWalletMaterialToProductName,
  extractStockBrand,
  getCinchoAudienceLabel,
  getHardwareConditionLabel,
  isSyntheticHardware,
  normalizeCinchoAudience,
  normalizeCinchoType,
  normalizeHardwareCondition,
  shouldShowInKioskPhysicalCount,
} from "utils/productCinchoHelper";
import {
  entrecuerosCartQuantities,
  entrecuerosPriceKind,
  entrecuerosVolumeKey,
  lineReceivesEntrecuerosCourtesy,
  listEntrecuerosPriceListTiers,
  resolveEntrecuerosListLineTotal,
  resolveEntrecuerosListUnitPrice,
  roundEntrecuerosMoney,
} from "utils/entrecuerosPriceLists";
import {
  PRODUCT_BRAND_OPTIONS,
  extractBrandFromText,
  entrecuerosCinchoBrandImage,
} from "utils/productBrandHelper";
import { getSaleYmdGuatemala, getTodayYmdGuatemala, shiftYmdGuatemala } from "utils/dateTimeHelper";

export const POS_CATALOG_VIEWS = [
  { value: "PRODUCTS", label: "Productos" },
  { value: "PACKAGING", label: "Empaques" },
];

export const POS_CARD_BRANDS = [
  { value: "VISA", label: "VISA" },
  { value: "MC", label: "Mastercard (MC)" },
  { value: "AMEX", label: "AMEX" },
];

export const DEFAULT_POS_CARD_BRAND = "VISA";

export const POS_CATEGORY_ORDER = [
  "Billeteras",
  "Bolsos dama",
  "Bolsos teen",
  "Accesorios",
  "Maletines",
  "Manos libres",
  "Mariconeras",
  "Monederos",
  "Pulseras",
  "Tarjeteros",
  "Artículos minimalistas",
];

export const POS_COLOR_ORDER = [
  "Azul",
  "Café",
  "Coñac",
  "Negro",
  "Negro acabado flores",
  "Rojo",
  "Rojo acabado flores",
  "Salmón acabado flores",
  "Tostado",
  "Whisky",
];

export const POS_COLOR_SWATCHES = {
  Azul: "#2563EB",
  Café: "#6B4423",
  Coñac: "#8B4513",
  Negro: "#1A1A1A",
  "Negro acabado flores": "#2D2D2D",
  Rojo: "#DC2626",
  "Rojo acabado flores": "#B91C1C",
  "Salmón acabado flores": "#F87171",
  Tostado: "#C4A882",
  Whisky: "#92400E",
};

export const formatCurrency = (value) => `Q ${Number(value || 0).toFixed(2)}`;

const toSortableDateTime = (value) => {
  if (!value) return "";
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text}T00:00:00`;
  return text.replace(" ", "T");
};

/** Ventas de un turno anterior no se anulan/editan desde la caja abierta de hoy. */
export const saleBelongsToOpenCashSession = (sale, cashSession) => {
  if (!sale || !cashSession) return false;
  if (sale.cashSessionId != null && Number(sale.cashSessionId) !== Number(cashSession.id)) {
    return false;
  }
  const soldAt = sale.soldAt || sale.saleDate;
  if (
    soldAt
    && cashSession.openedAt
    && toSortableDateTime(soldAt) < toSortableDateTime(cashSession.openedAt)
  ) {
    return false;
  }
  return true;
};

/** Aviso al capturar voucher distinto al monto de factura. */
export const formatVoucherDiffAlert = (diff, invoiceAmount) => {
  const d = Number(diff || 0);
  if (!Number.isFinite(d) || Math.abs(d) < 0.009) return null;
  const abs = Math.abs(d);
  const side = d > 0 ? "DE MÁS" : "DE MENOS";
  return `Hay una diferencia de ${formatCurrency(abs)} ${side} en el voucher. La factura queda en ${formatCurrency(invoiceAmount)} y NO se modifica.`;
};
export const parsePosQty = (value) => {
  const n = Math.round(Number(value || 0));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const formatQty = (value) => {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "0";
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return n.toFixed(2);
};

export const normalizePosHardwareCondition = (value) => {
  const hardware = normalizeHardwareCondition(value);
  if (hardware) return hardware;
  const dimension = String(value || "").trim().toUpperCase().replace(/\s+/g, " ");
  return dimension || "NUEVO";
};

export const lineKeyFor = (productId, colorId, size, hardwareCondition) => {
  const hw = normalizePosHardwareCondition(hardwareCondition);
  const base = `${productId}:${colorId ?? "none"}:${hw}`;
  const normalizedSize = String(size || "").trim();
  return normalizedSize ? `${base}:${normalizedSize}` : base;
};

export const variantLineKeyFor = (productId, colorId, hardwareCondition) =>
  lineKeyFor(productId, colorId, null, hardwareCondition);

/** @deprecated Use variantLineKeyFor — incluye herraje NUEVO/VIEJO. */
export const colorLineKeyFor = (productId, colorId, hardwareCondition) =>
  variantLineKeyFor(productId, colorId, hardwareCondition);

export const sortPosSizeKeys = (keys) =>
  [...(keys || [])].sort((a, b) => {
    const na = parseFloat(a);
    const nb = parseFloat(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return String(a).localeCompare(String(b), "es", { numeric: true });
  });

export const posVariantNeedsSizePick = (variant) => hasInventorySizeBreakdown(variant?.sizes);

export const posVariantSizeEntries = (variant) => {
  const sizes = variant?.sizes;
  if (!sizes || typeof sizes !== "object") return [];
  return sortPosSizeKeys(Object.keys(sizes))
    .map((size) => ({ size, quantity: Number(sizes[size] || 0) }))
    .filter((entry) => entry.quantity > 0);
};

export const posVariantStockQty = (variant) => {
  if (posVariantNeedsSizePick(variant)) {
    return posVariantSizeEntries(variant).reduce((sum, entry) => sum + entry.quantity, 0);
  }
  return Number(variant?.quantity || 0);
};

export const posVariantHasStock = (variant) => posVariantStockQty(variant) > 0;

/** Etiqueta del chip cuando hay más de un herraje/dimensión para el mismo color. */
export const posVariantChipLabel = (variant, variantsInProduct = [], { entreCueros } = {}) => {
  const colorName = String(variant?.colorName || "").trim() || "Sin color";
  if (isPackagingProductCode(variant?.productCode)) {
    return colorName;
  }
  const sameColor = (variantsInProduct || []).filter(
    (row) => (row?.colorId ?? null) === (variant?.colorId ?? null) && posVariantHasStock(row)
  );
  const hardwareValues = new Set(
    sameColor.map((row) => normalizePosHardwareCondition(row?.hardwareCondition))
  );
  const hw = normalizePosHardwareCondition(variant?.hardwareCondition);
  const extraLabel = getHardwareConditionLabel(hw);
  const brand = extractStockBrand(variant?.hardwareCondition);
  const audience = normalizeCinchoAudience(variant?.hardwareCondition);
  const isSplitDimension = hw !== "NUEVO" && hw !== "VIEJO";
  if (isSplitDimension && extraLabel && extraLabel !== "—" && !brand && !audience) {
    return `${colorName} · ${extraLabel}`;
  }
  if (hardwareValues.size <= 1 || entreCueros || brand || audience) {
    return colorName;
  }
  return `${colorName} · ${hw === "VIEJO" ? "Viejo" : "Nuevo"}`;
};

export const getColorSwatch = (colorName) => {
  const name = String(colorName || "").trim();
  if (POS_COLOR_SWATCHES[name]) return POS_COLOR_SWATCHES[name];
  const norm = normalizePosLabel(name);
  const matched = POS_COLOR_ORDER.find((c) => {
    const cNorm = normalizePosLabel(c);
    return cNorm === norm || norm.includes(cNorm) || cNorm.includes(norm);
  });
  return matched ? POS_COLOR_SWATCHES[matched] : "#9CA3AF";
};

/** Normaliza etiquetas para comparar categorías/colores sin depender de mayúsculas o tildes. */
export const normalizePosLabel = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export const itemMatchesCategory = (item, categoryFilter) => {
  if (!categoryFilter) return true;
  return String(item.categoryId) === String(categoryFilter);
};

export const ENTRECUEROS_CATALOG_GROUPS = [
  { value: "CASUAL", label: "Casual" },
  { value: "REVERSIBLE", label: "Reversible" },
  { value: "NINO", label: "Niño" },
  { value: "DAMA", label: "Dama" },
  { value: "BILLETERAS", label: "Billeteras" },
  { value: "SINTETICOS", label: "Sintéticos" },
];

/** Misma dimensión que las listas de precio: variante + tipo, no solo categoría. */
export const classifyEntrecuerosCatalogGroup = (item) => {
  const kind = entrecuerosPriceKind(item);
  if (kind === "NINO") return "NINO";
  if (kind === "DAMA") return "DAMA";
  if (kind === "REVERSIBLE") return "REVERSIBLE";
  if (kind === "CASUAL") return "CASUAL";
  if (kind === "WALLET_LEATHER") return "BILLETERAS";
  return "SINTETICOS";
};

export const itemMatchesEntrecuerosGroup = (item, catalogGroup) => {
  if (!catalogGroup) return true;
  return classifyEntrecuerosCatalogGroup(item) === catalogGroup;
};

export const resolveItemBrand = (item) =>
  extractStockBrand(item?.hardwareCondition)
  || extractBrandFromText(`${item?.productName || ""} ${item?.productCode || ""}`);

export const itemMatchesBrand = (item, brandFilter) => {
  if (!brandFilter) return true;
  const brand = resolveItemBrand(item);
  if (brandFilter === "NONE") return !brand;
  return brand === brandFilter;
};

export const buildBrandOptions = (inventory) => {
  const available = new Set();
  (inventory || []).forEach((item) => {
    if (!posVariantHasStock(item)) return;
    const brand = resolveItemBrand(item);
    if (brand) available.add(brand);
  });
  return PRODUCT_BRAND_OPTIONS.map((brand) => ({
    value: brand,
    label: brand,
    disabled: !available.has(brand),
  }));
};

export const itemMatchesColor = (item, colorFilter) => {
  if (!colorFilter) return true;
  const itemNorm = normalizePosLabel(item.colorName);
  const filterNorm = normalizePosLabel(colorFilter);
  if (!itemNorm || !filterNorm) return false;
  return itemNorm === filterNorm || itemNorm.includes(filterNorm) || filterNorm.includes(itemNorm);
};

export const buildCategoryOptions = (inventory) => {
  const inventoryCategories = new Map();
  (inventory || []).forEach((item) => {
    if (!posVariantHasStock(item)) return;
    if (item.categoryId == null || !item.categoryName) return;
    const norm = normalizePosLabel(item.categoryName);
    if (!inventoryCategories.has(norm)) {
      inventoryCategories.set(norm, {
        id: item.categoryId,
        name: String(item.categoryName).trim(),
      });
    }
  });

  const options = [];
  const usedNorms = new Set();

  POS_CATEGORY_ORDER.forEach((label) => {
    const norm = normalizePosLabel(label);
    const exact = inventoryCategories.get(norm);
    if (exact) {
      options.push({ id: exact.id, label, disabled: false });
      usedNorms.add(norm);
      return;
    }
    let matched = null;
    inventoryCategories.forEach((cat, invNorm) => {
      if (matched || usedNorms.has(invNorm)) return;
      if (invNorm.includes(norm) || norm.includes(invNorm)) {
        matched = cat;
        usedNorms.add(invNorm);
      }
    });
    if (matched) {
      options.push({ id: matched.id, label, disabled: false });
      return;
    }
    options.push({ id: null, label, disabled: true });
  });

  inventoryCategories.forEach((cat, norm) => {
    if (usedNorms.has(norm)) return;
    options.push({ id: cat.id, label: cat.name, disabled: false });
  });

  return options;
};

export const buildColorOptions = (inventory) => {
  const availableNorms = new Set();
  (inventory || []).forEach((item) => {
    if (!posVariantHasStock(item)) return;
    const name = String(item.colorName || "").trim();
    if (name) availableNorms.add(normalizePosLabel(name));
  });

  return POS_COLOR_ORDER.map((color) => {
    const norm = normalizePosLabel(color);
    const disabled = ![...availableNorms].some(
      (available) => available === norm || available.includes(norm) || norm.includes(available)
    );
    return { color, disabled };
  });
};

/** Palabras de la búsqueda, sin tildes ni mayúsculas: «café ana» y «ana cafe» encuentran lo mismo. */
export const posSearchTokens = (search) =>
  normalizePosLabel(search).split(/\s+/).filter(Boolean);

const posSearchTextCache = new WeakMap();
const posItemSearchText = (item) => {
  let text = posSearchTextCache.get(item);
  if (text == null) {
    text = normalizePosLabel(
      `${item.productCode || ""} ${item.productName || ""} ${item.colorName || ""} ${
        item.categoryName || ""
      } ${extractStockBrand(item.hardwareCondition) || ""} ${
        getCinchoAudienceLabel(item.hardwareCondition) || ""
      }`
    );
    posSearchTextCache.set(item, text);
  }
  return text;
};

export const filterPosInventory = (inventory, {
  search,
  categoryFilter,
  colorFilter,
  audienceFilter,
  catalogView,
  catalogGroup,
  brandFilter,
}) => {
  const tokens = posSearchTokens(search);
  const matchesAll = (text) => tokens.every((token) => text.includes(token));
  const filtered = (inventory || []).filter((item) => {
    if (!posVariantHasStock(item)) return false;
    const isPackaging = isPackagingProductCode(item.productCode);
    if (catalogView === "PACKAGING" && !isPackaging) return false;
    if (catalogView === "PRODUCTS" && isPackaging) return false;
    if (catalogView !== "PACKAGING" && !shouldShowInKioskPhysicalCount(item)) return false;
    if (catalogView === "PACKAGING") {
      if (!tokens.length) return true;
      return matchesAll(normalizePosLabel(`${item.productCode || ""} ${item.productName || ""}`));
    }
    if (catalogGroup) {
      if (!itemMatchesEntrecuerosGroup(item, catalogGroup)) return false;
    } else if (!itemMatchesCategory(item, categoryFilter)) {
      return false;
    }
    if (!productMatchesAudienceFilter(item, audienceFilter)) return false;
    if (!itemMatchesBrand(item, brandFilter)) return false;
    if (!itemMatchesColor(item, colorFilter)) return false;
    if (!tokens.length) return true;
    return matchesAll(posItemSearchText(item));
  });
  if (!tokens.length) return filtered;
  // Lo más parecido primero: código exacto, código que empieza igual, nombre que empieza igual.
  const full = tokens.join(" ");
  const rank = (item) => {
    const code = normalizePosLabel(item.productCode);
    if (code === full) return 0;
    if (code.startsWith(tokens[0])) return 1;
    const name = normalizePosLabel(item.productName);
    if (name.startsWith(tokens[0])) return 2;
    if (name.split(/\s+/).some((word) => word.startsWith(tokens[0]))) return 3;
    return 4;
  };
  return filtered
    .map((item, index) => ({ item, index, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.item);
};

export const sortPackagingInventory = (items) =>
  [...(items || [])]
    .filter((item) => posVariantHasStock(item))
    .sort((a, b) =>
      String(a.productCode || "").localeCompare(String(b.productCode || ""), "es", { numeric: true })
    );

export const sortVariantsByColor = (variants) => {
  const colorIndex = (name) => {
    const idx = POS_COLOR_ORDER.indexOf(String(name || "").trim());
    return idx >= 0 ? idx : POS_COLOR_ORDER.length;
  };
  return [...(variants || [])].sort((a, b) => {
    const byOrder = colorIndex(a.colorName) - colorIndex(b.colorName);
    if (byOrder !== 0) return byOrder;
    const byColor = String(a.colorName || "").localeCompare(String(b.colorName || ""), "es", {
      sensitivity: "base",
    });
    if (byColor !== 0) return byColor;
    const hwA = normalizePosHardwareCondition(a.hardwareCondition);
    const hwB = normalizePosHardwareCondition(b.hardwareCondition);
    return hwA.localeCompare(hwB);
  });
};

/** Una tarjeta por producto; en Entrecueros, una más por marca, sintético/cuero y PARA (Niño/Dama). */
export const posCatalogGroupKey = (item) => {
  const productId = item?.productId ?? "";
  const brand = extractStockBrand(item?.hardwareCondition);
  const audience = normalizeCinchoAudience(item?.hardwareCondition);
  const parts = [String(productId)];
  if (brand) {
    parts.push(isSyntheticHardware(item?.hardwareCondition) ? "SINTETICO" : "CUERO", brand);
  }
  if (audience) parts.push(audience);
  return parts.join("::");
};

const posCatalogProductName = (item) => {
  let name = appendWalletMaterialToProductName(item?.productName, item?.hardwareCondition);
  const audience = getCinchoAudienceLabel(item?.hardwareCondition);
  if (audience && !name.toUpperCase().includes(audience.toUpperCase())) {
    name = `${name} ${audience}`.trim();
  }
  return name;
};

export const groupInventoryByProduct = (items) => {
  const groups = new Map();
  (items || []).forEach((item) => {
    if (!posVariantHasStock(item)) return;
    const groupKey = posCatalogGroupKey(item);
    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        groupKey,
        productId: item.productId,
        productCode: item.productCode,
        productName: posCatalogProductName(item),
        productImageUrl: item.productImageUrl,
        suggestedUnitPrice: item.suggestedUnitPrice,
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        cinchoType: item.cinchoType,
        hardwareCondition: item.hardwareCondition,
        entrecuerosPriceUnit: item.entrecuerosPriceUnit,
        entrecuerosPriceQty3: item.entrecuerosPriceQty3,
        entrecuerosPriceQty6: item.entrecuerosPriceQty6,
        entrecuerosPriceQty12: item.entrecuerosPriceQty12,
        variants: [],
      });
    }
    groups.get(groupKey).variants.push(item);
  });
  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      variants: sortVariantsByColor(group.variants),
    }))
    .filter((group) => group.variants.length > 0);
};

export const resolveImageUrl = (rawValue) => {
  const value = String(rawValue || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value) || value.startsWith("data:")) {
    return value;
  }
  const apiBase = process.env.REACT_APP_API_URL || "http://localhost:8080/api";
  try {
    const origin = new URL(apiBase).origin;
    return `${origin}${value.startsWith("/") ? value : `/${value}`}`;
  } catch {
    return value;
  }
};

const isPosCinchoItem = (item) => {
  if (normalizeCinchoType(item?.cinchoType)) return true;
  const text = `${item?.productCode || ""} ${item?.productName || ""} ${item?.categoryName || ""}`.toUpperCase();
  return text.includes("CINCHO");
};

/** En POS Entrecueros, cinchos de marca usan foto fija (Nautica / Levi's / Tommy / Lacoste). */
export const resolvePosProductImageUrl = (item, { entreCueros = false } = {}) => {
  if (entreCueros && isPosCinchoItem(item)) {
    const brandImage = entrecuerosCinchoBrandImage(resolveItemBrand(item));
    if (brandImage) return brandImage;
  }
  return resolveImageUrl(item?.productImageUrl);
};

/** FEL: apellidos,,nombres o razón social con comas → texto legible para factura */
export const formatFelCustomerName = (raw) => {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const joinParts = (text) =>
    text
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .join(" ");
  if (trimmed.includes(",,")) {
    const [apellidosRaw = "", nombresRaw = ""] = trimmed.split(",,");
    const apellidos = joinParts(apellidosRaw);
    const nombres = joinParts(nombresRaw);
    if (nombres && apellidos) return `${nombres} ${apellidos}`;
    return nombres || apellidos;
  }
  return joinParts(trimmed);
};

export const normalizeNit = (value) =>
  String(value || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/-/g, "");

export const isValidGuatemalaNit = (rawNit) => {
  const nit = normalizeNit(rawNit);
  if (!nit || nit === "CF") return true;
  if (nit.length < 2) return false;
  const body = nit.slice(0, -1);
  const verifier = nit.slice(-1);
  if (!/^\d+$/.test(body) || !/^[0-9K]$/.test(verifier)) return false;
  let factor = body.length + 1;
  let total = 0;
  for (const char of body) {
    total += Number(char) * factor;
    factor -= 1;
  }
  const modulus = (11 - (total % 11)) % 11;
  const expected = modulus === 10 ? "K" : String(modulus);
  return verifier === expected;
};

export const QUICK_PERCENT_PROMOS = [
  { id: "__percent_10", name: "Descuento 10%", discountType: "PERCENT", discountValue: 10, isQuickPercent: true },
  { id: "__percent_15", name: "Descuento 15%", discountType: "PERCENT", discountValue: 15, isQuickPercent: true },
  { id: "__percent_20", name: "Descuento 20%", discountType: "PERCENT", discountValue: 20, isQuickPercent: true },
];

/** Empaque (SUM) nunca lleva descuento. */
const roundPosMoney = (value) => Math.round(Number(value || 0) * 100) / 100;

const lineSubtotal = (line) => Number(line.quantity || 0) * Number(line.unitPrice || 0);

const discountForPercent = (lineTotal, percent) =>
  roundPosMoney((Number(lineTotal || 0) * Number(percent || 0)) / 100);

/** Descuento TIERED por línea: solo líneas con match de tier. Devuelve también si hubo match. */
const calculateTieredPercentDiscount = (cartLines, tieredPromos, singlePromotion = null) => {
  const promos = singlePromotion ? [singlePromotion] : tieredPromos || [];
  let discount = 0;
  let anyTierMatch = false;
  filterDiscountEligibleCartLines(cartLines).forEach((line) => {
    const promoPct = singlePromotion
      ? (singlePromotion.tiers || [])
          .filter((tier) => lineMatchesPromotionTier(line, tier))
          .reduce((best, tier) => Math.max(best, Number(tier?.discountValue || 0)), 0)
      : resolveBestTierPercentForLine(line, promos);
    if (promoPct > 0) anyTierMatch = true;
    if (promoPct > 0) discount += discountForPercent(lineSubtotal(line), promoPct);
  });
  return { discount: roundPosMoney(discount), anyTierMatch };
};

export const mergePosPromotions = (promotions) => [
  ...QUICK_PERCENT_PROMOS,
  ...(promotions || []).filter(
    (p) => !QUICK_PERCENT_PROMOS.some((q) => String(q.name).toLowerCase() === String(p.name || "").toLowerCase())
  ),
];

export const resolveSelectedPromotion = (promotionId, promotions) => {
  const quick = QUICK_PERCENT_PROMOS.find((p) => String(p.id) === String(promotionId));
  if (quick) return quick;
  return (promotions || []).find((p) => String(p.id) === String(promotionId));
};

export const parseCheckoutPromotionPayload = (promotionId) => {
  if (String(promotionId) === "__percent_10") {
    return { promotionId: null, manualDiscountPercent: 10 };
  }
  if (String(promotionId) === "__percent_15") {
    return { promotionId: null, manualDiscountPercent: 15 };
  }
  if (String(promotionId) === "__percent_20") {
    return { promotionId: null, manualDiscountPercent: 20 };
  }
  return {
    promotionId: promotionId ? Number(promotionId) : null,
    manualDiscountPercent: null,
  };
};

/** Correo(s) FEL: varios separados por ';' sin espacios. */
export const normalizeFelReceptorEmail = (raw) =>
  String(raw || "")
    .split(/[;,]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join(";");

export const saleNeedsFelCertification = (sale) => {
  if (String(sale?.felStatus || "").toUpperCase() === "SKIPPED") return false;
  return !sale?.invoice?.felUuid && !sale?.felUuid;
};

export const getSaleKioskId = (sale) => sale?.kioskId ?? sale?.kioskLocationId ?? null;

/** SAT/INFILE: no certifica documentos con más de 5 días de antigüedad (FEL-GUI-12). */
export const FEL_MAX_BACKDATE_DAYS = 5;

export const isKioskExchangeDifferenceSale = (sale) => {
  const name = String(sale?.promotionName || "").trim().toLowerCase();
  return name.startsWith("boleta de cambio") || Number(sale?.exchangeCreditAmount) > 0;
};

export const saleIsWithinFelBackdateWindow = (sale) => {
  const saleYmd = getSaleYmdGuatemala(sale);
  if (!saleYmd) return false;
  return saleYmd >= shiftYmdGuatemala(getTodayYmdGuatemala(), -FEL_MAX_BACKDATE_DAYS);
};

export const isFelBackdateWindowError = (message) => {
  const text = String(message || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  return text.includes("FEL-GUI-12")
    || text.includes("CINCO DIAS")
    || text.includes("ANTIGUEDAD DEL DOCUMENTO");
};

const saleIsActiveOnKiosk = (sale, kioskLocationId) => {
  if (!sale || kioskLocationId == null || kioskLocationId === "") return false;
  const saleKioskId = getSaleKioskId(sale);
  if (saleKioskId == null || String(saleKioskId) !== String(kioskLocationId)) return false;
  const status = String(sale.status || "").toUpperCase();
  return status !== "VOID" && status !== "ANULADA";
};

/** Recordatorio en POS: venta normal del kiosco, sin FEL, aún certificable. */
export const isKioskSalePendingFel = (sale, kioskLocationId) =>
  saleIsActiveOnKiosk(sale, kioskLocationId)
  && !isKioskExchangeDifferenceSale(sale)
  && saleIsWithinFelBackdateWindow(sale)
  && saleNeedsFelCertification(sale);

/** Botón certificar (incluye cambio con diferencia si sigue en plazo FEL). */
export const canCertifyKioskSaleFel = (sale, kioskLocationId) =>
  saleIsActiveOnKiosk(sale, kioskLocationId)
  && saleIsWithinFelBackdateWindow(sale)
  && saleNeedsFelCertification(sale);

/** Anular venta POS: caja abierta del kiosko, aunque la venta sea de un turno anterior. */
export const canVoidKioskSale = (sale, cashSession) => {
  if (!cashSession || String(cashSession.status || "").toUpperCase() !== "OPEN" || !sale) return false;
  return String(sale.status || "").toUpperCase() === "COMPLETED";
};

export const getSaleInternalNumber = (sale) =>
  sale?.internalNumber || sale?.invoice?.internalNumber || "";

export const isDiscountEligibleCartLine = (line) =>
  !line?.isPackaging
  && !isPackagingProductCode(line?.productCode)
  && !posLineChargesFinalPrice(line);

export const filterDiscountEligibleCartLines = (cartLines) =>
  (cartLines || []).filter(isDiscountEligibleCartLine);

export const estimateAutoPromotionDiscount = (cartLines, activePromotions, subtotal = 0) => {
  const promos = activePromotions || [];
  const cartSubtotal =
    subtotal > 0
      ? subtotal
      : (cartLines || []).reduce((sum, line) => sum + lineSubtotal(line), 0);

  if (!promos.length) {
    return { discount: 0, autoApplied: false, promotionName: null, promotionId: null };
  }

  let bestDiscount = 0;
  let promotionName = null;
  let promotionId = null;

  const tieredPromos = promos.filter((promo) =>
    String(promo?.discountType || "").toUpperCase().includes("TIERED")
  );
  const { discount: tieredDiscount, anyTierMatch } = calculateTieredPercentDiscount(
    cartLines,
    tieredPromos
  );

  if (anyTierMatch && tieredDiscount > bestDiscount) {
    bestDiscount = tieredDiscount;
    promotionName = "Promoción automática";
    promotionId = null;
  }

  promos
    .filter((promo) => !String(promo?.discountType || "").toUpperCase().includes("TIERED"))
    .forEach((promo) => {
      const discount = estimatePromotionDiscount(cartSubtotal, promo, cartLines);
      if (discount > bestDiscount) {
        bestDiscount = discount;
        promotionName = promo.name || "Promoción automática";
        promotionId = promo.id ?? null;
      }
    });

  return {
    discount: Math.min(cartSubtotal, bestDiscount),
    autoApplied: bestDiscount > 0,
    promotionName,
    promotionId,
  };
};

export const estimatePromotionDiscount = (subtotal, promotion, cartLines) => {
  if (!promotion || subtotal <= 0) return 0;
  const type = String(promotion.discountType || "").toUpperCase();
  if (type.includes("TIERED")) {
    const { discount } = calculateTieredPercentDiscount(cartLines, null, promotion);
    return Math.min(subtotal, discount);
  }
  const allEligible = filterDiscountEligibleCartLines(cartLines);
  const promoEligibleLines = promotion.isQuickPercent
    ? allEligible
    : filterDiscountEligibleCartLines(filterCartLinesForPromotion(cartLines, promotion.audienceCategory));
  const value = Number(promotion.discountValue || 0);
  if (type.includes("COMBO")) {
    if (promoEligibleLines.length <= 0) return 0;
    const buy = Number(promotion.comboBuyQty || 0);
    const pay = Number(promotion.comboPayQty || 0);
    if (buy <= 0 || pay <= 0 || pay >= buy) return 0;
    const freePerGroup = buy - pay;
    const units = [];
    promoEligibleLines.forEach((line) => {
      const qty = Math.floor(Number(line.quantity || 0));
      const price = Number(line.unitPrice || 0);
      for (let i = 0; i < qty; i++) units.push(price);
    });
    units.sort((a, b) => a - b);
    const freeUnits = Math.floor(units.length / buy) * freePerGroup;
    return units.slice(0, freeUnits).reduce((sum, p) => sum + p, 0);
  }
  if (type.includes("PERCENT")) {
    if (promotion.isQuickPercent) {
      const eligibleSubtotal = allEligible.reduce((sum, line) => sum + lineSubtotal(line), 0);
      if (eligibleSubtotal <= 0) return 0;
      return Math.min(subtotal, roundPosMoney((eligibleSubtotal * value) / 100));
    }
    // Por audiencia: solo las líneas que cumplen llevan el % de la promo.
    const discount = allEligible.reduce((sum, line) => {
      if (!lineMatchesPromotionAudience(line, promotion.audienceCategory)) return sum;
      return sum + discountForPercent(lineSubtotal(line), value);
    }, 0);
    return Math.min(subtotal, roundPosMoney(discount));
  }
  const eligibleSubtotal = promoEligibleLines.reduce((sum, line) => sum + lineSubtotal(line), 0);
  if (eligibleSubtotal <= 0) return 0;
  return Math.min(subtotal, value);
};

/** Descuento efectivo del carrito: promo seleccionada o promoción automática vigente. */
export const resolveCartDiscount = (cartLines, { selectedPromotion, promotions, subtotal, chargeWithoutDiscount } = {}) => {
  if (chargeWithoutDiscount) {
    return {
      discount: 0,
      autoApplied: false,
      promotionName: null,
      promotionId: null,
    };
  }
  const cartSubtotal =
    subtotal ??
    (cartLines || []).reduce(
      (sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0),
      0
    );

  if (selectedPromotion) {
    return {
      discount: estimatePromotionDiscount(cartSubtotal, selectedPromotion, cartLines),
      autoApplied: false,
      promotionName: selectedPromotion.name || null,
      promotionId: selectedPromotion.id ?? null,
    };
  }

  return estimateAutoPromotionDiscount(cartLines, promotions, cartSubtotal);
};

export const normalizeSalePaymentMethod = (value) => {
  const normalized = String(value || "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!normalized || normalized.includes("EFECTIVO") || normalized === "CASH") {
    return "EFECTIVO";
  }
  if (normalized.includes("TARJETA") || normalized.includes("CARD")) {
    return "TARJETA";
  }
  if (normalized.includes("TRANSFER")) {
    return "TRANSFERENCIA";
  }
  if (normalized.includes("MIXTO") || normalized.includes("MIXED")) {
    return "MIXTO";
  }
  return normalized;
};

export const getSaleCashAmount = (sale) => {
  if (!sale) return 0;
  const method = normalizeSalePaymentMethod(sale.paymentMethod);
  if (method === "EFECTIVO") {
    const cash = Number(sale.cashAmount ?? sale.amountReceived ?? sale.totalAmount ?? 0);
    return Number.isFinite(cash) ? cash : 0;
  }
  if (method === "MIXTO") {
    const cash = Number(sale.cashAmount ?? 0);
    if (cash > 0) return cash;
    const total = Number(sale.totalAmount ?? 0);
    const card = Number(sale.cardAmount ?? 0);
    return Math.max(total - card, 0);
  }
  return 0;
};

export const getSaleCardAmount = (sale) => {
  if (!sale) return 0;
  const method = normalizeSalePaymentMethod(sale.paymentMethod);
  const total = Number(sale.totalAmount ?? 0);
  if (method === "TARJETA" || method === "TRANSFERENCIA") {
    const card2 = Number(sale.card2Amount ?? 0);
    const card = Number(sale.cardAmount ?? 0);
    if (card2 > 0) {
      return Math.min(card + card2, total);
    }
    return card > 0 ? Math.min(card, total) : total;
  }
  if (method === "MIXTO") {
    const cash = Number(sale.cashAmount ?? 0);
    const card = Number(sale.cardAmount ?? 0);
    if (card > 0) {
      return Math.min(card, Math.max(total - cash, 0));
    }
    if (cash > 0) {
      return Math.max(total - cash, 0);
    }
  }
  return 0;
};

export const isDepositApplicable = (sale) => {
  if (!sale) return false;
  if (String(sale.status || "").toUpperCase() === "VOID") return false;
  const status = String(sale.status || "COMPLETED").toUpperCase();
  if (status !== "COMPLETED") return false;
  return getSaleCashAmount(sale) > 0;
};

export const isSalePendingDeposit = (sale) => {
  if (!sale || sale.depositSlipNumber) return false;
  if (!isDepositApplicable(sale)) return false;
  return getSaleNetDepositAmount(sale) > 0;
};

/** Efectivo bruto sujeto a depósito (API o cálculo local). */
export const getSaleGrossDepositAmount = (sale) => {
  if (sale?.cashAmountForDeposit != null) {
    return Number(sale.cashAmountForDeposit) || 0;
  }
  return getSaleCashAmount(sale);
};

/** Monto neto a depositar después de desembolsos ligados a la venta. */
export const getSaleNetDepositAmount = (sale) => {
  if (sale?.netDepositAmount != null) {
    return Math.max(Number(sale.netDepositAmount) || 0, 0);
  }
  const gross = getSaleGrossDepositAmount(sale);
  const disbursements = Number(sale?.disbursementsTotal ?? 0);
  return Math.max(gross - disbursements, 0);
};

export const formatSaleDepositReference = (sale) => {
  const internal = getSaleInternalNumber(sale);
  if (internal) return internal;
  if (sale?.saleNumber) return sale.saleNumber;
  if (sale?.id) return `#${sale.id}`;
  return "—";
};

export const hasSplitCardPayment = (sale) => Number(sale?.card2Amount ?? 0) > 0;

// Pago MIXTO: hasta 4 tarjetas distintas (la 1 más tres adicionales).
export const MAX_MIXED_CARDS = 4;

// Tarjetas 2 a 4 en el formato del back (card2..., card3..., card4...).
export const extraCardsPayload = (cards) => {
  const payload = {};
  [2, 3, 4].forEach((slot) => {
    const card = cards[slot - 2];
    payload[`card${slot}Amount`] = card ? Number(card.amount) : null;
    payload[`card${slot}AuthNumber`] = card ? card.authNumber.trim() : null;
    payload[`card${slot}Last4`] = card ? card.last4.trim() : null;
    payload[`card${slot}Brand`] = card ? card.brand.trim() : null;
    payload[`card${slot}VoucherAmount`] = card ? Number(card.voucherAmount) : null;
  });
  return payload;
};

// Tarjetas 2 a 4 con monto (pago TARJETA dividido o MIXTO con varias tarjetas).
export const getSaleExtraCards = (sale) =>
  [2, 3, 4]
    .map((slot) => ({
      slot,
      amount: sale?.[`card${slot}Amount`],
      authNumber: sale?.[`card${slot}AuthNumber`],
      last4: sale?.[`card${slot}Last4`],
      brand: sale?.[`card${slot}Brand`],
      voucherAmount: sale?.[`card${slot}VoucherAmount`],
      voucherDifference: sale?.[`card${slot}VoucherDifference`],
    }))
    .filter((card) => Number(card.amount ?? 0) > 0);

// Monto de la tarjeta 1: en MIXTO cardAmount es el total de tarjeta, así que se le restan las demás.
export const getSaleFirstCardAmount = (sale) => {
  const card = Number(sale?.cardAmount ?? 0);
  if (normalizeSalePaymentMethod(sale?.paymentMethod) !== "MIXTO") return card;
  const extras = getSaleExtraCards(sale).reduce((sum, extra) => sum + Number(extra.amount || 0), 0);
  return Math.max(0, card - extras);
};

const formatSingleCardDetail = (brand, authNumber, last4, amount) => {
  const parts = [];
  if (brand) parts.push(String(brand));
  if (authNumber) parts.push(`Aut. ${authNumber}`);
  if (last4) parts.push(`**** ${last4}`);
  if (amount != null && Number(amount) > 0) {
    parts.push(formatCurrency(amount));
  }
  return parts.join(" · ");
};

export const formatSaleCardPaymentDetail = (sale) => {
  if (!sale) return "";
  const fmtVoucher = (voucherAmt, expectedAmt, diff) => {
    if (voucherAmt == null || voucherAmt === "") return "";
    const v = Number(voucherAmt);
    if (!Number.isFinite(v)) return "";
    const d = diff != null ? Number(diff) : v - Number(expectedAmt || 0);
    if (Number.isFinite(d) && Math.abs(d) > 0.009) {
      return `Voucher ${formatCurrency(v)} (dif. ${d > 0 ? "+" : ""}${formatCurrency(d)})`;
    }
    return `Voucher ${formatCurrency(v)}`;
  };
  const extraCards = getSaleExtraCards(sale);
  const firstCardAmount = getSaleFirstCardAmount(sale);
  const card1Parts = [
    formatSingleCardDetail(
      sale.cardBrand,
      sale.cardAuthNumber,
      sale.cardLast4,
      extraCards.length > 0 ? firstCardAmount : null
    ),
    fmtVoucher(
      sale.cardVoucherAmount,
      firstCardAmount,
      sale.cardVoucherDifference
    ),
  ].filter(Boolean);
  const card1 = card1Parts.join(" · ");
  if (extraCards.length === 0) {
    return card1;
  }
  const lines = [];
  if (card1) lines.push(`Tarjeta 1: ${card1}`);
  extraCards.forEach((extra) => {
    const detail = [
      formatSingleCardDetail(extra.brand, extra.authNumber, extra.last4, extra.amount),
      fmtVoucher(extra.voucherAmount, extra.amount, extra.voucherDifference),
    ].filter(Boolean).join(" · ");
    if (detail) lines.push(`Tarjeta ${extra.slot}: ${detail}`);
  });
  return lines.join(" | ");
};

export const POS_MODE_ENTRECUEROS = "ENTRECUEROS";

export const isEntrecuerosPosMode = (source) =>
  String(source?.posMode || "").toUpperCase() === POS_MODE_ENTRECUEROS;

export const listEntrecuerosPriceTiers = (source) => listEntrecuerosPriceListTiers(source);

export const resolveEntrecuerosUnitPrice = (source, qty, courtesy = false) =>
  resolveEntrecuerosListUnitPrice(source, qty, courtesy);

export const describeEntrecuerosPriceState = (source, qty, courtesy = false) => {
  const n = Number(qty || 0);
  const tiers = listEntrecuerosPriceTiers(source);
  const receivesCourtesy = Boolean(courtesy);
  let active = tiers[0] || { minQty: 1, label: "1", unitPrice: 0 };
  if (receivesCourtesy && tiers.length > 0) {
    active = tiers.reduce((best, tier) => (tier.minQty >= best.minQty ? tier : best), tiers[0]);
  } else {
    tiers.forEach((tier) => {
      if (n >= tier.minQty) active = tier;
    });
  }
  const next = receivesCourtesy ? null : (tiers.find((tier) => tier.minQty > n) || null);
  const missing = next ? Math.max(next.minQty - n, 0) : 0;
  const unitPrice = resolveEntrecuerosListUnitPrice(source, n, receivesCourtesy);
  return {
    qty: n,
    active: { ...active, unitPrice },
    next,
    missing,
    tiers,
    courtesy: receivesCourtesy,
    wholesaleUnlocked: receivesCourtesy,
  };
};

const preservedCatalogUnitPrice = (line, unitPrice) => {
  if (line?.catalogUnitPrice != null && line.catalogUnitPrice !== "") return line.catalogUnitPrice;
  if (line?.catalogPrice != null && line.catalogPrice !== "") return line.catalogPrice;
  if (line?.suggestedUnitPrice != null && line.suggestedUnitPrice !== "") return line.suggestedUnitPrice;
  return unitPrice;
};

export const applyEntrecuerosCartPrices = (cart) => {
  // Líneas con precio editado no suman al volumen ni cambian el tramo del resto.
  const { qtyByKey, courtesyActive } = entrecuerosCartQuantities(cartLinesForEntrecuerosVolume(cart));
  return (cart || []).map((line) => {
    if (isUnitPriceEdited(line)) {
      const unitPrice = Number(line.unitPrice);
      const safeUnit = Number.isFinite(unitPrice) ? unitPrice : 0;
      const quantity = Number(line.quantity || 0);
      return {
        ...line,
        unitPrice: safeUnit,
        lineTotal: roundEntrecuerosMoney(safeUnit * (Number.isFinite(quantity) ? quantity : 0)),
        catalogUnitPrice: preservedCatalogUnitPrice(line, safeUnit),
      };
    }
    const key = entrecuerosVolumeKey(line);
    const inGroup = Object.prototype.hasOwnProperty.call(qtyByKey, key);
    const groupQty = inGroup ? qtyByKey[key] : Number(line.quantity || 0);
    const courtesy = lineReceivesEntrecuerosCourtesy(line, inGroup ? groupQty : 0, courtesyActive);
    const unitPrice = resolveEntrecuerosUnitPrice(line, groupQty, courtesy);
    return {
      ...line,
      unitPrice,
      lineTotal: resolveEntrecuerosListLineTotal(line, groupQty, courtesy),
      catalogUnitPrice: preservedCatalogUnitPrice(line, unitPrice),
    };
  });
};

export const saleHasFelInvoice = (sale) =>
  Boolean(sale?.felUuid || sale?.invoice?.felUuid);

export const saleIsTransferPayment = (sale) => {
  const method = normalizeSalePaymentMethod(sale?.paymentMethod);
  if (method === "TRANSFERENCIA") return true;
  if (method === "MIXTO") return getSaleCardAmount(sale) > 0;
  return false;
};

export const saleIsCashPayment = (sale) => {
  const method = normalizeSalePaymentMethod(sale?.paymentMethod);
  if (method === "EFECTIVO") return true;
  if (method === "MIXTO") return getSaleCashAmount(sale) > 0;
  return false;
};

