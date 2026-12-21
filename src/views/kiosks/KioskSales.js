import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Col,
  Input,
  Label,
  Nav,
  NavItem,
  NavLink,
  Row,
  Spinner,
  Table,
} from "reactstrap";
import {
  createKioskPosSale,
  approveKioskPromotion,
  createKioskPromotion,
  deleteKioskPromotion,
  estimateKioskPromotionDiscount,
  returnKioskPromotionToDraft,
  updateKioskPromotion,
  getCurrentCashSession,
  getKioskPosContext,
  getKioskPromotions,
  getPastKioskPromotions,
  getKioskProductAvailability,
  getKioskSaleById,
  getMyKioskSales,
  getOldestPendingFelSale,
  getPendingDepositSummary,
  updateKioskSaleInvoiceContact,
  getCustomerCodeRules,
} from "services/kioskPosService";
import {
  cancelExtraRequest,
  createExtraRequest,
  discardHeldCart,
  holdKioskCart,
  listExtraRequests,
  listHeldCarts,
  resumeHeldCart,
} from "services/kioskPosExtraService";
import { issueTaxInvoiceFromKioskSale } from "services/taxInvoiceService";
import { countShipmentsInTransit } from "services/productDistributionService";
import { getTodayYmdGuatemala } from "utils/dateTimeHelper";
import {
  entrecuerosPosCanAddItem,
  isPackagingProductCode,
  isPosPackagingItem,
} from "utils/kioskPackagingHelper";
import { filterVisibleKioskStockRows, resolveCinchoUnitPriceWithSize } from "utils/productCinchoHelper";
import { showError, showSuccess } from "utils/notificationHelper";
import PosAdminKioskPicker from "./pos/PosAdminKioskPicker";
import PosCatalogPanel from "./pos/PosCatalogPanel";
import PosCinchoPickModal from "./pos/PosCinchoPickModal";
import PosCartPanel from "./pos/PosCartPanel";
import CustomerCodeLookup from "./pos/CustomerCodeLookup";
import PosCheckoutModal from "./pos/PosCheckoutModal";
import PosExtraRequestModal from "./pos/PosExtraRequestModal";
import PosHeldCartsModal, { PosHoldCartModal } from "./pos/PosHeldCartsModal";
import {
  applyExtraStatuses,
  cartHasExtra,
  extraCheckoutBlockReason,
  lineBaseKey,
  lineExtraUnit,
  mergeExtraBack,
  parseHeldCart,
  refreshAvailability,
  serializeHeldCart,
  siblingQty,
  splitLineForExtra,
} from "./pos/posExtraUtils";
import PosInvoiceEmailModal from "./pos/PosInvoiceEmailModal";
import PosSuccessScreen from "./pos/PosSuccessScreen";
import PosReportsTab from "./pos/PosReportsTab";
import PosPromotionsTab from "./pos/PosPromotionsTab";
import {
  EMPTY_PROMO_FORM,
  buildPromotionPayload,
  isRulesPromotion,
  promotionToForm,
} from "./pos/promotionRules";
import PosReceiptTab from "./pos/PosReceiptTab";
import PosCashTab from "./pos/PosCashTab";
import PosCashClosuresTab from "./pos/PosCashClosuresTab";
import PosManagerDashboard from "./pos/PosManagerDashboard";
import SupervisorAggregateDashboard from "./pos/SupervisorAggregateDashboard";
import PosInventoryTab from "./pos/PosInventoryTab";
import { useAuth } from "contexts/AuthContext";
import FilterableSelect from "components/distribution/FilterableSelect";
import {
  variantLineKeyFor,
  resolveCartDiscount,
  formatCurrency,
  formatQty,
  lineKeyFor,
  normalizePosHardwareCondition,
  posVariantNeedsSizePick,
  posVariantSizeEntries,
  mergePosPromotions,
  parseCheckoutPromotionPayload,
  resolveSelectedPromotion,
  saleNeedsFelCertification,
  isKioskSalePendingFel,
  isFelBackdateWindowError,
  getSaleInternalNumber,
  normalizeFelReceptorEmail,
  isEntrecuerosPosMode,
  applyEntrecuerosCartPrices,
  parsePosQty,
} from "./pos/posUtils";
import { buildPosSaleItem, canEditPosPrices as userCanEditPosPrices } from "./pos/posPriceOverride";
import { getHardwareConditionLabel } from "utils/productCinchoHelper";
import "./KioskSales.css";

function KioskSales() {
  const { hasPermission, hasRole } = useAuth();
  const canConfirmReceipt = hasPermission("DISTRIBUCION.CONFIRMACION_RECEPCION.CREAR");
  const isSupervisoraKiosko = hasRole("SUPERVISORA_KIOSKO");
  const [activeTab, setActiveTab] = useState("POS");
  const [context, setContext] = useState(null);
  const [selectedKioskId, setSelectedKioskId] = useState("");
  const selectedKioskPosMode = useMemo(() => {
    if (context?.admin && Array.isArray(context.kiosks)) {
      const match = context.kiosks.find((k) => String(k.kioskId) === String(selectedKioskId || context.kioskId));
      if (match?.posMode) return match.posMode;
    }
    return context?.posMode;
  }, [context, selectedKioskId]);
  const isEntrecuerosPos = isEntrecuerosPosMode({ posMode: selectedKioskPosMode });
  const [cart, setCart] = useState([]);
  const [cinchoPickVariant, setCinchoPickVariant] = useState(null);
  const [sales, setSales] = useState([]);
  const [promotions, setPromotions] = useState([]);
  const [adminPromotions, setAdminPromotions] = useState([]);
  // Promociones que ya terminaron: solo administración las puede cobrar.
  const [pastPromotions, setPastPromotions] = useState([]);
  const [selectedPromotionId, setSelectedPromotionId] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [catalogView, setCatalogView] = useState("PRODUCTS");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [audienceFilter, setAudienceFilter] = useState("");
  const [colorFilter, setColorFilter] = useState("");
  const [startDate, setStartDate] = useState(() => getTodayYmdGuatemala());
  const [endDate, setEndDate] = useState(() => getTodayYmdGuatemala());
  const [notes, setNotes] = useState("");
  const [comments, setComments] = useState("");
  const [availabilityKey, setAvailabilityKey] = useState("");
  const [availabilityRows, setAvailabilityRows] = useState([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [lastSale, setLastSale] = useState(null);
  const [pendingFelSale, setPendingFelSale] = useState(null);
  const [felCertModalOpen, setFelCertModalOpen] = useState(false);
  const [promoForm, setPromoForm] = useState(() => EMPTY_PROMO_FORM());
  const [editingPromotionId, setEditingPromotionId] = useState(null);
  const [promoSaving, setPromoSaving] = useState(false);
  const [promoStatusBusyId, setPromoStatusBusyId] = useState(null);
  // Estimado del back para promociones dinámicas (RULES): el cálculo vive en el servidor.
  const [serverPromoEstimate, setServerPromoEstimate] = useState(null);
  // Código de cliente (el de su garantía): descuento solo con el mismo celular. Lo calcula el back.
  const [customerCode, setCustomerCode] = useState("");
  const [waPos, setWaPos] = useState(null);
  // Por kiosco: fuera de los kioscos habilitados el cobro no muestra nada de WhatsApp.
  const waKioskId = selectedKioskId || context?.kioskId || "";
  useEffect(() => {
    getCustomerCodeRules(waKioskId).then(setWaPos).catch(() => setWaPos(null));
  }, [waKioskId]);
  const [checkoutPhone, setCheckoutPhone] = useState("");
  const codeActive = Boolean(String(customerCode || "").trim()) && String(checkoutPhone || "").replace(/\D/g, "").length >= 8;
  useEffect(() => {
    if (!cart.length) setCustomerCode("");
  }, [cart.length]);
  const [checkoutPaymentMethod, setCheckoutPaymentMethod] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [cashSession, setCashSession] = useState(null);
  const [cashSessionLoading, setCashSessionLoading] = useState(false);
  const [pendingDepositSummary, setPendingDepositSummary] = useState(null);
  const [pendingReceiptCount, setPendingReceiptCount] = useState(0);
  const [deletingPromotionId, setDeletingPromotionId] = useState(null);
  // Complemento extra y ventas en espera
  const [heldCarts, setHeldCarts] = useState([]);
  const [extraRequestsById, setExtraRequestsById] = useState({});
  const [extraModalLine, setExtraModalLine] = useState(null);
  const [extraSubmitting, setExtraSubmitting] = useState(false);
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [holdSaving, setHoldSaving] = useState(false);
  const [heldModalOpen, setHeldModalOpen] = useState(false);
  const [heldBusyId, setHeldBusyId] = useState(null);

  const today = useMemo(() => getTodayYmdGuatemala(), []);

  const loadHeldCarts = async (kioskLocationId) => {
    const locationId = kioskLocationId || selectedKioskId || undefined;
    if (!locationId) {
      setHeldCarts([]);
      return;
    }
    try {
      const rows = await listHeldCarts(locationId);
      setHeldCarts(Array.isArray(rows) ? rows : []);
    } catch {
      // Silencioso: se reintenta en el siguiente ciclo del POS.
    }
  };

  const loadExtraRequests = async (kioskLocationId) => {
    const locationId = kioskLocationId || selectedKioskId || undefined;
    if (!locationId) {
      setExtraRequestsById({});
      return;
    }
    try {
      const rows = await listExtraRequests(locationId);
      const map = {};
      (Array.isArray(rows) ? rows : []).forEach((row) => {
        map[row.id] = row;
      });
      setExtraRequestsById(map);
    } catch {
      // Silencioso: se reintenta en el siguiente ciclo del POS.
    }
  };

  const loadPendingReceiptCount = async (kioskLocationId) => {
    if (!canConfirmReceipt) {
      setPendingReceiptCount(0);
      return;
    }
    const locationId = kioskLocationId || selectedKioskId || undefined;
    if (!locationId) {
      setPendingReceiptCount(0);
      return;
    }
    try {
      const count = await countShipmentsInTransit(locationId);
      setPendingReceiptCount(Number(count) || 0);
    } catch {
      setPendingReceiptCount(0);
    }
  };

  const loadPendingFelSale = async (kioskLocationId) => {
    const locationId = kioskLocationId || selectedKioskId || undefined;
    if (!locationId) {
      setPendingFelSale(null);
      return null;
    }
    try {
      const pending = await getOldestPendingFelSale(locationId);
      if (pending && isKioskSalePendingFel(pending, locationId)) {
        setPendingFelSale(pending);
        return pending;
      }
      setPendingFelSale(null);
      return null;
    } catch {
      return null;
    }
  };

  const loadPendingDepositSummary = async (kioskLocationId) => {
    const locationId = kioskLocationId || selectedKioskId || undefined;
    if (!locationId) {
      setPendingDepositSummary(null);
      return null;
    }
    try {
      const summary = await getPendingDepositSummary(locationId);
      setPendingDepositSummary(summary || null);
      return summary || null;
    } catch (err) {
      setPendingDepositSummary(null);
      return null;
    }
  };

  const loadCashSession = async (kioskLocationId) => {
    const locationId = kioskLocationId || selectedKioskId || undefined;
    if (!locationId) {
      setCashSession(null);
      return null;
    }
    try {
      setCashSessionLoading(true);
      const session = await getCurrentCashSession(locationId);
      setCashSession(session || null);
      return session || null;
    } catch (err) {
      setCashSession(null);
      return null;
    } finally {
      setCashSessionLoading(false);
    }
  };

  const cashSessionOpen =
    cashSession && String(cashSession.status || "").toUpperCase() === "OPEN";

  const loadReportData = async (kioskLocationId, fromDate, toDate) => {
    const from = fromDate || getTodayYmdGuatemala();
    const to = toDate || from;
    const kioskSales = await getMyKioskSales(from, to, kioskLocationId);
    setSales(Array.isArray(kioskSales) ? kioskSales : []);
    return { from, to };
  };

  const loadInitial = async (kioskIdOverride) => {
    try {
      setLoading(true);
      const kioskLocationId = kioskIdOverride || selectedKioskId || undefined;
      const today = getTodayYmdGuatemala();
      const ctx = await getKioskPosContext(kioskLocationId, {});
      await loadReportData(kioskLocationId, startDate || today, endDate || today);
      const promoRows = await getKioskPromotions(true, kioskLocationId || ctx?.kioskId);
      setContext(ctx ? { ...ctx, inventory: filterVisibleKioskStockRows(ctx.inventory) } : null);
      if (ctx?.kioskId) setSelectedKioskId(String(ctx.kioskId));
      setPromotions(Array.isArray(promoRows) ? promoRows : []);
      await Promise.all([
        loadPastPromotions(ctx, kioskLocationId || ctx?.kioskId),
        loadCashSession(kioskLocationId || ctx?.kioskId),
        loadPendingDepositSummary(kioskLocationId || ctx?.kioskId),
        loadPendingReceiptCount(kioskLocationId || ctx?.kioskId),
        loadPendingFelSale(kioskLocationId || ctx?.kioskId),
        loadHeldCarts(kioskLocationId || ctx?.kioskId),
        loadExtraRequests(kioskLocationId || ctx?.kioskId),
      ]);
    } catch (err) {
      showError(err.message || "No se pudo cargar la pantalla POS.");
    } finally {
      setLoading(false);
    }
  };

  const loadPastPromotions = async (ctx, kioskLocationId) => {
    if (!ctx?.canUsePastPromotions) {
      setPastPromotions([]);
      return;
    }
    try {
      const rows = await getPastKioskPromotions(kioskLocationId);
      setPastPromotions(Array.isArray(rows) ? rows : []);
    } catch {
      setPastPromotions([]);
    }
  };

  const loadAdminPromotions = async () => {
    try {
      const promoRows = await getKioskPromotions(false);
      setAdminPromotions(Array.isArray(promoRows) ? promoRows : []);
    } catch {
      setAdminPromotions([]);
    }
  };

  useEffect(() => {
    loadInitial();
  }, []);

  useEffect(() => {
    if (activeTab === "PROMOS" && context?.admin) {
      loadAdminPromotions();
    }
  }, [activeTab, context?.admin]);

  useEffect(() => {
    if (!selectedKioskId || activeTab !== "POS") return;
    const timer = setTimeout(async () => {
      try {
        // La búsqueda se filtra en pantalla (al instante); aquí solo se trae el catálogo completo.
        const ctx = await getKioskPosContext(selectedKioskId);
        setContext((prev) =>
          prev ? { ...prev, inventory: filterVisibleKioskStockRows(ctx?.inventory) } : ctx
        );
      } catch (err) {
        showError(err.message || "No se pudo actualizar el catálogo.");
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [selectedKioskId, activeTab]);

  // El estado de cada complemento (pendiente/aprobado/rechazado) llega por consulta periódica.
  const hasLiveExtras = cartHasExtra(cart) || heldCarts.length > 0;
  useEffect(() => {
    if (!hasLiveExtras || !selectedKioskId || activeTab !== "POS") return undefined;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadExtraRequests(selectedKioskId);
      void loadHeldCarts(selectedKioskId);
    }, 12000);
    return () => clearInterval(timer);
  }, [hasLiveExtras, selectedKioskId, activeTab]);

  useEffect(() => {
    setCart((prev) => applyExtraStatuses(prev, extraRequestsById));
  }, [extraRequestsById]);

  const cancelExtraRequestsOfLines = (lines) => {
    (lines || [])
      .filter((line) => line.extraRequest && line.extraRequest.status !== "USED")
      .forEach((line) => {
        cancelExtraRequest(line.extraRequest.id).catch(() => {});
      });
  };

  const handleKioskChange = async (nextKioskId) => {
    setSelectedKioskId(nextKioskId);
    cancelExtraRequestsOfLines(cart);
    setCart([]);
    setAvailabilityKey("");
    setAvailabilityRows([]);
    setLastSale(null);
    setPendingFelSale(null);
    setFelCertModalOpen(false);
    await loadInitial(nextKioskId || undefined);
  };

  const addToCart = (inventoryItem, size = null) => {
    if (!entrecuerosPosCanAddItem(isEntrecuerosPos, inventoryItem)) {
      showError("Entrecueros no vende empaques.");
      return;
    }
    if (posVariantNeedsSizePick(inventoryItem) && !size) {
      setCinchoPickVariant(inventoryItem);
      return;
    }

    const key = lineKeyFor(
      inventoryItem.productId,
      inventoryItem.colorId,
      size,
      inventoryItem.hardwareCondition
    );
    const sizeEntry = size
      ? posVariantSizeEntries(inventoryItem).find((entry) => entry.size === size)
      : null;
    const availableQty = sizeEntry
      ? sizeEntry.quantity
      : Number(inventoryItem.quantity || 0);

    setCart((prev) => {
      const existing = prev.find((line) => line.key === key);
      const nextQty = existing ? Number(existing.quantity || 0) + 1 : 1;
      // Las piezas con complemento (línea aparte) salen del mismo stock.
      const complementQty = prev
        .filter((line) => line.key !== key && lineBaseKey(line) === key)
        .reduce((sum, line) => sum + Number(line.quantity || 0), 0);
      if (nextQty + complementQty > availableQty) {
        const sizeHint = size ? ` talla ${size}` : "";
        showError(
          `Stock insuficiente para ${inventoryItem.productName}${sizeHint}. Disponible: ${formatQty(availableQty)}.`
        );
        return prev;
      }
      if (existing) {
        const next = prev.map((line) =>
          line.key === key ? { ...line, quantity: nextQty } : line
        );
        return isEntrecuerosPos ? applyEntrecuerosCartPrices(next) : next;
      }
      const basePrice = Number(inventoryItem.suggestedUnitPrice || 0);
      const catalogUnitPrice = size
        ? resolveCinchoUnitPriceWithSize(basePrice, size)
        : basePrice;
      const packagingLine =
        Boolean(inventoryItem.isPackaging)
        || isPackagingProductCode(inventoryItem.productCode)
        || isPackagingProductCode(inventoryItem.code);
      // Catálogo en 0 arranca en Final: se factura ese monto salvo que elijan Con desc.
      const catalogZero = !(catalogUnitPrice > 0);
      const next = [
        ...prev,
        {
          key,
          productId: inventoryItem.productId,
          productCode: inventoryItem.productCode,
          code: inventoryItem.code,
          productName: inventoryItem.productName,
          colorId: inventoryItem.colorId,
          colorName: inventoryItem.colorName,
          hardwareCondition: normalizePosHardwareCondition(inventoryItem.hardwareCondition),
          hardwareLabel: inventoryItem.hardwareLabel || getHardwareConditionLabel(inventoryItem.hardwareCondition),
          size: size || null,
          audienceCategory: inventoryItem.audienceCategory || "UNISEX",
          categoryId: inventoryItem.categoryId ?? null,
          categoryName: inventoryItem.categoryName || "",
          isPackaging: packagingLine,
          packaging: inventoryItem.packaging,
          availableQty,
          quantity: 1,
          catalogUnitPrice,
          unitPrice: catalogUnitPrice,
          priceEdited: catalogZero && !packagingLine,
          unitPriceEdited: false,
          entrecuerosPriceUnit: inventoryItem.entrecuerosPriceUnit,
          entrecuerosPriceQty3: inventoryItem.entrecuerosPriceQty3,
          entrecuerosPriceQty6: inventoryItem.entrecuerosPriceQty6,
          entrecuerosPriceQty12: inventoryItem.entrecuerosPriceQty12,
          cinchoType: inventoryItem.cinchoType,
        },
      ];
      return isEntrecuerosPos ? applyEntrecuerosCartPrices(next) : next;
    });
  };

  const handlePickCinchoSize = (variant, size) => {
    addToCart(variant, size);
  };

  const updateCartLine = (key, patch) => {
    setCart((prev) => {
      const next = prev.map((line) => {
        if (line.key !== key) return line;
        if (patch.quantity != null) {
          // Con complemento autorizado/solicitado la cantidad queda fija.
          if (line.extraRequest) return line;
          const qty = parsePosQty(patch.quantity);
          if (qty < 1) return line;
          if (qty + siblingQty(prev, line) > Number(line.availableQty || 0)) {
            showError(`Cantidad máxima disponible: ${formatQty(line.availableQty)}.`);
            return line;
          }
          patch = { ...patch, quantity: qty };
        }
        const isPackaging = Boolean(line.isPackaging) || isPackagingProductCode(line.productCode);
        // Empaques SUM: sin edición de precio ni modo Final/Con desc. (pueden ir en 0).
        if (isPackaging && (patch.unitPrice != null || patch.priceEdited != null)) {
          return line;
        }
        if (patch.unitPrice != null) {
          if (!canEditPosPrices) {
            return line;
          }
          const nextPrice = Number(patch.unitPrice);
          const catalogZero = !(Number(line.catalogUnitPrice) > 0);
          // Catálogo en 0 (ej. llaveros promocionales): permiten 0; el resto exige > 0.
          if (!Number.isFinite(nextPrice) || nextPrice < 0 || (!catalogZero && !(nextPrice > 0))) {
            showError(
              catalogZero
                ? "El precio unitario no puede ser negativo."
                : "El precio unitario debe ser mayor a cero."
            );
            return line;
          }
          // El monto editado es explícito. El chip Final / Con desc. solo decide priceFinal.
          return {
            ...line,
            unitPrice: nextPrice,
            unitPriceEdited: true,
          };
        }
        if (patch.priceEdited != null) {
          if (!canEditPosPrices) {
            return line;
          }
          return { ...line, priceEdited: Boolean(patch.priceEdited) };
        }
        return { ...line, ...patch };
      });
      return isEntrecuerosPos ? applyEntrecuerosCartPrices(next) : next;
    });
  };

  const removeCartLine = (key) => {
    const removed = cart.find((line) => line.key === key);
    if (removed?.extraRequest) {
      cancelExtraRequestsOfLines([removed]);
    }
    setCart((prev) => {
      const next = prev.filter((line) => line.key !== key);
      return isEntrecuerosPos ? applyEntrecuerosCartPrices(next) : next;
    });
  };

  /** Quita el complemento (cancela la solicitud) y devuelve las piezas a la línea normal. */
  const removeExtraFromLine = (line) => {
    if (!line?.extraRequest) return;
    cancelExtraRequestsOfLines([line]);
    setCart((prev) => {
      const next = mergeExtraBack(prev, line.key);
      return isEntrecuerosPos ? applyEntrecuerosCartPrices(next) : next;
    });
  };

  const submitExtraRequest = async ({ pieces, description, extraAmount }) => {
    const line = extraModalLine;
    if (!line) return;
    try {
      setExtraSubmitting(true);
      const request = await createExtraRequest({
        kioskLocationId: selectedKioskId ? Number(selectedKioskId) : null,
        productId: line.productId,
        colorId: line.colorId || null,
        size: line.size || null,
        hardwareCondition: line.hardwareCondition || "NUEVO",
        quantity: pieces,
        description,
        extraAmount,
        catalogUnitPrice: Number(line.unitPrice || 0),
      });
      setCart((prev) => {
        const next = splitLineForExtra(prev, line.key, pieces, request);
        return isEntrecuerosPos ? applyEntrecuerosCartPrices(next) : next;
      });
      setExtraModalLine(null);
      showSuccess(`Solicitud ${request.requestNumber || ""} enviada. Espera la autorización para cobrar.`.trim());
      void loadExtraRequests(selectedKioskId);
    } catch (err) {
      showError(err.message || "No se pudo enviar la solicitud de complemento.");
    } finally {
      setExtraSubmitting(false);
    }
  };

  const holdCurrentCart = async (label) => {
    if (cart.length === 0) return;
    try {
      setHoldSaving(true);
      await holdKioskCart({
        kioskLocationId: selectedKioskId ? Number(selectedKioskId) : null,
        label,
        cartJson: serializeHeldCart({ cart, selectedPromotionId, notes, comments }),
      });
      setCart([]);
      setSelectedPromotionId("");
      setNotes("");
      setComments("");
      setHoldModalOpen(false);
      showSuccess("Venta dejada en espera. Puedes atender a otro cliente.");
      await loadHeldCarts(selectedKioskId);
    } catch (err) {
      showError(err.message || "No se pudo dejar la venta en espera.");
    } finally {
      setHoldSaving(false);
    }
  };

  const resumeHeld = async (held) => {
    if (cart.length > 0) {
      showError("Primero cobra o deja en espera la venta actual.");
      return;
    }
    try {
      setHeldBusyId(held.id);
      const resumed = await resumeHeldCart(held.id);
      const parsed = parseHeldCart(resumed.cartJson);
      // Stock vigente: pudo cambiar mientras la venta estuvo en espera.
      const ctx = await getKioskPosContext(selectedKioskId || undefined, {});
      const availableByKey = {};
      filterVisibleKioskStockRows(ctx?.inventory).forEach((item) => {
        availableByKey[lineKeyFor(item.productId, item.colorId, null, item.hardwareCondition)] =
          Number(item.quantity || 0);
        posVariantSizeEntries(item).forEach((entry) => {
          availableByKey[lineKeyFor(item.productId, item.colorId, entry.size, item.hardwareCondition)] =
            Number(entry.quantity || 0);
        });
      });
      let lines = refreshAvailability(parsed.cart, availableByKey);
      lines = applyExtraStatuses(lines, extraRequestsById);
      const lacking = lines.filter(
        (line) => Number(line.quantity || 0) + siblingQty(lines, line) > Number(line.availableQty || 0)
      );
      setCart(isEntrecuerosPos ? applyEntrecuerosCartPrices(lines) : lines);
      // Una promoción que este usuario ya no puede usar (venció o la eligió administración) se quita.
      setSelectedPromotionId(
        resolveSelectedPromotion(parsed.selectedPromotionId, [...checkoutPromotions, ...pastPromotions])
          ? parsed.selectedPromotionId
          : ""
      );
      setNotes(parsed.notes);
      setComments(parsed.comments);
      setHeldModalOpen(false);
      if (lacking.length > 0) {
        showError(
          `Ya no hay stock suficiente de: ${lacking.map((line) => line.productName).join(", ")}. Ajusta o quita esas líneas.`
        );
      }
      void loadExtraRequests(selectedKioskId);
    } catch (err) {
      showError(err.message || "No se pudo retomar la venta en espera.");
    } finally {
      setHeldBusyId(null);
      await loadHeldCarts(selectedKioskId);
    }
  };

  const discardHeld = async (held) => {
    try {
      setHeldBusyId(held.id);
      cancelExtraRequestsOfLines(parseHeldCart(held.cartJson).cart);
      await discardHeldCart(held.id);
      await loadHeldCarts(selectedKioskId);
    } catch (err) {
      showError(err.message || "No se pudo descartar la venta en espera.");
    } finally {
      setHeldBusyId(null);
    }
  };


  const cartQtyByColorKey = useMemo(() => {
    const map = {};
    cart.forEach((line) => {
      const variantKey = variantLineKeyFor(line.productId, line.colorId, line.hardwareCondition);
      map[variantKey] = (map[variantKey] || 0) + Number(line.quantity || 0);
    });
    return map;
  }, [cart]);

  const cinchoPickCartQtyBySize = useMemo(() => {
    if (!cinchoPickVariant) return {};
    const map = {};
    cart.forEach((line) => {
      if (
        line.productId === cinchoPickVariant.productId &&
        (line.colorId || null) === (cinchoPickVariant.colorId || null) &&
        normalizePosHardwareCondition(line.hardwareCondition)
          === normalizePosHardwareCondition(cinchoPickVariant.hardwareCondition) &&
        line.size
      ) {
        map[line.size] = (map[line.size] || 0) + Number(line.quantity || 0);
      }
    });
    return map;
  }, [cart, cinchoPickVariant]);

  const checkoutPromotions = useMemo(
    () => (isEntrecuerosPos ? [] : mergePosPromotions(promotions)),
    [isEntrecuerosPos, promotions]
  );

  const selectedPromotion = useMemo(
    () => resolveSelectedPromotion(selectedPromotionId, [...checkoutPromotions, ...pastPromotions]),
    [checkoutPromotions, pastPromotions, selectedPromotionId]
  );

  // ¿Hay promociones dinámicas en juego? Entonces el descuento del carrito lo calcula el back
  // (mismo motor que cobra la venta), para que lo que ve la cajera sea lo que se cobra.
  const usesServerPromoEstimate = useMemo(() => {
    if (isEntrecuerosPos || !cart.length) return false;
    if (codeActive) return true;
    if (selectedPromotion) return isRulesPromotion(selectedPromotion);
    return (promotions || []).some(isRulesPromotion);
  }, [isEntrecuerosPos, cart.length, selectedPromotion, promotions, codeActive]);

  const promoEstimatePayload = useMemo(() => {
    if (!usesServerPromoEstimate) return null;
    const promoPayload = parseCheckoutPromotionPayload(selectedPromotionId);
    return {
      kioskLocationId: selectedKioskId ? Number(selectedKioskId) : null,
      promotionId: promoPayload.promotionId,
      manualDiscountPercent: promoPayload.manualDiscountPercent,
      paymentMethod: checkoutOpen ? checkoutPaymentMethod || null : null,
      customerCode: codeActive ? String(customerCode).trim() : null,
      phone: codeActive ? String(checkoutPhone).trim() : null,
      items: cart.map((line) => ({
        ...buildPosSaleItem(line),
        extraAmount: lineExtraUnit(line) > 0 ? lineExtraUnit(line) : null,
      })),
    };
  }, [
    usesServerPromoEstimate,
    selectedPromotionId,
    selectedKioskId,
    checkoutOpen,
    checkoutPaymentMethod,
    cart,
    codeActive,
    customerCode,
    checkoutPhone,
  ]);

  const promoEstimateKey = useMemo(
    () => (promoEstimatePayload ? JSON.stringify(promoEstimatePayload) : ""),
    [promoEstimatePayload]
  );

  useEffect(() => {
    if (!promoEstimatePayload) {
      setServerPromoEstimate(null);
      return undefined;
    }
    let cancelled = false;
    const key = promoEstimateKey;
    const payload = promoEstimatePayload;
    const timer = setTimeout(async () => {
      try {
        const res = await estimateKioskPromotionDiscount(payload);
        if (cancelled) return;
        const lineNotes = [];
        (res?.lines || []).forEach((row) => {
          if (row && Number(row.discountAmount) > 0) {
            lineNotes[row.index] = { amount: Number(row.discountAmount), note: row.note || "" };
          }
        });
        setServerPromoEstimate({
          key,
          failed: false,
          discountAmount: res?.discountAmount,
          autoApplied: res?.autoApplied,
          promotionName: res?.promotionName,
          promotionId: res?.promotionId,
          hints: res?.hints || [],
          lineNotes,
          customerCode: res?.customerCodeApplied === undefined || res?.customerCodeApplied === null
            ? null
            : {
              applied: Boolean(res.customerCodeApplied),
              blocking: Boolean(res.customerCodeBlocking),
              discount: Number(res.customerCodeDiscount || 0),
              message: res.customerCodeMessage || "",
              name: res.customerCodeName || "",
            },
        });
      } catch (err) {
        // Sin servidor: se queda el cálculo local (no incluye reglas dinámicas).
        if (!cancelled) setServerPromoEstimate({ key, failed: true });
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [promoEstimateKey, promoEstimatePayload]);

  const cartTotals = useMemo(() => {
    // El complemento (extra por pieza) suma al total pero no entra al descuento: las promociones
    // trabajan sobre unitPrice (precio base) de cada línea.
    const subtotal = cart.reduce((acc, line) => {
      const qty = Number(line.quantity || 0);
      const price = Number(line.unitPrice || 0);
      acc.items += qty;
      acc.total += qty * (price + lineExtraUnit(line));
      acc.extra += qty * lineExtraUnit(line);
      return acc;
    }, { items: 0, total: 0, extra: 0 });

    // Entrecueros: precio de tramo, sin descuento ni promociones.
    if (isEntrecuerosPos) {
      return {
        items: subtotal.items,
        total: subtotal.total,
        extra: subtotal.extra,
        discount: 0,
        estimated: subtotal.total,
        autoApplied: false,
        promotionName: null,
      };
    }

    // priceFinal (monto capturado en Final) no entra al descuento.
    // Con desc. sí: el porcentaje se calcula sobre el unitPrice editado.
    const clientResolved = resolveCartDiscount(cart, {
      selectedPromotion,
      promotions,
      subtotal: subtotal.total,
    });
    // Promociones dinámicas: manda el cálculo del servidor (el mismo que cobra la venta).
    const resolved =
      usesServerPromoEstimate && serverPromoEstimate?.key === promoEstimateKey && !serverPromoEstimate.failed
        ? {
            discount: Number(serverPromoEstimate.discountAmount || 0),
            autoApplied: Boolean(serverPromoEstimate.autoApplied),
            promotionName: serverPromoEstimate.promotionName || null,
            promotionId: serverPromoEstimate.promotionId ?? null,
          }
        : clientResolved;

    return {
      items: subtotal.items,
      total: subtotal.total,
      extra: subtotal.extra,
      discount: resolved.discount,
      estimated: Math.max(0, subtotal.total - resolved.discount),
      autoApplied: resolved.autoApplied,
      promotionName: resolved.promotionName,
      lineNotes: usesServerPromoEstimate && serverPromoEstimate?.key === promoEstimateKey && !serverPromoEstimate.failed
        ? serverPromoEstimate.lineNotes
        : null,
      hints: usesServerPromoEstimate && serverPromoEstimate?.key === promoEstimateKey && !serverPromoEstimate.failed
        ? serverPromoEstimate.hints || []
        : [],
      estimating: usesServerPromoEstimate && serverPromoEstimate?.key !== promoEstimateKey,
      customerCode: codeActive && serverPromoEstimate?.key === promoEstimateKey && !serverPromoEstimate.failed
        ? serverPromoEstimate.customerCode
        : null,
    };
  }, [
    cart,
    selectedPromotion,
    promotions,
    isEntrecuerosPos,
    usesServerPromoEstimate,
    serverPromoEstimate,
    promoEstimateKey,
    codeActive,
  ]);

  const applyReportFilters = async (fromOverride, toOverride) => {
    const from = fromOverride || startDate || getTodayYmdGuatemala();
    const to = toOverride || endDate || from;
    if (!fromOverride) {
      if (!startDate) setStartDate(from);
      if (!endDate) setEndDate(to);
    } else {
      setStartDate(from);
      setEndDate(to);
    }
    if (from > to) {
      showError("La fecha de inicio no puede ser posterior a la fecha fin.");
      return;
    }
    try {
      setLoading(true);
      await loadReportData(selectedKioskId || context?.kioskId, from, to);
    } catch (err) {
      showError(err.message || "No se pudieron filtrar los reportes.");
    } finally {
      setLoading(false);
    }
  };

  const submitSale = async (checkoutData) => {
    if (cart.length === 0) {
      showError("Agrega al menos un producto al carrito.");
      return;
    }
    const extraBlock = extraCheckoutBlockReason(cart);
    if (extraBlock) {
      showError(extraBlock);
      return;
    }
    const locationId = selectedKioskId || context?.kioskId;
    const normalizedTaxId = checkoutData.customerTaxId || "CF";
    const invoiceName = checkoutData.customerName || (normalizedTaxId === "CF" ? "CONSUMIDOR FINAL" : "");
    if (normalizedTaxId !== "CF" && !invoiceName) {
      showError("Consulte el NIT para obtener el nombre en factura.");
      return;
    }
    for (const line of cart) {
      if (isEntrecuerosPos && isPosPackagingItem(line)) {
        showError("Entrecueros no vende empaques.");
        return;
      }
      const qty = Number(line.quantity || 0);
      if (!Number.isFinite(qty) || qty <= 0) {
        showError(`Cantidad inválida para ${line.productName}.`);
        return;
      }
      if (qty > Number(line.availableQty || 0)) {
        showError(`Stock insuficiente para ${line.productName}.`);
        return;
      }
      const isPackaging = Boolean(line.isPackaging) || isPackagingProductCode(line.productCode);
      // Empaques y productos con precio de catálogo 0 pueden ir en 0; el resto exige > 0.
      const catalogZero = !(Number(line.catalogUnitPrice) > 0);
      if (canEditPosPrices && !isPackaging && !catalogZero && !(Number(line.unitPrice) > 0)) {
        showError(`Precio inválido para ${line.productName}.`);
        return;
      }
    }
    try {
      setSaving(true);
      const promoPayload = checkoutData.chargeWithoutDiscount
        ? { promotionId: null, manualDiscountPercent: null }
        : parseCheckoutPromotionPayload(checkoutData.promotionId ?? selectedPromotionId);
      const invoiceEmail = normalizeFelReceptorEmail(checkoutData.invoiceEmail);
      const invoicePhone = String(checkoutData.invoicePhone || "").trim() || null;
      let sale = await createKioskPosSale({
        kioskLocationId: selectedKioskId ? Number(selectedKioskId) : null,
        customerTaxId: normalizedTaxId,
        customerName: invoiceName || null,
        address: null,
        phone: invoicePhone,
        email: invoiceEmail || null,
        whatsappName: checkoutData.whatsappName || null,
        whatsappOffers: Boolean(checkoutData.whatsappOffers),
        whatsappGender: checkoutData.whatsappGender || null,
        whatsappBirthDay: checkoutData.whatsappBirthDay || null,
        whatsappBirthMonth: checkoutData.whatsappBirthMonth || null,
        whatsappBirthYear: checkoutData.whatsappBirthYear || null,
        customerCode: checkoutData.chargeWithoutDiscount ? null : (String(customerCode || "").trim() || null),
        paymentMethod: checkoutData.paymentMethod || "EFECTIVO",
        amountReceived: checkoutData.amountReceived,
        cashAmount: checkoutData.cashAmount,
        cardAmount: checkoutData.cardAmount,
        cardAuthNumber: checkoutData.cardAuthNumber,
        cardLast4: checkoutData.cardLast4,
        cardBrand: checkoutData.cardBrand,
        cardVoucherAmount: checkoutData.cardVoucherAmount,
        card2Amount: checkoutData.card2Amount,
        card2AuthNumber: checkoutData.card2AuthNumber,
        card2Last4: checkoutData.card2Last4,
        card2Brand: checkoutData.card2Brand,
        card2VoucherAmount: checkoutData.card2VoucherAmount,
        card3Amount: checkoutData.card3Amount,
        card3AuthNumber: checkoutData.card3AuthNumber,
        card3Last4: checkoutData.card3Last4,
        card3Brand: checkoutData.card3Brand,
        card3VoucherAmount: checkoutData.card3VoucherAmount,
        card4Amount: checkoutData.card4Amount,
        card4AuthNumber: checkoutData.card4AuthNumber,
        card4Last4: checkoutData.card4Last4,
        card4Brand: checkoutData.card4Brand,
        card4VoucherAmount: checkoutData.card4VoucherAmount,
        notes: checkoutData.notes,
        comments: checkoutData.comments,
        promotionId: promoPayload.promotionId,
        manualDiscountPercent: promoPayload.manualDiscountPercent,
        chargeWithoutDiscount: Boolean(checkoutData.chargeWithoutDiscount) || isEntrecuerosPos,
        requestInvoice: isEntrecuerosPos ? Boolean(checkoutData.requestInvoice) : true,
        shippingSheetNumber: isEntrecuerosPos
          ? String(checkoutData.shippingSheetNumber || "").trim() || null
          : null,
        saleDate: today,
        items: cart.map((line) => buildPosSaleItem(line)),
      });

      if (saleNeedsFelCertification(sale)) {
        try {
          await updateKioskSaleInvoiceContact(sale.id, locationId, {
            email: invoiceEmail || null,
            phone: invoicePhone,
          });
          await issueTaxInvoiceFromKioskSale(sale.id);
          let refreshed = await getKioskSaleById(sale.id, locationId);
          if (!getSaleInternalNumber(refreshed)) {
            await new Promise((resolve) => setTimeout(resolve, 400));
            refreshed = await getKioskSaleById(sale.id, locationId);
          }
          sale = refreshed || sale;
          if (invoiceEmail) {
            showSuccess("Venta registrada y factura certificada. Se enviará copia al correo.");
          } else {
            showSuccess("Venta registrada y factura electrónica certificada.");
          }
        } catch (felErr) {
          setCheckoutOpen(false);
          setCart([]);
          setNotes("");
          setComments("");
          setSelectedPromotionId("");
          upsertSaleInList(sale);
          const backdateBlocked = isFelBackdateWindowError(felErr.message);
          if (!backdateBlocked && isKioskSalePendingFel(sale, locationId)) {
            setPendingFelSale(sale);
            setFelCertModalOpen(true);
          } else {
            setPendingFelSale(null);
            setFelCertModalOpen(false);
          }
          await loadInitial(selectedKioskId || undefined);
          showError(
            backdateBlocked
              ? "La venta quedó registrada. SAT no permite certificar documentos de hace más de 5 días; puedes seguir vendiendo."
              : (felErr.message
                || "La venta quedó registrada pero no se pudo certificar. Puedes certificarla desde el aviso o desde Reportes.")
          );
          return;
        }
      } else {
        showSuccess(`Venta ${sale.saleNumber || ""} registrada correctamente.`.trim());
      }

      setCheckoutOpen(false);
      setCart([]);
      setNotes("");
      setComments("");
      setSelectedPromotionId("");
      setPendingFelSale(null);
      setLastSale(sale);
      upsertSaleInList(sale);
      await loadInitial(selectedKioskId || undefined);
    } catch (err) {
      showError(err.message || "No se pudo registrar la venta.");
    } finally {
      setSaving(false);
    }
  };

  const checkAvailability = async () => {
    if (!availabilityKey) {
      showError("Selecciona un producto para consultar disponibilidad.");
      return;
    }
    const [productIdRaw, colorIdRaw] = availabilityKey.split(":");
    try {
      setAvailabilityLoading(true);
      const rows = await getKioskProductAvailability(
        Number(productIdRaw),
        colorIdRaw === "none" ? null : Number(colorIdRaw),
        selectedKioskId ? Number(selectedKioskId) : null
      );
      setAvailabilityRows(Array.isArray(rows) ? rows : []);
    } catch (err) {
      showError(err.message || "No se pudo consultar disponibilidad.");
      setAvailabilityRows([]);
    } finally {
      setAvailabilityLoading(false);
    }
  };

  const reloadPromotionLists = async () => {
    await Promise.all([
      loadAdminPromotions(),
      getKioskPromotions(true, selectedKioskId || undefined).then((rows) =>
        setPromotions(Array.isArray(rows) ? rows : [])
      ),
    ]);
  };

  /** Crea o actualiza la promoción del formulario. Siempre queda en borrador hasta aprobarla. */
  const savePromotion = async () => {
    const payload = buildPromotionPayload(promoForm);
    if (!payload.name) {
      showError("El nombre de la promoción es obligatorio.");
      return null;
    }
    if (promoForm.discountType === "TIERED_PERCENT") {
      if (!payload.tiers?.length) {
        showError("Indique al menos un tier con categoría y porcentaje mayor a cero.");
        return null;
      }
      const tierKeys = payload.tiers.map((tier) => `${tier.audienceCategory}:${tier.categoryId}`);
      if (new Set(tierKeys).size !== tierKeys.length) {
        showError("No puede repetir la misma audiencia y categoría en dos tiers.");
        return null;
      }
    }
    try {
      setPromoSaving(true);
      const saved = editingPromotionId
        ? await updateKioskPromotion(editingPromotionId, payload)
        : await createKioskPromotion(payload);
      // Se queda abierta para seguir probando y ajustando.
      if (saved?.id) {
        setEditingPromotionId(saved.id);
        setPromoForm(promotionToForm(saved));
      }
      showSuccess(
        String(saved?.status || "").toUpperCase() === "DRAFT"
          ? "Guardada en borrador. Pruébala en el simulador y apruébala para que el POS la use."
          : "Promoción guardada."
      );
      await reloadPromotionLists();
      return saved;
    } catch (err) {
      showError(err.message || "No se pudo guardar la promoción.");
      return null;
    } finally {
      setPromoSaving(false);
    }
  };

  const editPromotion = (promo) => {
    if (!promo?.id) return;
    setEditingPromotionId(promo.id);
    setPromoForm(promotionToForm(promo));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelPromotionEdit = () => {
    setEditingPromotionId(null);
    setPromoForm(EMPTY_PROMO_FORM());
  };

  const approvePromotion = async (promo) => {
    if (!promo?.id) return;
    if (
      !window.confirm(
        `¿Aprobar "${promo.name}"? Desde ahora el POS la aplica sola en caja (si está activa y dentro de sus fechas).`
      )
    ) {
      return;
    }
    try {
      setPromoStatusBusyId(promo.id);
      await approveKioskPromotion(promo.id);
      showSuccess("Promoción aprobada y en vigencia.");
      await reloadPromotionLists();
    } catch (err) {
      showError(err.message || "No se pudo aprobar la promoción.");
    } finally {
      setPromoStatusBusyId(null);
    }
  };

  const returnPromotionToDraft = async (promo) => {
    if (!promo?.id) return;
    if (!window.confirm(`¿Pasar "${promo.name}" a borrador? El POS deja de aplicarla desde ya.`)) {
      return;
    }
    try {
      setPromoStatusBusyId(promo.id);
      await returnKioskPromotionToDraft(promo.id);
      if (String(selectedPromotionId) === String(promo.id)) {
        setSelectedPromotionId("");
      }
      showSuccess("La promoción quedó en borrador.");
      await reloadPromotionLists();
    } catch (err) {
      showError(err.message || "No se pudo pasar la promoción a borrador.");
    } finally {
      setPromoStatusBusyId(null);
    }
  };

  const deletePromotion = async (promo) => {
    if (!promo?.id) return;
    const promoName = promo.name || "esta promoción";
    if (!window.confirm(`¿Eliminar "${promoName}"? Esta acción no se puede deshacer.`)) {
      return;
    }
    try {
      setDeletingPromotionId(promo.id);
      await deleteKioskPromotion(promo.id);
      if (String(selectedPromotionId) === String(promo.id)) {
        setSelectedPromotionId("");
      }
      showSuccess("Promoción eliminada correctamente.");
      await Promise.all([
        loadAdminPromotions(),
        getKioskPromotions(true, selectedKioskId || undefined).then((rows) =>
          setPromotions(Array.isArray(rows) ? rows : [])
        ),
      ]);
    } catch (err) {
      showError(err.message || "No se pudo eliminar la promoción.");
    } finally {
      setDeletingPromotionId(null);
    }
  };

  const resetNewSale = () => {
    setLastSale(null);
    void loadPendingFelSale(selectedKioskId || context?.kioskId);
  };

  /** Tras certificar / anular / editar: fusiona la venta en la lista para que NO. INTERNO y FEL se vean al instante. */
  const upsertSaleInList = (sale) => {
    if (!sale?.id) return;
    setSales((prev) => {
      const list = Array.isArray(prev) ? [...prev] : [];
      const idx = list.findIndex((row) => Number(row.id) === Number(sale.id));
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...sale };
        return list;
      }
      return [sale, ...list];
    });
  };

  const refreshSalesList = async () => {
    const locationId = selectedKioskId || context?.kioskId;
    await loadReportData(locationId, startDate, endDate);
  };

  const openCheckout = async () => {
    if (!cashSessionOpen || saving) return;
    setCheckoutOpen(true);
  };

  const handleFelInvoiceComplete = async (sale) => {
    setFelCertModalOpen(false);
    if (cart.length === 0) {
      setLastSale(sale);
    }
    upsertSaleInList(sale);
    const locationId = selectedKioskId || context?.kioskId;
    try {
      await refreshSalesList();
      const nextPending = await loadPendingFelSale(locationId);
      if (nextPending) {
        showSuccess("Factura certificada. Queda otra venta pendiente de FEL.");
        return;
      }
      setPendingFelSale(null);
    } catch {
      setPendingFelSale(null);
    }
  };

  const cancelSale = () => {
    cancelExtraRequestsOfLines(cart);
    setCart([]);
    setSelectedPromotionId("");
  };

  const availabilityOptions = useMemo(
    () =>
      (context?.inventory || [])
        .filter((item) => entrecuerosPosCanAddItem(isEntrecuerosPos, item))
        .map((item) => ({
          value: lineKeyFor(item.productId, item.colorId, null, item.hardwareCondition),
          label: `${item.productCode} - ${item.productName} (${item.colorName || "Sin color"}${
            item.hardwareLabel ? ` · ${item.hardwareLabel}` : ""
          })`,
          searchText: `${item.productCode} ${item.productName} ${item.colorName || ""} ${item.hardwareLabel || ""}`,
        })),
    [context?.inventory, isEntrecuerosPos]
  );

  const selectedKioskName = useMemo(() => {
    if (!context) return "";
    if (context.admin && Array.isArray(context.kiosks)) {
      const match = context.kiosks.find((k) => String(k.kioskId) === String(selectedKioskId));
      if (match) return match.kioskName;
    }
    return context.kioskName || "";
  }, [context, selectedKioskId]);

  const selectedKioskCode = useMemo(() => {
    if (!context) return "";
    if (context.admin && Array.isArray(context.kiosks)) {
      const match = context.kiosks.find((k) => String(k.kioskId) === String(selectedKioskId));
      if (match) return match.kioskCode || "";
    }
    return context.kioskCode || "";
  }, [context, selectedKioskId]);

  // Admin y Miraflores, también en Entrecueros. El kiosko común no edita.
  const canEditPosPrices = useMemo(
    () => userCanEditPosPrices({
      admin: Boolean(context?.admin),
      kioskCode: selectedKioskCode,
      kioskName: selectedKioskName,
    }),
    [context, selectedKioskCode, selectedKioskName]
  );

  const selectedKioskOpeningCash = useMemo(() => {
    if (!context) return 300;
    if (context.admin && Array.isArray(context.kiosks)) {
      const match = context.kiosks.find((k) => String(k.kioskId) === String(selectedKioskId));
      if (match?.posOpeningCashAmount != null) return Number(match.posOpeningCashAmount);
    }
    return Number(context.posOpeningCashAmount ?? 300);
  }, [context, selectedKioskId]);

  const tabItems = useMemo(() => {
    const items = [
      { id: "RESUMEN", label: "Resumen" },
      { id: "POS", label: "POS" },
      { id: "CAJA", label: "Caja" },
      { id: "CIERRES", label: "Cierres" },
      { id: "INVENTORY", label: "Inventario" },
      { id: "GARANTIAS", label: "Garantías" },
    ];
    if (canConfirmReceipt) {
      items.push({ id: "RECEIPT", label: "Recibir distribución" });
    }
    items.push({ id: "REPORTS", label: "Reportes de ventas" });
    if (isSupervisoraKiosko) {
      items.push({ id: "MI_SUPERVISION", label: "Mi supervisión" });
    }
    if (context?.admin) {
      items.push({ id: "PROMOS", label: "Promociones" });
    }
    return items;
  }, [canConfirmReceipt, context?.admin, isSupervisoraKiosko]);

  return (
    <div className="content kiosk-pos-page">
      <Row>
        <Col md="12">
          <Card className="kiosk-pos-block">
            <CardBody>
              {loading && (
                <div className="text-center py-3">
                  <Spinner /> Cargando POS...
                </div>
              )}

              {!loading && context && (
                <>
                  {context.posTestMode && (
                    <Alert color="warning" className="mb-3">
                      Kiosko en <strong>modo piloto</strong>: las ventas aparecen en este resumen del kiosko,
                      pero <strong>no cuentan</strong> en reportes corporativos de producción.
                    </Alert>
                  )}
                  <div className="kiosk-pos-topbar">
                    <div className="kiosk-pos-topbar-left">
                      {Boolean(context?.admin) &&
                      Array.isArray(context?.kiosks) &&
                      context.kiosks.length > 0 ? (
                        <PosAdminKioskPicker
                          kiosks={context.kiosks}
                          selectedKioskId={selectedKioskId}
                          selectedLabel={selectedKioskName || "Kiosko"}
                          onSelect={handleKioskChange}
                        />
                      ) : (
                        <span className="kiosk-pos-kiosk-badge">{selectedKioskName || context.kioskName}</span>
                      )}
                      <span className="kiosk-pos-topbar-user">
                        <strong>{context.fullName || context.username}</strong>
                      </span>
                      {cashSessionOpen ? (
                        <span className="badge badge-success ml-2">Caja abierta</span>
                      ) : (
                        <span className="badge badge-secondary ml-2">Caja cerrada</span>
                      )}
                      {Number(pendingDepositSummary?.pendingCount || 0) > 0 && (
                        <span
                          className="badge badge-warning ml-2 kiosk-pos-pending-deposit-badge"
                          title={`${pendingDepositSummary.pendingCount} venta(s) sin boleta · ${formatCurrency(pendingDepositSummary.pendingAmount || 0)} en efectivo`}
                        >
                          {pendingDepositSummary.pendingCount} depósito
                          {pendingDepositSummary.pendingCount === 1 ? "" : "s"} pendiente
                          {pendingDepositSummary.pendingCount === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                    <div className="kiosk-pos-topbar-tabs">
                      <Nav tabs className="kiosk-pos-tabs">
                        {tabItems.map((tab) => (
                          <NavItem key={tab.id}>
                            <NavLink
                              href="#"
                              className={activeTab === tab.id ? "active" : ""}
                              onClick={(e) => {
                                e.preventDefault();
                                setActiveTab(tab.id);
                              }}
                            >
                              {tab.label}
                              {tab.id === "RECEIPT" && pendingReceiptCount > 0 && (
                                <Badge color="warning" pill className="ml-1">
                                  {pendingReceiptCount}
                                </Badge>
                              )}
                            </NavLink>
                          </NavItem>
                        ))}
                      </Nav>
                    </div>
                  </div>

                  {activeTab === "RESUMEN" && (
                    <PosManagerDashboard
                      kioskLocationId={selectedKioskId || context?.kioskId}
                      kioskName={selectedKioskName || context?.kioskName}
                      active={activeTab === "RESUMEN"}
                    />
                  )}

                  {activeTab === "MI_SUPERVISION" && isSupervisoraKiosko && (
                    <SupervisorAggregateDashboard active={activeTab === "MI_SUPERVISION"} />
                  )}

                  {activeTab === "POS" && (
                    <>
                      {!cashSessionOpen && !cashSessionLoading && (
                        <Alert color="warning" className="mb-3">
                          Debes <strong>abrir caja</strong> (pestaña Caja, fondo {formatCurrency(selectedKioskOpeningCash)}) antes de registrar ventas.
                        </Alert>
                      )}
                      {isKioskSalePendingFel(pendingFelSale, selectedKioskId || context?.kioskId) && (
                        <Alert color="warning" className="mb-3 kiosk-pos-pending-fel-alert">
                          <div>
                            Venta pendiente de certificar FEL:{" "}
                            <strong>{pendingFelSale.saleNumber || `#${pendingFelSale.id}`}</strong>
                            . Debes certificarla cuando puedas; no impide seguir vendiendo.
                          </div>
                          <Button
                            color="danger"
                            className="kiosk-pos-pending-fel-btn"
                            onClick={() => setFelCertModalOpen(true)}
                          >
                            Certificar factura
                          </Button>
                        </Alert>
                      )}
                      {lastSale ? (
                        <PosSuccessScreen sale={lastSale} onNewSale={resetNewSale} />
                      ) : (
                        <div className={`kiosk-pos-layout${cashSessionOpen ? "" : " kiosk-pos-layout-blocked"}`}>
                          <div className="kiosk-pos-layout-catalog">
                            <PosCatalogPanel
                              inventory={context.inventory}
                              productSearch={productSearch}
                              onSearchChange={setProductSearch}
                              catalogView={catalogView}
                              onCatalogViewChange={setCatalogView}
                              categoryFilter={categoryFilter}
                              onCategoryFilterChange={setCategoryFilter}
                              audienceFilter={audienceFilter}
                              onAudienceFilterChange={setAudienceFilter}
                              colorFilter={colorFilter}
                              onColorFilterChange={setColorFilter}
                              cartQtyByColorKey={cartQtyByColorKey}
                              onAddProduct={cashSessionOpen ? addToCart : () => {}}
                              onPickSizedVariant={cashSessionOpen ? setCinchoPickVariant : () => {}}
                              posMode={selectedKioskPosMode}
                            />
                          </div>
                          <div className="kiosk-pos-layout-cart">
                            <PosCartPanel
                              cart={cart}
                              cartTotals={cartTotals}
                              estimatedTotal={cartTotals.estimated}
                              onUpdateLine={updateCartLine}
                              onRemoveLine={removeCartLine}
                              onCheckout={() => void openCheckout()}
                              onCancelSale={cancelSale}
                              onApplyPromotion={() => void openCheckout()}
                              disabled={!cashSessionOpen || saving}
                              canEditPrices={canEditPosPrices}
                              entrecueros={isEntrecuerosPos}
                              onRequestExtra={setExtraModalLine}
                              onRemoveExtra={removeExtraFromLine}
                              checkoutBlockReason={extraCheckoutBlockReason(cart)}
                              heldCount={heldCarts.length}
                              onHoldCart={() => setHoldModalOpen(true)}
                              onOpenHeld={() => setHeldModalOpen(true)}
                            />
                            <PosExtraRequestModal
                              isOpen={extraModalLine != null}
                              line={extraModalLine}
                              onClose={() => setExtraModalLine(null)}
                              onSubmit={submitExtraRequest}
                              submitting={extraSubmitting}
                            />
                            <PosHoldCartModal
                              isOpen={holdModalOpen}
                              cart={cart}
                              onClose={() => setHoldModalOpen(false)}
                              onConfirm={holdCurrentCart}
                              saving={holdSaving}
                            />
                            <PosHeldCartsModal
                              isOpen={heldModalOpen}
                              onClose={() => setHeldModalOpen(false)}
                              heldCarts={heldCarts}
                              requestsById={extraRequestsById}
                              cartIsEmpty={cart.length === 0}
                              busyId={heldBusyId}
                              onResume={resumeHeld}
                              onDiscard={discardHeld}
                            />
                          </div>
                        </div>
                      )}

                      <Card className="kiosk-pos-block mt-3">
                        <CardHeader>
                          <CardTitle tag="h5">Disponibilidad en otros kioskos</CardTitle>
                        </CardHeader>
                        <CardBody>
                          <Row>
                            <Col md="6">
                              <Label className="kiosk-pos-label">Producto / color</Label>
                              <FilterableSelect
                                value={availabilityKey}
                                onChange={setAvailabilityKey}
                                options={availabilityOptions}
                                placeholder="Buscar producto..."
                                emptyLabel="Selecciona producto"
                                inputClassName="kiosk-pos-input-lg"
                              />
                            </Col>
                            <Col md="3" className="d-flex align-items-end mt-2 mt-md-0">
                              <Button
                                color="info"
                                className="kiosk-pos-btn-lg"
                                onClick={checkAvailability}
                                disabled={availabilityLoading}
                              >
                                {availabilityLoading ? "Consultando..." : "Consultar"}
                              </Button>
                            </Col>
                          </Row>
                          {availabilityRows.length > 0 && (
                            <Table responsive className="mt-3">
                              <thead className="text-primary">
                                <tr>
                                  <th>Kiosko</th>
                                  <th>Código</th>
                                  <th>Stock</th>
                                </tr>
                              </thead>
                              <tbody>
                                {availabilityRows.map((row) => (
                                  <tr key={`av-${row.kioskId}`}>
                                    <td>{row.kioskName}</td>
                                    <td>{row.kioskCode || "-"}</td>
                                    <td>{formatQty(row.quantity)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </Table>
                          )}
                        </CardBody>
                      </Card>

                      <PosCinchoPickModal
                        isOpen={Boolean(cinchoPickVariant)}
                        variant={cinchoPickVariant}
                        cartQtyBySize={cinchoPickCartQtyBySize}
                        onPickSize={handlePickCinchoSize}
                        onClose={() => setCinchoPickVariant(null)}
                        posMode={selectedKioskPosMode}
                      />

                      <PosCheckoutModal
                        isOpen={checkoutOpen}
                        onClose={() => setCheckoutOpen(false)}
                        cartItemCount={cartTotals.items}
                        estimatedSubtotal={cartTotals.total}
                        estimatedDiscount={cartTotals.discount}
                        estimatedTotal={cartTotals.estimated}
                        promotions={checkoutPromotions}
                        pastPromotions={pastPromotions}
                        canUsePastPromotions={Boolean(context?.canUsePastPromotions)}
                        selectedPromotionId={selectedPromotionId}
                        onPromotionChange={setSelectedPromotionId}
                        notes={notes}
                        onNotesChange={setNotes}
                        comments={comments}
                        onCommentsChange={setComments}
                        saving={saving}
                        onConfirm={submitSale}
                        lockFinalPrices={isEntrecuerosPos}
                        posMode={selectedKioskPosMode}
                        cart={cart}
                        onPaymentMethodChange={setCheckoutPaymentMethod}
                        promotionHints={cartTotals.hints}
                        estimatingDiscount={cartTotals.estimating}
                        customerCode={customerCode}
                        onCustomerCodeChange={setCustomerCode}
                        onPhoneChange={setCheckoutPhone}
                        customerCodeInfo={cartTotals.customerCode}
                        wa={waPos}
                      />
                    </>
                  )}

                  {activeTab === "CAJA" && (
                    <PosCashTab
                      cashSession={cashSession}
                      kioskLocationId={selectedKioskId || context?.kioskId}
                      kioskName={selectedKioskName || context?.kioskName}
                      posOpeningCashAmount={selectedKioskOpeningCash}
                      posMode={selectedKioskPosMode}
                      loading={cashSessionLoading}
                      pendingDepositSummary={pendingDepositSummary}
                      onSessionChange={async () => {
                        const locationId = selectedKioskId || context?.kioskId;
                        await loadCashSession(locationId);
                        await loadPendingDepositSummary(locationId);
                        await loadReportData(locationId, startDate, endDate);
                      }}
                    />
                  )}

                  {activeTab === "GARANTIAS" && (
                    <CustomerCodeLookup
                      kioskLocationId={selectedKioskId || context?.kioskId}
                      kioskCode={selectedKioskCode || context?.kioskCode}
                      kioskName={selectedKioskName}
                      isAdmin={Boolean(context?.admin)}
                    />
                  )}
                  {activeTab === "CIERRES" && (
                    <PosCashClosuresTab
                      kioskLocationId={selectedKioskId || context?.kioskId}
                      isAdmin={Boolean(context?.admin)}
                      kiosks={context?.kiosks || []}
                    />
                  )}

                  {activeTab === "INVENTORY" && (
                    <PosInventoryTab
                      kioskLocationId={selectedKioskId || context?.kioskId}
                      kioskName={selectedKioskName || context?.kioskName}
                      posMode={selectedKioskPosMode}
                      active={activeTab === "INVENTORY"}
                    />
                  )}

                  {activeTab === "RECEIPT" && canConfirmReceipt && (
                    <PosReceiptTab
                      kioskLocationId={selectedKioskId || context?.kioskId}
                      kioskName={selectedKioskName || context.kioskName}
                      onReceiptConfirmed={() => loadInitial(selectedKioskId || undefined)}
                      onPendingCountChange={setPendingReceiptCount}
                    />
                  )}

                  {activeTab === "REPORTS" && (
                    <PosReportsTab
                      startDate={startDate}
                      endDate={endDate}
                      onStartDateChange={setStartDate}
                      onEndDateChange={setEndDate}
                      onApplyFilters={applyReportFilters}
                      sales={sales}
                      kioskLocationId={selectedKioskId || context?.kioskId}
                      kioskName={selectedKioskName || context?.kioskName}
                      kioskCode={selectedKioskCode || context?.kioskCode}
                      posMode={selectedKioskPosMode}
                      generatedByName={
                        context?.fullName ||
                        [context?.firstName, context?.lastName].filter(Boolean).join(" ").trim() ||
                        context?.username
                      }
                      cashSession={cashSession}
                      cashSessionOpen={cashSessionOpen}
                      onSaleUpdated={async (updated) => {
                        upsertSaleInList(updated);
                        const locationId = selectedKioskId || context?.kioskId;
                        await loadCashSession(locationId);
                        await loadReportData(locationId, startDate, endDate);
                        await loadPendingDepositSummary(locationId);
                        await loadPendingFelSale(locationId);
                        // Anulaciones / cambios de pago pueden afectar inventario del turno.
                        if (updated == null || String(updated.status || "").toUpperCase() === "VOID") {
                          await loadInitial(selectedKioskId || undefined);
                        }
                      }}
                    />
                  )}

                  {activeTab === "PROMOS" && Boolean(context?.admin) && (
                    <PosPromotionsTab
                      promoForm={promoForm}
                      onPromoFormChange={(patch) => setPromoForm((prev) => ({ ...prev, ...patch }))}
                      promotions={adminPromotions}
                      onSavePromotion={savePromotion}
                      onDeletePromotion={deletePromotion}
                      deletingPromotionId={deletingPromotionId}
                      kiosks={context.kiosks}
                      editingPromotionId={editingPromotionId}
                      onEditPromotion={editPromotion}
                      onCancelEdit={cancelPromotionEdit}
                      onApprovePromotion={approvePromotion}
                      onDraftPromotion={returnPromotionToDraft}
                      statusBusyId={promoStatusBusyId}
                      saving={promoSaving}
                    />
                  )}

                  <PosInvoiceEmailModal
                    isOpen={
                      felCertModalOpen
                      && isKioskSalePendingFel(pendingFelSale, selectedKioskId || context?.kioskId)
                    }
                    sale={pendingFelSale}
                    kioskLocationId={selectedKioskId || context?.kioskId}
                    onComplete={handleFelInvoiceComplete}
                    onClose={() => setFelCertModalOpen(false)}
                  />
                </>
              )}
            </CardBody>
          </Card>
        </Col>
      </Row>
    </div>
  );
}

export default KioskSales;
