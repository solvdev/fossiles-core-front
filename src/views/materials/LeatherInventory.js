import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import useLeatherByMaterials from "hooks/useLeatherByMaterials";
import { useSearchParams } from "react-router-dom";
import {
  Button, Card, CardBody, Table, Alert,
  Modal, ModalHeader, ModalBody, ModalFooter, FormGroup, Label, Input,
  Row, Col, Nav, NavItem, NavLink, Spinner,
  InputGroup, InputGroupAddon, InputGroupText,
} from "reactstrap";
import FilterableSelect from "components/distribution/FilterableSelect";
import {
  getLeatherControlOverview, getLeatherDeliveryOrders,
  createLeatherReception, createLeatherDelivery,
  updateLeatherMovement, cancelLeatherMovement,
  initializeLeatherInventory,
} from "services/leatherInventoryService";
import { getMaterials, updateMaterial } from "services/materialService";
import { getProducts } from "services/productService";
import { getSuppliers } from "services/supplierService";
import { getProductionOrderById } from "services/productionOrderService";
import { fmtMoney, fmtNumber, fmtDateEs } from "utils/financeFormat";
import LeatherStockPanel from "./leather/LeatherStockPanel";
import LeatherMovementsPanel from "./leather/LeatherMovementsPanel";
import LeatherKardexPanel from "./leather/LeatherKardexPanel";
import {
  PERIOD_PRESETS, presetRange, matchPreset, exportStockExcel, leatherPriceFor,
  UNIT_COST_LABEL, UNIT_COST_REQUIRED_MSG, isValidUnitCost, overviewStockValue, AVG_COST_NULL_HINT,
} from "./leather/leatherModel";
import "views/kiosks/finance/KioskFinance.css";
import "./leather/leatherControl.css";
import { showSuccess, showError } from "utils/notificationHelper";
import { formatDateGt, formatNowGt } from "utils/dateTimeHelper";
import { formatProductionOrderSelectLabel, formatProductionOrderCodeDate } from "utils/productionOrderDisplayHelper";

const formatNum = (n, dec = 2) =>
  n != null ? Number(n).toLocaleString("es-GT", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : "—";
const formatQ = (n) =>
  n != null ? "Q " + Number(n).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const TABS = [
  { key: "stock", label: "Existencias" },
  { key: "movements", label: "Movimientos" },
  { key: "kardex", label: "Kardex" },
];
const DEFAULT_RECEIVER_NAME = "DAVID FERNANDO GARCIA MORALES";
const RECEPTION_DEFAULTS_KEY = "fossiles.leatherReception.defaults";

const DELIVERY_ORDER_FAMILIES = [
  { key: "ALL", label: "Todas" },
  { key: "OPL", label: "OPL" },
  { key: "OPK", label: "OPK" },
  { key: "OPV", label: "OPV" },
  { key: "OPI", label: "OPI" },
  { key: "OPCK", label: "OPCK" },
  { key: "OPD", label: "OPD" },
  { key: "OPC", label: "OPC" },
];

function resolveDeliveryOrderFamily(order) {
  const ot = String(order?.orderType || "").trim().toUpperCase();
  if (ot === "VENTA_EN_LINEA") return "OPL";
  if (ot === "NORMAL") return "OPK";
  if (ot === "MARCAS" || ot === "OPV") return "OPV";
  if (ot === "INTERNA") return "OPI";
  if (ot === "CLIENTE_KIOSKO") return "OPCK";
  if (ot === "DISTRIBUTION") return "OPD";
  if (ot === "CINCHOS" || ot === "CINCHOS_FOSSILES" || ot === "CINCHOS_MARCAS") return "OPC";
  const code = String(order?.code || "").trim().toUpperCase();
  const dash = code.indexOf("-");
  return dash > 0 ? code.slice(0, dash) : (code || "OTRO");
}

function loadReceptionDefaults() {
  try {
    const raw = localStorage.getItem(RECEPTION_DEFAULTS_KEY);
    return raw ? JSON.parse(raw) || {} : {};
  } catch {
    return {};
  }
}

function saveReceptionDefaults(data) {
  try {
    localStorage.setItem(RECEPTION_DEFAULTS_KEY, JSON.stringify({
      supplierId: data.supplierId || "",
      deliveredBy: data.deliveredBy || "",
      receivedBy: data.receivedBy || "",
    }));
  } catch {
    /* ignore quota / private mode */
  }
}

function emptyReceptionForm() {
  const defaults = loadReceptionDefaults();
  return {
    movementDate: today(),
    supplierId: defaults.supplierId || "",
    purchaseDocument: "",
    deliveredBy: defaults.deliveredBy || DEFAULT_RECEIVER_NAME,
    receivedBy: defaults.receivedBy || "",
    observations: "",
  };
}

function LeatherInventory() {
  // Con la requisición encendida, el cuero de las tareas lo entrega Materiales; aquí queda el kardex.
  const { byMaterials: cueroPorMateriales } = useLeatherByMaterials();
  const [searchParams, setSearchParams] = useSearchParams();
  // ─── Estado global ─────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState("stock");
  const [period, setPeriod] = useState(() => presetRange("month"));
  const [overview, setOverview] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [movMaterial, setMovMaterial] = useState("");
  const [kardexMaterial, setKardexMaterial] = useState("");
  // Datos de apoyo: se piden solo al abrir un modal (antes se bajaban todas las OP, tareas y productos al entrar).
  const [materials, setMaterials] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [productionOrders, setProductionOrders] = useState([]);
  const [refsLoading, setRefsLoading] = useState(false);
  const [pendingPreselect, setPendingPreselect] = useState("");
  const [ordersLoading, setOrdersLoading] = useState(false);
  const refsPromise = useRef(null);
  const productsPromise = useRef(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // ─── Modal Recepción ──────────────────────────────────────────
  const [showReceptionModal, setShowReceptionModal] = useState(false);
  const [receptionForm, setReceptionForm] = useState(() => emptyReceptionForm());
  const [receptionDraft, setReceptionDraft] = useState({ materialId: "", quantity: "", unitCost: "" });
  const [receptionItems, setReceptionItems] = useState([]);
  const [savingReception, setSavingReception] = useState(false);
  const [receptionError, setReceptionError] = useState("");
  const receptionQtyRef = useRef(null);

  // ─── Modal Entrega ─────────────────────────────────────────────
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const [autoDeliveryPrefillDone, setAutoDeliveryPrefillDone] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState("WITH_PO");
  const [deliveryForm, setDeliveryForm] = useState({
    movementDate: today(),
    productionOrderId: "", deliveredBy: DEFAULT_RECEIVER_NAME, receivedBy: "", observations: "",
  });
  // Cada fila: { itemIdx, productName, colorName, quantity, leatherConsumption, leatherTotal, materialId, adjustedQty }
  const [deliveryItems, setDeliveryItems] = useState([]);
  const [deliveryBatchMaterialId, setDeliveryBatchMaterialId] = useState("");
  const [deliveryBatchMaterialSearch, setDeliveryBatchMaterialSearch] = useState("");
  const [deliveryRowMaterialSearch, setDeliveryRowMaterialSearch] = useState({});
  const [deliveryRowProductSearch, setDeliveryRowProductSearch] = useState({});
  const [deliveryOrderFamily, setDeliveryOrderFamily] = useState("ALL");
  const [savingDelivery, setSavingDelivery] = useState(false);

  // ─── Modal Editar ───────────────────────────────────────────────
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({
    id: null, movementDate: "", deliveredBy: "", receivedBy: "",
    observations: "", purchaseDocument: "", supplierId: "",
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [movementActionError, setMovementActionError] = useState("");

  // ─── Modal Anular ──────────────────────────────────────────────
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [savingCancel, setSavingCancel] = useState(false);

  // ─── Inicializar inventario ──────────────────────────────────
  const [initializing, setInitializing] = useState(false);
  const [showInitModal, setShowInitModal] = useState(false);

  // ─── Cueros: filtrar materiales que son tipo "cuero" ──────────
  const leatherMaterials = useMemo(() => {
    return materials.filter(m => {
      const n = (m.name || "").toLowerCase();
      const s = (m.sku || "").toLowerCase();
      return n.includes("cuero") || n.includes("piel") || n.includes("leather")
        || s.includes("cue") || s.includes("piel");
    });
  }, [materials]);

  // Si no se encuentran materiales con esos filtros, mostrar todos
  const materialOptions = leatherMaterials.length > 0 ? leatherMaterials : materials;

  const leatherOptionLabel = useCallback((m) => `${m.name || ""} (${m.sku || "-"})`, []);

  const resolveMaterialBySearch = useCallback((text) => {
    const normalized = String(text || "").trim().toLowerCase();
    if (!normalized) return null;
    return (
      materialOptions.find((m) => leatherOptionLabel(m).toLowerCase() === normalized) ||
      materialOptions.find((m) => String(m.id) === normalized) ||
      null
    );
  }, [materialOptions, leatherOptionLabel]);

  const overviewRows = useMemo(() => overview?.rows || [], [overview]);
  const price = overview?.price;

  const inventory = useMemo(
    () => overviewRows.map((r) => ({ materialId: Number(r.materialId), quantityAvailable: Number(r.stockFt2 || 0) })),
    [overviewRows]
  );

  const lastUnitCostByMaterial = useMemo(() => {
    const map = {};
    overviewRows.forEach((r) => {
      if (r.lastUnitCost != null) map[Number(r.materialId)] = Number(r.lastUnitCost);
    });
    return map;
  }, [overviewRows]);

  const supplierSelectOptions = useMemo(
    () => (suppliers || []).map((s) => ({
      value: String(s.id),
      label: s.name,
      searchText: `${s.name || ""} ${s.nit || ""} ${s.code || ""}`,
    })),
    [suppliers]
  );

  const topUsedLeatherOptions = useMemo(() => {
    return [...overviewRows]
      .filter((r) => Number(r.deliveredFt2) > 0)
      .sort((a, b) => Number(b.deliveredFt2) - Number(a.deliveredFt2))
      .slice(0, 5)
      .map((r) => materialOptions.find((m) => Number(m.id) === Number(r.materialId)))
      .filter(Boolean);
  }, [overviewRows, materialOptions]);

  const primaryLeatherOptions = useMemo(() => {
    return (materialOptions || []).filter((m) => Boolean(m.isPrimaryLeather));
  }, [materialOptions]);

  const primaryLeatherIds = useMemo(() => {
    return primaryLeatherOptions.map((m) => Number(m.id));
  }, [primaryLeatherOptions]);

  const quickLeatherOptions = useMemo(() => {
    const merged = [...primaryLeatherOptions, ...topUsedLeatherOptions];
    const dedup = [];
    const seen = new Set();
    merged.forEach((m) => {
      const id = Number(m.id);
      if (!id || seen.has(id)) return;
      seen.add(id);
      dedup.push(m);
    });
    return dedup;
  }, [primaryLeatherOptions, topUsedLeatherOptions]);

  // ─── Carga: resumen valorizado del periodo ───────────────────────
  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setOverview(await getLeatherControlOverview(period));
    } catch (err) {
      setError(err.message || "Error al cargar datos");
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => { loadAll(); }, [loadAll]);

  /** Recarga resumen, movimientos y kardex después de guardar algo. */
  const refreshAll = useCallback(() => {
    setReloadKey((k) => k + 1);
    loadAll();
  }, [loadAll]);

  /** Materiales y proveedores (para recepción, entrega, edición y cueros principales). */
  const ensureRefs = useCallback(async (force = false) => {
    if (force) refsPromise.current = null;
    if (!refsPromise.current) {
      setRefsLoading(true);
      refsPromise.current = Promise.all([getMaterials(), getSuppliers()])
        .then(([mats, sups]) => {
          setMaterials(mats || []);
          setSuppliers(sups || []);
          return mats || [];
        })
        .catch((err) => {
          refsPromise.current = null;
          showError(err.message || "No se pudieron cargar los materiales");
          return [];
        })
        .finally(() => setRefsLoading(false));
    }
    return refsPromise.current;
  }, []);

  /** OPs que esperan cuero: ya filtradas y armadas en el servidor. */
  const loadDeliveryOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const orders = await getLeatherDeliveryOrders();
      setProductionOrders(orders || []);
      return orders || [];
    } catch (err) {
      showError(err.message);
      return [];
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  /** Productos: solo para la entrega sin OP. */
  const ensureProducts = useCallback(() => {
    if (!productsPromise.current) {
      productsPromise.current = getProducts()
        .then((prods) => {
          setProducts(prods || []);
          return prods || [];
        })
        .catch((err) => {
          productsPromise.current = null;
          showError(err.message || "No se pudieron cargar los productos");
          return [];
        });
    }
    return productsPromise.current;
  }, []);

  const openDeliveryModal = useCallback(() => {
    setDeliveryMode("WITH_PO");
    setDeliveryBatchMaterialSearch("");
    setDeliveryRowMaterialSearch({});
    setDeliveryRowProductSearch({});
    setShowDeliveryModal(true);
    ensureRefs();
    return loadDeliveryOrders();
  }, [ensureRefs, loadDeliveryOrders]);

  // ─── Guardar Recepción ─────────────────────────────────────────
  const resetReceptionModal = () => {
    setReceptionForm(emptyReceptionForm());
    setReceptionDraft({ materialId: "", quantity: "", unitCost: "" });
    setReceptionItems([]);
    setReceptionError("");
  };

  const selectReceptionLeather = (materialId) => {
    const id = materialId ? String(materialId) : "";
    const last = id ? lastUnitCostByMaterial[Number(id)] : null;
    setReceptionDraft((p) => ({
      ...p,
      materialId: id,
      unitCost: last != null && Number.isFinite(last) ? String(last) : "",
    }));
    setTimeout(() => receptionQtyRef.current?.focus(), 50);
  };

  const addReceptionItem = () => {
    const materialId = Number(receptionDraft.materialId);
    const quantity = Number(receptionDraft.quantity);
    if (!materialId || !quantity || quantity <= 0) {
      showError("Seleccione cuero y cantidad válida para agregar.");
      return;
    }
    if (!isValidUnitCost(receptionDraft.unitCost)) {
      showError(UNIT_COST_REQUIRED_MSG);
      setReceptionError(UNIT_COST_REQUIRED_MSG);
      return;
    }
    setReceptionError("");
    const normalizedCost = Number(receptionDraft.unitCost);

    setReceptionItems((prev) => {
      const sameIdx = prev.findIndex((it) => Number(it.materialId) === materialId && Number(it.unitCost) === Number(normalizedCost));
      if (sameIdx >= 0) {
        return prev.map((it, i) => (
          i === sameIdx ? { ...it, quantity: Number(it.quantity) + quantity } : it
        ));
      }
      return [...prev, { materialId, quantity, unitCost: normalizedCost }];
    });
    setReceptionDraft((p) => ({ ...p, quantity: "" }));
    setTimeout(() => receptionQtyRef.current?.focus(), 30);
  };

  const removeReceptionItem = (idx) => {
    setReceptionItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateReceptionItem = (idx, patch) => {
    setReceptionItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const openReceptionModal = useCallback((materialId) => {
    setReceptionForm(emptyReceptionForm());
    setReceptionItems([]);
    setReceptionError("");
    if (materialId) {
      const last = lastUnitCostByMaterial[Number(materialId)];
      setReceptionDraft({
        materialId: String(materialId),
        quantity: "",
        unitCost: last != null && Number.isFinite(last) ? String(last) : "",
      });
    } else {
      setReceptionDraft({ materialId: "", quantity: "", unitCost: "" });
    }
    setShowReceptionModal(true);
    ensureRefs();
  }, [lastUnitCostByMaterial, ensureRefs]);

  const togglePrimaryLeather = async (materialId) => {
    const id = Number(materialId);
    if (!id) return;
    const loaded = await ensureRefs();
    const material = (loaded || []).find((m) => Number(m.id) === id);
    if (!material) {
      showError("No se encontró el material de este cuero.");
      return;
    }

    const nextPrimary = !Boolean(material.isPrimaryLeather);
    const purchaseUomId = material.purchaseUomId || material.uomId;
    const manufacturingUomId = material.manufacturingUomId || material.uomId;
    if (!purchaseUomId || !manufacturingUomId) {
      showError("Este material no tiene UOM configurada para poder guardarlo como principal.");
      return;
    }

    const payload = {
      sku: material.sku,
      name: material.name,
      purchaseUomId,
      purchaseQuantity: material.purchaseQuantity,
      purchasePrice: material.purchasePrice,
      manufacturingUomId,
      uomId: material.uomId,
      quantity: material.quantity,
      cost: material.cost,
      min: material.min,
      max: material.max,
      deliveryDays: material.deliveryDays,
      materialColorId: material.materialColorId,
      supplierId: material.supplierId,
      description: material.description,
      status: material.status,
      lossPercentage: material.lossPercentage,
      imageUrl: material.imageUrl,
      isPrimaryLeather: nextPrimary,
    };

    try {
      await updateMaterial(id, payload);
      showSuccess(nextPrimary ? "Cuero marcado como principal" : "Cuero removido de principales");
      ensureRefs(true);
      await loadAll();
    } catch (err) {
      showError(err.message || "No se pudo actualizar el cuero principal");
    }
  };

  const handleSaveReception = async () => {
    if (receptionItems.length === 0) {
      showError("Agregue al menos un cuero para registrar la recepción.");
      return;
    }
    if (receptionItems.some((it) => !isValidUnitCost(it.unitCost))) {
      showError(UNIT_COST_REQUIRED_MSG);
      setReceptionError(UNIT_COST_REQUIRED_MSG);
      return;
    }
    if (!receptionForm.deliveredBy || !receptionForm.deliveredBy.trim()) {
      showError("Complete el campo 'Entregado por'.");
      return;
    }
    if (!receptionForm.receivedBy || !receptionForm.receivedBy.trim()) {
      showError("Complete el campo 'Recibido por'.");
      return;
    }

    setSavingReception(true);
    setReceptionError("");
    try {
      const savedMovements = [];
      for (const item of receptionItems) {
        const saved = await createLeatherReception({
          materialId: Number(item.materialId),
          quantity: Number(item.quantity),
          unitCost: Number(item.unitCost),
          movementDate: receptionForm.movementDate,
          supplierId: receptionForm.supplierId ? Number(receptionForm.supplierId) : null,
          purchaseDocument: receptionForm.purchaseDocument || null,
          deliveredBy: receptionForm.deliveredBy.trim(),
          receivedBy: receptionForm.receivedBy.trim(),
          observations: receptionForm.observations || null,
        });
        savedMovements.push(saved);
      }

      saveReceptionDefaults(receptionForm);
      const supplierName = suppliers.find((s) => String(s.id) === String(receptionForm.supplierId))?.name
        || savedMovements[0]?.supplierName
        || "";
      printReceptionReceipt({
        movementDate: receptionForm.movementDate,
        supplierName,
        purchaseDocument: receptionForm.purchaseDocument,
        deliveredBy: receptionForm.deliveredBy.trim(),
        receivedBy: receptionForm.receivedBy.trim(),
        observations: receptionForm.observations,
        items: savedMovements.map((saved) => ({
          id: saved.id,
          materialName: materialOptions.find((m) => Number(m.id) === Number(saved.materialId))?.name || saved.materialName,
          quantity: saved.quantity,
          unitCost: saved.unitCost,
          balanceAfter: saved.balanceAfter,
        })),
      });
      showSuccess(`Recepción registrada correctamente (${savedMovements.length} tipo${savedMovements.length > 1 ? "s" : ""} de cuero).`);
      setShowReceptionModal(false);
      resetReceptionModal();
      refreshAll();
    } catch (err) {
      const msg = err.message || "Error al registrar recepción de cuero";
      setReceptionError(msg);
      showError(msg);
    } finally {
      setSavingReception(false);
    }
  };

  // ─── Guardar Entrega (múltiples por tipo de cuero) ─────────────
  const handleSaveDelivery = async () => {
    // Validaciones
    const itemsToDeliver = deliveryItems.filter(it => it.enabled !== false && it.materialId && Number(it.adjustedQty) > 0);
    if (itemsToDeliver.length === 0) {
      showError("Seleccione al menos un tipo de cuero y cantidad para entregar.");
      return;
    }
    if (deliveryMode === "WITH_PO" && !deliveryForm.productionOrderId) {
      showError("Seleccione una orden de producción.");
      return;
    }
    if (deliveryMode === "WITHOUT_PO") {
      const invalid = itemsToDeliver.some((it) => !it.productId || Number(it.quantity || 0) <= 0);
      if (invalid) {
        showError("En entrega sin OP debe seleccionar producto y cantidad de productos en cada fila.");
        return;
      }
    }
    if (!deliveryForm.deliveredBy || !deliveryForm.receivedBy) {
      showError("Complete los campos de Entregado por y Recibido por.");
      return;
    }

    const getProductQtyToDeliver = (it) => {
      const qty = Number(it.deliveryProductQty ?? it.quantity ?? 0);
      return Number.isFinite(qty) ? qty : 0;
    };

    // Agrupar por materialId: sumar cantidades del mismo tipo de cuero
    const grouped = {};
    itemsToDeliver.forEach(it => {
      const mid = String(it.materialId);
      if (!grouped[mid]) grouped[mid] = { materialId: Number(mid), quantity: 0 };
      grouped[mid].quantity += Number(it.adjustedQty) || 0;
    });
    const deliveries = Object.values(grouped);

    setSavingDelivery(true);
    try {
      for (const del of deliveries) {
        const deliveryProducts = itemsToDeliver
          .filter((it) => Number(it.materialId) === Number(del.materialId))
          .map((it) => ({
            productId: it.productId ? Number(it.productId) : null,
            productCode: it.productCode || null,
            productName: it.productName || null,
            productQuantity: getProductQtyToDeliver(it),
            leatherQuantity: Number(it.adjustedQty || 0),
          }))
          .filter((it) => it.productId && it.productQuantity > 0 && it.leatherQuantity > 0);

        await createLeatherDelivery({
          materialId: del.materialId,
          quantity: Math.round(del.quantity * 100) / 100,
          movementDate: deliveryForm.movementDate,
          productionOrderId: deliveryMode === "WITH_PO" ? Number(deliveryForm.productionOrderId) : null,
          deliveredBy: deliveryForm.deliveredBy,
          receivedBy: deliveryForm.receivedBy,
          observations: deliveryForm.observations || null,
          deliveryProducts,
        });
      }
      showSuccess(`Entrega de cuero registrada correctamente (${deliveries.length} tipo${deliveries.length > 1 ? "s" : ""} de cuero).`);

      // Imprimir comprobante con el detalle completo
      const order = deliveryMode === "WITH_PO"
        ? productionOrders.find(o => String(o.id) === deliveryForm.productionOrderId)
        : null;
      printDeliveryReceiptMulti(deliveryItems.filter(it => it.materialId && Number(it.adjustedQty) > 0), deliveryForm, order);

      setShowDeliveryModal(false);
      setDeliveryMode("WITH_PO");
      setDeliveryForm({ movementDate: today(), productionOrderId: "", deliveredBy: DEFAULT_RECEIVER_NAME, receivedBy: "", observations: "" });
      setDeliveryBatchMaterialId("");
      setDeliveryBatchMaterialSearch("");
      setDeliveryRowMaterialSearch({});
      setDeliveryRowProductSearch({});
      setDeliveryOrderFamily("ALL");
      setDeliveryItems([]);
      refreshAll();
    } catch (err) {
      showError(err.message);
    } finally {
      setSavingDelivery(false);
    }
  };

  // ─── Cuando se selecciona OP, poblar deliveryItems ──────────────
  const handleSelectDeliveryOrder = useCallback((orderId) => {
    setDeliveryForm(p => ({ ...p, productionOrderId: orderId }));
    setDeliveryRowMaterialSearch({});
    setDeliveryRowProductSearch({});
    const order = productionOrders.find(o => String(o.id) === orderId);
    if (order && order.items && order.items.length > 0) {
      setDeliveryItems(order.items.map((it, idx) => ({
        itemIdx: idx,
        enabled: true,
        productId: it.productId || "",
        productCode: it.productCode || "",
        productName: it.productName || it.productCode || "—",
        colorName: it.colorName || "—",
        quantity: it.quantity || 0,
        deliveryProductQty: it.quantity || 0,
        leatherConsumption: Number(it.leatherConsumption) || 0,
        leatherTotal: Number(it.leatherTotal) || 0,
        observations: it.observations || "",
        materialId: "", // El usuario elige el tipo de cuero
        adjustedQty: it.leatherTotal != null ? Number(it.leatherTotal).toFixed(2) : "",
      })));
    } else {
      setDeliveryItems([]);
    }
  }, [productionOrders]);

  useEffect(() => {
    if (autoDeliveryPrefillDone) return;
    if (searchParams.get("openDelivery") !== "1") return;
    setAutoDeliveryPrefillDone(true);
    const preselectedOrderId = searchParams.get("productionOrderId");
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("openDelivery");
    nextParams.delete("productionOrderId");
    setSearchParams(nextParams, { replace: true });
    openDeliveryModal().then((orders) => {
      if (preselectedOrderId && orders.some((o) => String(o.id) === String(preselectedOrderId))) {
        setPendingPreselect(String(preselectedOrderId));
      }
    });
  }, [autoDeliveryPrefillDone, searchParams, setSearchParams, openDeliveryModal]);

  // La OP pedida por URL se elige cuando la lista ya está en el estado.
  useEffect(() => {
    if (!pendingPreselect) return;
    if (!productionOrders.some((o) => String(o.id) === pendingPreselect)) return;
    handleSelectDeliveryOrder(pendingPreselect);
    setPendingPreselect("");
  }, [pendingPreselect, productionOrders, handleSelectDeliveryOrder]);

  const addManualDeliveryItem = () => {
    setDeliveryItems((prev) => {
      const next = [
        ...prev,
        {
          itemIdx: prev.length,
          enabled: true,
          productId: "",
          productCode: "",
          productName: "",
          colorName: "—",
          quantity: "",
          deliveryProductQty: "",
          leatherConsumption: 0,
          leatherTotal: 0,
          materialId: "",
          adjustedQty: "",
        },
      ];
      setDeliveryRowMaterialSearch((searchPrev) => ({
        ...searchPrev,
        [next.length - 1]: "",
      }));
      setDeliveryRowProductSearch((searchPrev) => ({
        ...searchPrev,
        [next.length - 1]: "",
      }));
      return next;
    });
  };

  const removeManualDeliveryItem = (idx) => {
    setDeliveryItems((prev) => prev.filter((_, i) => i !== idx));
    setDeliveryRowMaterialSearch((prev) => {
      const next = {};
      Object.keys(prev).forEach((key) => {
        const index = Number(key);
        if (index < idx) next[index] = prev[key];
        if (index > idx) next[index - 1] = prev[key];
      });
      return next;
    });
    setDeliveryRowProductSearch((prev) => {
      const next = {};
      Object.keys(prev).forEach((key) => {
        const index = Number(key);
        if (index < idx) next[index] = prev[key];
        if (index > idx) next[index - 1] = prev[key];
      });
      return next;
    });
  };

  const updateDeliveryItem = (idx, field, value) => {
    setDeliveryItems(prev => prev.map((it, i) => {
      if (i !== idx) return it;
      const next = { ...it, [field]: value };

      if (field === "productId") {
        const selected = activeProductOptions.find((p) => String(p.id) === String(value));
        const productQty = Number(next.quantity || 0);
        const consumption = Number(selected?.leatherConsumption || 0);
        next.productCode = selected?.code || "";
        next.productName = selected?.name || "";
        next.leatherConsumption = consumption || 0;
        if (productQty > 0 && consumption > 0) {
          next.adjustedQty = (productQty * consumption).toFixed(2);
        }
      }

      if (field === "quantity") {
        const productQty = Number(value || 0);
        const consumption = Number(next.leatherConsumption || 0);
        next.deliveryProductQty = value;
        if (productQty > 0 && consumption > 0) {
          next.adjustedQty = (productQty * consumption).toFixed(2);
        }
      }
      if (field === "deliveryProductQty") {
        const productQty = Number(value || 0);
        const maxQty = Number(next.quantity || 0);
        const clampedQty = maxQty > 0 ? Math.min(Math.max(productQty, 0), maxQty) : Math.max(productQty, 0);
        next.deliveryProductQty = clampedQty;
        const consumption = Number(next.leatherConsumption || 0);
        next.adjustedQty = clampedQty > 0 && consumption > 0 ? (clampedQty * consumption).toFixed(2) : "";
      }
      return next;
    }));
  };

  const applyDeliveryMaterialToAll = () => {
    if (!deliveryBatchMaterialId) {
      showError("Seleccione un tipo de cuero para aplicar a todos.");
      return;
    }
    setDeliveryItems(prev => prev.map(it => ({ ...it, materialId: String(deliveryBatchMaterialId) })));
    const selectedMaterial = materialOptions.find((m) => String(m.id) === String(deliveryBatchMaterialId));
    const label = selectedMaterial ? leatherOptionLabel(selectedMaterial) : "";
    setDeliveryRowMaterialSearch((prev) => {
      const next = { ...prev };
      deliveryItems.forEach((_, idx) => {
        next[idx] = label;
      });
      return next;
    });
    showSuccess("Tipo de cuero aplicado a todos los artículos.");
  };

  // ─── Imprimir comprobante de entrega ─────────────────────────────
  const printDeliveryReceipt = (movement, order) => {
    const fmtDate = (d) => {
      if (!d) return "—";
      try { return formatDateGt(d, { year: "numeric", month: "long", day: "numeric" }); }
      catch { return d; }
    };
    const fmtN = (n) => n != null ? Number(n).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";

    // Detalle de artículos de la OP (si disponible)
    let itemsHtml = "";
    let totalLeather = 0;
    if (order && order.items && order.items.length > 0) {
      const rows = order.items.map((it, idx) => {
        const lt = Number(it.leatherTotal) || 0;
        totalLeather += lt;
        return `<tr>
          <td style="border:1px solid #ccc;padding:6px 8px;">${idx + 1}</td>
          <td style="border:1px solid #ccc;padding:6px 8px;">${it.productName || it.productCode || "—"}</td>
          <td style="border:1px solid #ccc;padding:6px 8px;">${it.colorName || "—"}</td>
          <td style="border:1px solid #ccc;padding:6px 8px;text-align:center;">${it.quantity || 0}</td>
          <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;">${it.leatherConsumption != null ? fmtN(it.leatherConsumption) : "—"}</td>
          <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;font-weight:600;">${lt ? fmtN(lt) : "—"}</td>
        </tr>`;
      }).join("");
      itemsHtml = `
        <h3 style="margin:20px 0 8px;font-size:14px;">Artículos de la Orden de Producción</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead>
            <tr style="background:#f0f0f0;">
              <th style="border:1px solid #ccc;padding:6px 8px;width:30px;">#</th>
              <th style="border:1px solid #ccc;padding:6px 8px;">Producto</th>
              <th style="border:1px solid #ccc;padding:6px 8px;">Color</th>
              <th style="border:1px solid #ccc;padding:6px 8px;text-align:center;width:60px;">Cant.</th>
              <th style="border:1px solid #ccc;padding:6px 8px;text-align:right;width:100px;">Cuero/ud (ft²)</th>
              <th style="border:1px solid #ccc;padding:6px 8px;text-align:right;width:100px;">Total (ft²)</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr style="background:#e8f5e9;font-weight:700;">
              <td colspan="5" style="border:1px solid #ccc;padding:6px 8px;text-align:right;">Total cuero requerido:</td>
              <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;">${fmtN(totalLeather)} ft²</td>
            </tr>
          </tfoot>
        </table>`;
    }

    const html = `<!DOCTYPE html><html><head>
      <title>Entrega de Cuero #${movement.id || ""}</title>
      <style>
        @media print { @page { margin: 1.2cm; } body { margin:0; } }
        body { font-family: Arial, Helvetica, sans-serif; padding: 20px; color: #222; font-size: 13px; }
        .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 12px; margin-bottom: 18px; }
        .header h1 { margin: 0; font-size: 20px; }
        .header p { margin: 4px 0 0; color: #555; font-size: 12px; }
        .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin-bottom: 16px; }
        .info-grid .item { display: flex; gap: 6px; }
        .info-grid .label { font-weight: 700; white-space: nowrap; }
        .highlight { background: #e3f2fd; border: 1px solid #90caf9; border-radius: 6px; padding: 10px 14px; margin: 14px 0; text-align: center; }
        .highlight .big { font-size: 22px; font-weight: 800; }
        .signatures { display: flex; justify-content: space-between; margin-top: 50px; }
        .sig-box { width: 40%; text-align: center; }
        .sig-line { border-top: 1px solid #333; margin-top: 50px; padding-top: 6px; font-size: 12px; }
        .footer { margin-top: 30px; text-align: center; font-size: 11px; color: #888; border-top: 1px solid #ddd; padding-top: 10px; }
      </style>
    </head><body>
      <div class="header">
        <h1>Comprobante de Entrega de Cuero</h1>
        <p>Entrega #${movement.id || "—"} · ${fmtDate(movement.movementDate)}</p>
      </div>

      <div class="info-grid">
        <div class="item"><span class="label">Tipo de Cuero:</span> ${movement.materialName || "—"}</div>
        <div class="item"><span class="label">Orden de Producción:</span> ${formatProductionOrderCodeDate(order) || movement.productionOrderCode || "—"}</div>
        <div class="item"><span class="label">Entregado por:</span> ${movement.deliveredBy || "—"}</div>
        <div class="item"><span class="label">Recibido por:</span> ${movement.receivedBy || "—"}</div>
        ${order?.customerName ? `<div class="item"><span class="label">Cliente:</span> ${order.customerName}</div>` : ""}
        ${movement.observations ? `<div class="item" style="grid-column:span 2;"><span class="label">Observaciones:</span> ${movement.observations}</div>` : ""}
      </div>

      <div class="highlight">
        <div>Cantidad de cuero entregado</div>
        <div class="big">${fmtN(movement.quantity)} ft²</div>
        ${movement.balanceAfter != null ? `<div style="font-size:11px;color:#555;margin-top:4px;">Saldo después de entrega: ${fmtN(movement.balanceAfter)} ft²</div>` : ""}
      </div>

      ${itemsHtml}

      <div class="signatures">
        <div class="sig-box">
          <div class="sig-line"><strong>Entregó</strong><br/>${movement.deliveredBy || ""}</div>
        </div>
        <div class="sig-box">
          <div class="sig-line"><strong>Recibió</strong><br/>${movement.receivedBy || ""}</div>
        </div>
      </div>

      <div class="footer">
        Documento generado el ${formatNowGt()} · Fossiles Core
      </div>
    </body></html>`;

    const w = window.open("", "_blank");
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  // ─── Imprimir comprobante de entrega múltiple (desde modal) ─────
  const printDeliveryReceiptMulti = (items, form, order) => {
    const fmtDate = (d) => {
      if (!d) return "—";
      try { return formatDateGt(d, { year: "numeric", month: "long", day: "numeric" }); }
      catch { return d; }
    };
    const fmtN = (n) => n != null ? Number(n).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";

    let totalQty = 0;
    const rows = items.map((it, idx) => {
      const qty = Number(it.adjustedQty) || 0;
      totalQty += qty;
      const matObj = materialOptions.find(m => String(m.id) === String(it.materialId));
      return `<tr>
        <td style="border:1px solid #ccc;padding:6px 8px;">${idx + 1}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;">${it.productName || "—"}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;">${it.colorName || "—"}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;text-align:center;">${it.quantity || 0}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;">${matObj ? matObj.name : "—"}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;">${it.leatherConsumption ? fmtN(it.leatherConsumption) : "—"}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;font-weight:600;">${fmtN(qty)}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;font-style:italic;color:#555;">${it.observations || ""}</td>
      </tr>`;
    }).join("");

    // Resumen por tipo de cuero
    const grouped = {};
    items.forEach(it => {
      const mid = String(it.materialId);
      const matObj = materialOptions.find(m => String(m.id) === mid);
      const name = matObj ? matObj.name : "—";
      if (!grouped[mid]) grouped[mid] = { name, qty: 0 };
      grouped[mid].qty += Number(it.adjustedQty) || 0;
    });
    const summaryRows = Object.values(grouped).map(g =>
      `<tr><td style="border:1px solid #ccc;padding:6px 8px;font-weight:600;">${g.name}</td>
       <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;font-weight:700;">${fmtN(g.qty)} ft²</td></tr>`
    ).join("");

    const html = `<!DOCTYPE html><html><head>
      <title>Entrega de Cuero — ${formatProductionOrderCodeDate(order) || order?.code || "Sin OP"}</title>
      <style>
        @media print { @page { margin: 1.2cm; } body { margin:0; } }
        body { font-family: Arial, Helvetica, sans-serif; padding: 20px; color: #222; font-size: 13px; }
        .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 12px; margin-bottom: 18px; }
        .header h1 { margin: 0; font-size: 20px; }
        .header p { margin: 4px 0 0; color: #555; font-size: 12px; }
        .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin-bottom: 16px; }
        .info-grid .item { display: flex; gap: 6px; }
        .info-grid .label { font-weight: 700; white-space: nowrap; }
        .highlight { background: #e3f2fd; border: 1px solid #90caf9; border-radius: 6px; padding: 10px 14px; margin: 14px 0; text-align: center; }
        .highlight .big { font-size: 22px; font-weight: 800; }
        .signatures { display: flex; justify-content: space-between; margin-top: 50px; }
        .sig-box { width: 40%; text-align: center; }
        .sig-line { border-top: 1px solid #333; margin-top: 50px; padding-top: 6px; font-size: 12px; }
        .footer { margin-top: 30px; text-align: center; font-size: 11px; color: #888; border-top: 1px solid #ddd; padding-top: 10px; }
      </style>
    </head><body>
      <div class="header">
        <h1>Comprobante de Entrega de Cuero</h1>
        <p>${order ? `Orden: ${formatProductionOrderCodeDate(order)}` : "Entrega sin orden de producción"} · ${fmtDate(form.movementDate)}</p>
      </div>

      <div class="info-grid">
        <div class="item"><span class="label">Orden de Producción:</span> ${formatProductionOrderCodeDate(order) || order?.code || "Sin OP"}</div>
        ${order?.customerName ? `<div class="item"><span class="label">Cliente:</span> ${order.customerName}</div>` : ""}
        <div class="item"><span class="label">Entregado por:</span> ${form.deliveredBy || "—"}</div>
        <div class="item"><span class="label">Recibido por:</span> ${form.receivedBy || "—"}</div>
        ${form.observations ? `<div class="item" style="grid-column:span 2;"><span class="label">Observaciones:</span> ${form.observations}</div>` : ""}
      </div>

      <h3 style="margin:16px 0 8px;font-size:14px;">Detalle de Entrega por Artículo</h3>
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead>
          <tr style="background:#f0f0f0;">
            <th style="border:1px solid #ccc;padding:6px 8px;width:30px;">#</th>
            <th style="border:1px solid #ccc;padding:6px 8px;">Producto</th>
            <th style="border:1px solid #ccc;padding:6px 8px;">Color</th>
            <th style="border:1px solid #ccc;padding:6px 8px;text-align:center;width:50px;">Cant.</th>
            <th style="border:1px solid #ccc;padding:6px 8px;">Tipo de Cuero</th>
            <th style="border:1px solid #ccc;padding:6px 8px;text-align:right;width:90px;">Cuero/ud</th>
            <th style="border:1px solid #ccc;padding:6px 8px;text-align:right;width:90px;">Total (ft²)</th>
            <th style="border:1px solid #ccc;padding:6px 8px;">Observaciones</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
        <tfoot>
          <tr style="background:#e8f5e9;font-weight:700;">
            <td colspan="7" style="border:1px solid #ccc;padding:6px 8px;text-align:right;">Total cuero entregado:</td>
            <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;">${fmtN(totalQty)} ft²</td>
          </tr>
        </tfoot>
      </table>

      ${Object.keys(grouped).length > 1 ? `
        <h3 style="margin:16px 0 8px;font-size:14px;">Resumen por Tipo de Cuero</h3>
        <table style="width:50%;border-collapse:collapse;font-size:12px;">
          <thead><tr style="background:#f0f0f0;">
            <th style="border:1px solid #ccc;padding:6px 8px;">Tipo de Cuero</th>
            <th style="border:1px solid #ccc;padding:6px 8px;text-align:right;">Cantidad</th>
          </tr></thead>
          <tbody>${summaryRows}</tbody>
        </table>` : ""}

      <div class="signatures">
        <div class="sig-box">
          <div class="sig-line"><strong>Entregó</strong><br/>${form.deliveredBy || ""}</div>
        </div>
        <div class="sig-box">
          <div class="sig-line"><strong>Recibió</strong><br/>${form.receivedBy || ""}</div>
        </div>
      </div>

      <div class="footer">
        Documento generado el ${formatNowGt()} · Fossiles Core
      </div>
    </body></html>`;

    const w = window.open("", "_blank");
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  // ─── Imprimir comprobante de recepción ───────────────────────────
  const printReceptionReceipt = (movement) => {
    const fmtDate = (d) => {
      if (!d) return "—";
      try { return formatDateGt(d, { year: "numeric", month: "long", day: "numeric" }); }
      catch { return d; }
    };
    const fmtN = (n) => n != null ? Number(n).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
    const fmtQ = (n) => n != null ? "Q " + fmtN(n) : "—";

    const items = Array.isArray(movement.items) && movement.items.length
      ? movement.items
      : [{
          id: movement.id,
          materialName: movement.materialName,
          quantity: movement.quantity,
          unitCost: movement.unitCost,
          balanceAfter: movement.balanceAfter,
        }];
    const totalQty = items.reduce((s, it) => s + Number(it.quantity || 0), 0);
    const totalCost = items.reduce((s, it) => {
      if (it.unitCost == null || it.quantity == null) return s;
      return s + Number(it.quantity) * Number(it.unitCost);
    }, 0);
    const hasCost = items.some((it) => it.unitCost != null);
    const titleId = items.length === 1 && items[0].id ? `#${items[0].id}` : `(${items.length} cueros)`;
    const rows = items.map((it) => `
      <tr>
        <td style="border:1px solid #ccc;padding:6px 8px;">${it.materialName || "—"}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;">${fmtN(it.quantity)}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;">${it.unitCost != null ? fmtQ(it.unitCost) : "—"}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;">${it.unitCost != null ? fmtQ(Number(it.quantity || 0) * Number(it.unitCost)) : "—"}</td>
        <td style="border:1px solid #ccc;padding:6px 8px;text-align:right;">${it.balanceAfter != null ? fmtN(it.balanceAfter) : "—"}</td>
      </tr>`).join("");

    const html = `<!DOCTYPE html><html><head>
      <title>Recepción de Cuero ${titleId}</title>
      <style>
        @media print { @page { margin: 1.2cm; } body { margin:0; } }
        body { font-family: Arial, Helvetica, sans-serif; padding: 20px; color: #222; font-size: 13px; }
        .header { text-align: center; border-bottom: 2px solid #333; padding-bottom: 12px; margin-bottom: 18px; }
        .header h1 { margin: 0; font-size: 20px; }
        .header p { margin: 4px 0 0; color: #555; font-size: 12px; }
        .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin-bottom: 16px; }
        .info-grid .item { display: flex; gap: 6px; }
        .info-grid .label { font-weight: 700; white-space: nowrap; }
        .highlight { background: #e8f5e9; border: 1px solid #a5d6a7; border-radius: 6px; padding: 10px 14px; margin: 14px 0; text-align: center; }
        .highlight .big { font-size: 22px; font-weight: 800; }
        table.items { width: 100%; border-collapse: collapse; font-size: 12px; margin: 12px 0; }
        table.items th { background: #f0f0f0; border: 1px solid #ccc; padding: 6px 8px; text-align: left; }
        .signatures { display: flex; justify-content: space-between; margin-top: 50px; }
        .sig-box { width: 40%; text-align: center; }
        .sig-line { border-top: 1px solid #333; margin-top: 50px; padding-top: 6px; font-size: 12px; }
        .footer { margin-top: 30px; text-align: center; font-size: 11px; color: #888; border-top: 1px solid #ddd; padding-top: 10px; }
      </style>
    </head><body>
      <div class="header">
        <h1>Comprobante de Recepción de Cuero</h1>
        <p>Recepción ${titleId} · ${fmtDate(movement.movementDate)}</p>
      </div>

      <div class="info-grid">
        <div class="item"><span class="label">Proveedor:</span> ${movement.supplierName || "—"}</div>
        <div class="item"><span class="label">Documento:</span> ${movement.purchaseDocument || "—"}</div>
        <div class="item"><span class="label">Entregado por:</span> ${movement.deliveredBy || "—"}</div>
        <div class="item"><span class="label">Recibido por:</span> ${movement.receivedBy || "—"}</div>
        ${movement.observations ? `<div class="item" style="grid-column:span 2;"><span class="label">Observaciones:</span> ${movement.observations}</div>` : ""}
      </div>

      <table class="items">
        <thead>
          <tr>
            <th>Tipo de cuero</th>
            <th style="text-align:right;">Cantidad (ft²)</th>
            <th style="text-align:right;">Costo/ft²</th>
            <th style="text-align:right;">Total</th>
            <th style="text-align:right;">Saldo después</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="highlight">
        <div>Total recibido</div>
        <div class="big">${fmtN(totalQty)} ft²</div>
        ${hasCost ? `<div style="font-size:12px;margin-top:4px;">Costo total: ${fmtQ(totalCost)}</div>` : ""}
      </div>

      <div class="signatures">
        <div class="sig-box">
          <div class="sig-line"><strong>Entregó (Proveedor)</strong><br/>${movement.deliveredBy || ""}</div>
        </div>
        <div class="sig-box">
          <div class="sig-line"><strong>Recibió</strong><br/>${movement.receivedBy || ""}</div>
        </div>
      </div>

      <div class="footer">
        Documento generado el ${formatNowGt()} · Fossiles Core
      </div>
    </body></html>`;

    const w = window.open("", "_blank");
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  // ─── Abrir modal editar ──────────────────────────────────────
  const openEditModal = (mov) => {
    setMovementActionError("");
    setEditForm({
      id: mov.id,
      movementDate: mov.movementDate || "",
      deliveredBy: mov.deliveredBy || "",
      receivedBy: mov.receivedBy || "",
      observations: mov.observations || "",
      purchaseDocument: mov.purchaseDocument || "",
      supplierId: mov.supplierId ? String(mov.supplierId) : "",
    });
    setShowEditModal(true);
  };

  const handleSaveEdit = async () => {
    setSavingEdit(true);
    setMovementActionError("");
    try {
      await updateLeatherMovement(editForm.id, {
        movementDate: editForm.movementDate || null,
        deliveredBy: editForm.deliveredBy || null,
        receivedBy: editForm.receivedBy || null,
        observations: editForm.observations || null,
        purchaseDocument: editForm.purchaseDocument || null,
        supplierId: editForm.supplierId ? Number(editForm.supplierId) : null,
      });
      showSuccess("Movimiento actualizado correctamente");
      setShowEditModal(false);
      refreshAll();
    } catch (err) {
      const msg = err.message || "Error al editar movimiento";
      setMovementActionError(msg);
      showError(msg);
    } finally {
      setSavingEdit(false);
    }
  };

  // ─── Anular movimiento ──────────────────────────────────────
  const openCancelModal = (mov) => {
    setMovementActionError("");
    setCancelTarget(mov);
    setCancelReason("");
    setShowCancelModal(true);
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setSavingCancel(true);
    setMovementActionError("");
    try {
      await cancelLeatherMovement(cancelTarget.id, cancelReason);
      showSuccess("Movimiento anulado correctamente. Se generó un movimiento de reversa.");
      setShowCancelModal(false);
      setCancelTarget(null);
      refreshAll();
    } catch (err) {
      const msg = err.message || "Error al anular movimiento";
      setMovementActionError(msg);
      showError(msg);
    } finally {
      setSavingCancel(false);
    }
  };

  // ─── Stock disponible para entrega ─────────────────────────────
  const getAvailableStock = (materialId) => {
    const inv = inventory.find(i => i.materialId === Number(materialId));
    return inv ? Number(inv.quantityAvailable) : 0;
  };

  const receptionLeatherPool = useMemo(() => {
    if (!receptionForm.supplierId) return materialOptions;
    const bySupplier = (materialOptions || []).filter(
      (m) => String(m.supplierId || "") === String(receptionForm.supplierId)
    );
    return bySupplier.length > 0 ? bySupplier : materialOptions;
  }, [materialOptions, receptionForm.supplierId]);

  const receptionLeatherSelectOptions = useMemo(
    () => (receptionLeatherPool || []).map((m) => {
      const stock = getAvailableStock(m.id);
      return {
        value: String(m.id),
        label: `${m.name} (${m.sku || "-"}) · ${formatNum(stock)} ft²`,
        searchText: `${m.name || ""} ${m.sku || ""}`,
      };
    }),
    [receptionLeatherPool, inventory]
  );

  const deliveryTotalFt2 = useMemo(
    () => deliveryItems.reduce((acc, it) => acc + (it.enabled === false ? 0 : Number(it.adjustedQty) || 0), 0),
    [deliveryItems]
  );
  // Cada línea al precio de su cuero: el de cincho no vale lo mismo que el de bolsas.
  const deliveryTotalValue = deliveryItems.reduce((acc, it) => {
    if (it.enabled === false) return acc;
    const material = materialOptions.find((m) => String(m.id) === String(it.materialId));
    return acc + (Number(it.adjustedQty) || 0) * leatherPriceFor(price, material?.name);
  }, 0);

  const receptionTotals = useMemo(() => {
    const ft2 = receptionItems.reduce((s, it) => s + Number(it.quantity || 0), 0);
    const money = receptionItems.reduce(
      (s, it) => s + (isValidUnitCost(it.unitCost) ? Number(it.quantity || 0) * Number(it.unitCost) : 0),
      0
    );
    return { ft2, money, invalidCost: receptionItems.some((it) => !isValidUnitCost(it.unitCost)) };
  }, [receptionItems]);

  const selectedReceptionLeather = useMemo(
    () => materialOptions.find((m) => String(m.id) === String(receptionDraft.materialId)) || null,
    [materialOptions, receptionDraft.materialId]
  );

  // ─── Órdenes que esperan cuero (el servidor ya quitó las entregadas) ──
  const leatherQueueOrders = productionOrders;

  const deliveryFamilyCounts = useMemo(() => {
    const counts = {};
    leatherQueueOrders.forEach((o) => {
      const family = resolveDeliveryOrderFamily(o) || "OTRO";
      counts[family] = (counts[family] || 0) + 1;
    });
    return counts;
  }, [leatherQueueOrders]);

  const visibleDeliveryFamilies = useMemo(() => {
    const known = DELIVERY_ORDER_FAMILIES.filter(
      (f) => f.key === "ALL" || deliveryFamilyCounts[f.key]
    );
    if (deliveryFamilyCounts.OTRO) {
      known.push({ key: "OTRO", label: "Otras" });
    }
    return known;
  }, [deliveryFamilyCounts]);

  const filteredDeliveryOrders = useMemo(() => {
    if (deliveryOrderFamily === "ALL") return leatherQueueOrders;
    return leatherQueueOrders.filter(
      (o) => resolveDeliveryOrderFamily(o) === deliveryOrderFamily
    );
  }, [leatherQueueOrders, deliveryOrderFamily]);

  const deliveryOrderSelectOptions = useMemo(() => {
    return filteredDeliveryOrders.map((o) => {
      const family = resolveDeliveryOrderFamily(o);
      const pending = o.pendingLeatherTasks || 0;
      const label = `${formatProductionOrderSelectLabel(o)} · ${family} · Pend. cuero: ${pending}`;
      return {
        value: String(o.id),
        label,
        searchText: [
          o.code,
          o.customerName,
          o.sellerName,
          o.orderType,
          family,
          o.status,
        ]
          .filter(Boolean)
          .join(" "),
      };
    });
  }, [filteredDeliveryOrders]);

  const handleDeliveryFamilyChange = (family) => {
    setDeliveryOrderFamily(family);
    if (!deliveryForm.productionOrderId) return;
    const order = productionOrders.find(
      (o) => String(o.id) === String(deliveryForm.productionOrderId)
    );
    if (family !== "ALL" && resolveDeliveryOrderFamily(order) !== family) {
      handleSelectDeliveryOrder("");
    }
  };

  const activeProductOptions = useMemo(() => {
    return (products || []).filter((p) => String(p.status || "").toLowerCase() !== "inactive");
  }, [products]);

  const productOptionLabel = useCallback((p) => `${p.code || ""} - ${p.name || ""}`, []);

  const resolveProductBySearch = useCallback((text) => {
    const normalized = String(text || "").trim().toLowerCase();
    if (!normalized) return null;
    return (
      activeProductOptions.find((p) => productOptionLabel(p).toLowerCase() === normalized) ||
      activeProductOptions.find((p) => String(p.id) === normalized) ||
      null
    );
  }, [activeProductOptions, productOptionLabel]);

  // ─── Inicializar inventario faltante ────────────────────────────
  const handleInitializeInventory = async () => {
    setShowInitModal(false);
    setInitializing(true);
    try {
      const result = await initializeLeatherInventory();
      showSuccess(`Inventario de cuero actualizado. Se crearon ${result.createdCount} registros nuevos.`);
      loadAll();
    } catch (err) {
      showError(err.message);
    } finally {
      setInitializing(false);
    }
  };

  // ═════════════════════════════════════════════════════════════════
  // RENDER
  // ═════════════════════════════════════════════════════════════════

  const totals = overview?.totals;
  const stockValueDisplay = overviewStockValue(overview);
  const activePreset = matchPreset(period.from, period.to);
  const periodInvalid = period.from && period.to && period.from > period.to;
  const leatherList = overviewRows;

  const goKardex = (materialId) => {
    setKardexMaterial(String(materialId));
    setActiveTab("kardex");
  };
  const goMovements = (materialId) => {
    setMovMaterial(String(materialId));
    setActiveTab("movements");
  };
  const handlePrintMovement = async (m) => {
    if (m.movementType === "ENTRADA") {
      printReceptionReceipt(m);
      return;
    }
    let order = null;
    if (m.productionOrderId) {
      try {
        order = await getProductionOrderById(m.productionOrderId);
      } catch {
        order = { id: m.productionOrderId, code: m.productionOrderCode };
      }
    }
    printDeliveryReceipt(m, order);
  };
  const handleEditMovement = (m) => {
    ensureRefs();
    openEditModal(m);
  };

  return (
    <div className="content">
      <div className="kfin lc">
        <Card className="kfin-shell">
          <CardBody>
            <header className="kfin-header">
              <div>
                <h4 className="kfin-title">Control de Cuero</h4>
                <p className="kfin-subtitle">
                  Existencias por cuero en pie² y su valor, lo que se recibe y se entrega a producción, y el kardex de cada cuero.
                </p>
              </div>
              <div className="lc-actions">
                <button type="button" className="kfin-btn kfin-btn--lg lc-btn-good" onClick={() => openReceptionModal()}>
                  <i className="nc-icon nc-simple-add" /> Recepción
                </button>
                <button type="button" className="kfin-btn kfin-btn--lg lc-btn-primary" onClick={() => openDeliveryModal()}>
                  <i className="nc-icon nc-delivery-fast" /> Entrega a producción
                </button>
              </div>
            </header>

            {cueroPorMateriales ? (
              <div className="kfin-context">
                El cuero de las tareas lo entrega Materiales por requisición (Entrega de Materiales → Cuero por entregar). Aquí se
                registran recepciones, entregas de órdenes sin tareas y entregas sin orden.
              </div>
            ) : null}

            {error ? <Alert color="danger" className="mt-3 mb-0">{error}</Alert> : null}

            <div className="lc-period">
              <div className="lc-field">
                <label htmlFor="lc-from">Desde</label>
                <input
                  id="lc-from"
                  className="lc-input"
                  type="date"
                  value={period.from}
                  max={period.to || undefined}
                  onChange={(e) => e.target.value && setPeriod((p) => ({ ...p, from: e.target.value }))}
                />
              </div>
              <div className="lc-field">
                <label htmlFor="lc-to">Hasta</label>
                <input
                  id="lc-to"
                  className="lc-input"
                  type="date"
                  value={period.to}
                  min={period.from || undefined}
                  onChange={(e) => e.target.value && setPeriod((p) => ({ ...p, to: e.target.value }))}
                />
              </div>
              <div className="lc-presets" role="group" aria-label="Periodos rápidos">
                {PERIOD_PRESETS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    className={`lc-chip ${activePreset === p.key ? "is-active" : ""}`}
                    onClick={() => setPeriod(presetRange(p.key))}
                    aria-pressed={activePreset === p.key}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {periodInvalid ? <span className="kfin-hint kfin-hint--error">La fecha inicial es mayor que la final.</span> : null}
              <span className="lc-spacer" style={{ flex: "1 1 auto" }} />
              <button type="button" className="kfin-btn" onClick={refreshAll} disabled={loading}>
                {loading ? <Spinner size="sm" /> : <i className="nc-icon nc-refresh-69" />} Actualizar
              </button>
            </div>

            {!overview && loading ? (
              <div className="kfin-kpis">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="kfin-skel kfin-skel--block" style={{ height: 96 }} />
                ))}
              </div>
            ) : null}

            {totals ? (
              <>
                <div className={`kfin-kpis ${loading ? "kfin-refetching" : ""}`}>
                  <Kpi
                    label="En existencia"
                    value={`${fmtNumber(totals.stockFt2)} pie²`}
                    money={fmtMoney(stockValueDisplay)}
                    note={`${totals.withStock} de ${totals.leathers} cueros con existencia`}
                  />
                  <Kpi
                    label="Entregado en el periodo"
                    value={`${fmtNumber(totals.deliveredFt2)} pie²`}
                    money={fmtMoney(totals.deliveredValue)}
                    note={`${totals.deliveries} entregas a producción`}
                    onClick={() => setActiveTab("movements")}
                  />
                  <Kpi
                    label="Recibido en el periodo"
                    value={`${fmtNumber(totals.receivedFt2)} pie²`}
                    money={fmtMoney(totals.receivedValue)}
                    note={`${totals.receptions} recepciones${Number(totals.receivedPurchaseCost) > 0 ? ` · compra ${fmtMoney(totals.receivedPurchaseCost)}` : ""}`}
                  />
                  <Kpi
                    label="Por entregar a producción"
                    value={`${fmtNumber(totals.pendingFt2)} pie²`}
                    money={fmtMoney(totals.pendingValue)}
                    note={
                      totals.shortages > 0
                        ? `${totals.pendingTasks} tareas · en ${totals.shortages} cueros no alcanza la existencia`
                        : `${totals.pendingTasks} tareas esperan cuero${totals.pendingNoRecipe ? ` · ${totals.pendingNoRecipe} productos sin receta` : ""}`
                    }
                    warn={totals.shortages > 0}
                  />
                </div>
                <div className={`lc-price ${price?.isDefault ? "lc-price--default" : ""}`} role="note">
                  <span>
                    Existencias al costo promedio ponderado de cada cuero (recepciones). {AVG_COST_NULL_HINT}.
                    Promedio de lista: <b>{fmtMoney(price?.pricePerSqft)}/pie²</b>
                    {price?.isDefault
                      ? " — precio por defecto: captura los precios de tus proveedores en Costeo de productos."
                      : ` — ${price?.suppliers} proveedor${price?.suppliers === 1 ? "" : "es"} (Costeo de productos).`}
                    {" "}Cuero de cincho a <b>{fmtMoney(price?.cinchoPricePerSqft)}/pie²</b>
                    {price?.cinchoIsDefault ? " (sin proveedor de cinchos todavía)." : "."}
                  </span>
                  <span className="kfin-muted">
                    Periodo: {fmtDateEs(overview.from)} – {fmtDateEs(overview.to)}
                  </span>
                </div>
              </>
            ) : null}

            <Nav tabs className="kfin-tabs" role="tablist">
              {TABS.map((t) => (
                <NavItem key={t.key}>
                  <NavLink
                    className={activeTab === t.key ? "active" : ""}
                    onClick={() => setActiveTab(t.key)}
                    role="tab"
                    aria-selected={activeTab === t.key}
                    style={{ cursor: "pointer" }}
                  >
                    {t.label}
                  </NavLink>
                </NavItem>
              ))}
            </Nav>

            <div className="pt-3">
              {activeTab === "stock" ? (
                <>
                  <div className="lc-toolbar" style={{ justifyContent: "flex-end" }}>
                    <button type="button" className="kfin-btn" onClick={() => setShowInitModal(true)} disabled={initializing || loading}>
                      {initializing ? <Spinner size="sm" /> : <i className="nc-icon nc-simple-add" />} Agregar cueros faltantes
                    </button>
                    <button
                      type="button"
                      className="kfin-btn"
                      disabled={!overviewRows.length}
                      onClick={() => exportStockExcel({ rows: overviewRows, from: overview?.from, to: overview?.to, price })}
                    >
                      <i className="nc-icon nc-cloud-download-93" /> Excel
                    </button>
                  </div>
                  <LeatherStockPanel
                    rows={overviewRows}
                    loading={loading}
                    onReceive={(id) => openReceptionModal(id)}
                    onKardex={goKardex}
                    onMovements={goMovements}
                    onTogglePrimary={togglePrimaryLeather}
                  />
                </>
              ) : null}
              {activeTab === "movements" && !periodInvalid ? (
                <LeatherMovementsPanel
                  from={period.from}
                  to={period.to}
                  leathers={leatherList}
                  materialId={movMaterial}
                  onMaterialChange={setMovMaterial}
                  reloadKey={reloadKey}
                  onPrint={handlePrintMovement}
                  onEdit={handleEditMovement}
                  onCancel={openCancelModal}
                />
              ) : null}
              {activeTab === "kardex" && !periodInvalid ? (
                <LeatherKardexPanel
                  from={period.from}
                  to={period.to}
                  leathers={leatherList}
                  materialId={kardexMaterial}
                  onMaterialChange={setKardexMaterial}
                  reloadKey={reloadKey}
                />
              ) : null}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* ═══ MODAL CONFIRMAR ACTUALIZACIÓN DE INVENTARIO ═══ */}
      <Modal isOpen={showInitModal} toggle={() => setShowInitModal(false)}>
        <ModalHeader toggle={() => setShowInitModal(false)}>
          <i className="nc-icon nc-refresh-69 text-primary" style={{ marginRight: 6 }} />
          Actualizar Inventario de Cuero
        </ModalHeader>
        <ModalBody>
          <p>¿Desea actualizar el inventario de cuero?</p>
          <p className="text-muted mb-0" style={{ fontSize: 13 }}>
            Se compararán todos los materiales tipo cuero existentes con los que ya tienen registro de inventario.
            Se crearán registros con cantidad <strong>0</strong> para los materiales que aún no estén en el inventario.
          </p>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => setShowInitModal(false)}>Cancelar</Button>
          <Button color="primary" onClick={handleInitializeInventory}>
            <i className="nc-icon nc-refresh-69 mr-1" /> Confirmar
          </Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL RECEPCIÓN DE CUERO ═══ */}
      <Modal isOpen={showReceptionModal} toggle={() => { setShowReceptionModal(false); resetReceptionModal(); }} size="xl">
        <ModalHeader toggle={() => { setShowReceptionModal(false); resetReceptionModal(); }}>
          <i className="nc-icon nc-simple-add text-success" style={{ marginRight: 6 }} />
          Recepción de Cuero
        </ModalHeader>
        <ModalBody>
          {refsLoading && materials.length === 0 ? (
            <Alert color="light" className="py-2"><Spinner size="sm" /> Cargando cueros y proveedores…</Alert>
          ) : null}
          <div className="rounded border p-3 mb-3" style={{ background: "#f8f9fb" }}>
            <Row>
              <Col md="3">
                <FormGroup className="mb-2">
                  <Label className="small text-muted mb-1">Fecha</Label>
                  <Input type="date" value={receptionForm.movementDate}
                    onChange={e => setReceptionForm(p => ({ ...p, movementDate: e.target.value }))} />
                </FormGroup>
              </Col>
              <Col md="5">
                <FormGroup className="mb-2">
                  <Label className="small text-muted mb-1">Proveedor</Label>
                  <FilterableSelect
                    value={receptionForm.supplierId}
                    onChange={(id) => setReceptionForm((p) => ({ ...p, supplierId: id }))}
                    options={supplierSelectOptions}
                    placeholder="Buscar proveedor..."
                    emptyLabel="— Sin proveedor —"
                  />
                </FormGroup>
              </Col>
              <Col md="4">
                <FormGroup className="mb-2">
                  <Label className="small text-muted mb-1">Documento de compra</Label>
                  <Input type="text" placeholder="Ej: FAC-001" value={receptionForm.purchaseDocument}
                    onChange={e => setReceptionForm(p => ({ ...p, purchaseDocument: e.target.value }))} />
                </FormGroup>
              </Col>
            </Row>
            <Row>
              <Col md="4">
                <FormGroup className="mb-0">
                  <Label className="small text-muted mb-1">Entregado por *</Label>
                  <Input type="text" placeholder="Quien entrega" value={receptionForm.deliveredBy}
                    onChange={e => setReceptionForm(p => ({ ...p, deliveredBy: e.target.value }))} />
                </FormGroup>
              </Col>
              <Col md="4">
                <FormGroup className="mb-0">
                  <Label className="small text-muted mb-1">Recibido por *</Label>
                  <Input type="text" placeholder="Quien recibe" value={receptionForm.receivedBy}
                    onChange={e => setReceptionForm(p => ({ ...p, receivedBy: e.target.value }))} />
                </FormGroup>
              </Col>
              <Col md="4">
                <FormGroup className="mb-0">
                  <Label className="small text-muted mb-1">Observaciones</Label>
                  <Input type="text" placeholder="Opcional" value={receptionForm.observations}
                    onChange={e => setReceptionForm(p => ({ ...p, observations: e.target.value }))} />
                </FormGroup>
              </Col>
            </Row>
          </div>

          {quickLeatherOptions.length > 0 && (
            <div className="mb-3">
              <small className="text-muted d-block mb-1">Cueros frecuentes — clic para cargar y escribir cantidad</small>
              {quickLeatherOptions.map((m) => (
                <Button
                  key={`quick-reception-${m.id}`}
                  size="sm"
                  color={Number(receptionDraft.materialId) === Number(m.id) ? "primary" : "light"}
                  className="mr-1 mb-1"
                  onClick={() => selectReceptionLeather(m.id)}
                >
                  {primaryLeatherIds.includes(Number(m.id)) ? "★ " : ""}{m.name}
                  <span className="ml-1 text-muted" style={{ fontWeight: 400 }}>
                    {formatNum(getAvailableStock(m.id))} ft²
                  </span>
                </Button>
              ))}
            </div>
          )}

          <Row className="align-items-end">
            <Col md="4">
              <FormGroup>
                <Label>Tipo de cuero</Label>
                <FilterableSelect
                  value={receptionDraft.materialId}
                  onChange={selectReceptionLeather}
                  options={receptionLeatherSelectOptions}
                  placeholder="Buscar por nombre o SKU..."
                  emptyLabel="— Seleccione cuero —"
                />
                {receptionForm.supplierId && receptionLeatherPool.length < materialOptions.length && (
                  <small className="text-muted">Filtrado por proveedor seleccionado</small>
                )}
                {selectedReceptionLeather && (
                  <small className="d-block mt-1">
                    Stock actual: <strong>{formatNum(getAvailableStock(selectedReceptionLeather.id))} ft²</strong>
                    {lastUnitCostByMaterial[Number(selectedReceptionLeather.id)] != null && (
                      <> · último costo {formatQ(lastUnitCostByMaterial[Number(selectedReceptionLeather.id)])}/ft²</>
                    )}
                  </small>
                )}
              </FormGroup>
            </Col>
            <Col md="3">
              <FormGroup>
                <Label>Cantidad</Label>
                <InputGroup>
                  <Input
                    innerRef={receptionQtyRef}
                    type="number"
                    step="0.001"
                    min="0"
                    value={receptionDraft.quantity}
                    placeholder="0.000"
                    onChange={e => setReceptionDraft(p => ({ ...p, quantity: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addReceptionItem();
                      }
                    }}
                  />
                  <InputGroupAddon addonType="append">
                    <InputGroupText>ft²</InputGroupText>
                  </InputGroupAddon>
                </InputGroup>
              </FormGroup>
            </Col>
            <Col md="3">
              <FormGroup>
                <Label for="lc-reception-unit-cost">{UNIT_COST_LABEL} *</Label>
                <Input
                  id="lc-reception-unit-cost"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  invalid={receptionDraft.unitCost !== "" && !isValidUnitCost(receptionDraft.unitCost)}
                  value={receptionDraft.unitCost}
                  placeholder="Obligatorio"
                  aria-label={UNIT_COST_LABEL}
                  onChange={e => setReceptionDraft(p => ({ ...p, unitCost: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addReceptionItem();
                    }
                  }}
                />
              </FormGroup>
            </Col>
            <Col md="2" className="d-flex align-items-end">
              <FormGroup className="w-100">
                <Button color="primary" block onClick={addReceptionItem}>
                  Agregar
                </Button>
              </FormGroup>
            </Col>
          </Row>

          {receptionError ? (
            <Alert color="danger" className="py-2" data-testid="reception-error">
              {receptionError}
            </Alert>
          ) : null}

          {receptionItems.length === 0 ? (
            <Alert color="light" className="py-2">
              Agregue uno o más cueros. El costo puesto en bodega es obligatorio. Enter en cantidad suma la línea. El mismo cuero se agrupa.
            </Alert>
          ) : (
            <Table bordered size="sm" className="mb-3">
              <thead style={{ background: "#f5f5f5" }}>
                <tr>
                  <th>Cuero</th>
                  <th style={{ width: 140 }}>Cantidad (ft²)</th>
                  <th style={{ width: 180 }} title={UNIT_COST_LABEL}>Costo puesto/ft²</th>
                  <th className="text-right">Total</th>
                  <th className="text-right" style={{ width: 110 }}>Nuevo saldo</th>
                  <th style={{ width: 70 }} />
                </tr>
              </thead>
              <tbody>
                {receptionItems.map((it, idx) => {
                  const mat = materialOptions.find(m => Number(m.id) === Number(it.materialId));
                  const rowTotal = isValidUnitCost(it.unitCost) ? Number(it.unitCost) * Number(it.quantity || 0) : null;
                  const incomingSame = receptionItems
                    .filter((row) => Number(row.materialId) === Number(it.materialId))
                    .reduce((s, row) => s + Number(row.quantity || 0), 0);
                  const nextBalance = getAvailableStock(it.materialId) + incomingSame;
                  return (
                    <tr key={`${it.materialId}-${idx}`}>
                      <td>
                        <strong>{mat?.name || "—"}</strong>
                        {mat?.sku ? <div className="small text-muted">{mat.sku}</div> : null}
                      </td>
                      <td>
                        <Input
                          type="number"
                          bsSize="sm"
                          step="0.001"
                          min="0"
                          value={it.quantity}
                          onChange={(e) => updateReceptionItem(idx, { quantity: Number(e.target.value) || 0 })}
                        />
                      </td>
                      <td>
                        <Input
                          type="number"
                          bsSize="sm"
                          step="0.01"
                          min="0.01"
                          required
                          invalid={!isValidUnitCost(it.unitCost)}
                          value={it.unitCost == null ? "" : it.unitCost}
                          aria-label={`${UNIT_COST_LABEL} de ${mat?.name || "cuero"}`}
                          onChange={(e) => {
                            const raw = e.target.value;
                            updateReceptionItem(idx, { unitCost: raw === "" ? "" : Number(raw) });
                          }}
                        />
                      </td>
                      <td className="text-right align-middle">{rowTotal != null ? formatQ(rowTotal) : "—"}</td>
                      <td className="text-right align-middle">{formatNum(nextBalance)}</td>
                      <td className="text-center align-middle">
                        <Button color="danger" size="sm" onClick={() => removeReceptionItem(idx)}>
                          <i className="nc-icon nc-simple-remove" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}

          {receptionItems.length > 0 && (
            <Alert color="success" className="mt-2 mb-0">
              <strong>{formatNum(receptionTotals.ft2)} ft²</strong>
              {" · "}
              {receptionTotals.invalidCost
                ? <span>Costo incompleto: {formatQ(receptionTotals.money)}</span>
                : <span>Costo total: {formatQ(receptionTotals.money)}</span>}
              {" · "}
              {receptionItems.length} tipo{receptionItems.length === 1 ? "" : "s"}
            </Alert>
          )}
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => { setShowReceptionModal(false); resetReceptionModal(); }}>Cancelar</Button>
          <Button
            color="success"
            onClick={handleSaveReception}
            disabled={savingReception || receptionItems.length === 0 || receptionTotals.invalidCost}
          >
            {savingReception ? <Spinner size="sm" /> : `Registrar recepción (${receptionItems.length})`}
          </Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL EDITAR MOVIMIENTO ═══ */}
      <Modal isOpen={showEditModal} toggle={() => setShowEditModal(false)} size="md">
        <ModalHeader toggle={() => setShowEditModal(false)}>
          <i className="nc-icon nc-ruler-pencil text-warning" style={{ marginRight: 6 }} />
          Editar Movimiento #{editForm.id}
        </ModalHeader>
        <ModalBody>
          {movementActionError ? (
            <Alert color="danger" className="py-2" data-testid="movement-action-error">
              {movementActionError}
            </Alert>
          ) : null}
          <Alert color="info" className="py-2" style={{ fontSize: 13 }}>
            <strong>Nota:</strong> Solo se pueden editar datos descriptivos (responsables, fecha, notas, proveedor, documento).
            Para corregir cantidad o material, anule este movimiento y cree uno nuevo.
          </Alert>
          <Row>
            <Col md="6">
              <FormGroup>
                <Label>Fecha</Label>
                <Input type="date" value={editForm.movementDate}
                  onChange={e => setEditForm(p => ({ ...p, movementDate: e.target.value }))} />
              </FormGroup>
            </Col>
            <Col md="6">
              <FormGroup>
                <Label>Proveedor</Label>
                <Input type="select" value={editForm.supplierId}
                  onChange={e => setEditForm(p => ({ ...p, supplierId: e.target.value }))}>
                  <option value="">— Sin proveedor —</option>
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Input>
              </FormGroup>
            </Col>
          </Row>
          <Row>
            <Col md="6">
              <FormGroup>
                <Label>Entregado por</Label>
                <Input type="text" value={editForm.deliveredBy}
                  onChange={e => setEditForm(p => ({ ...p, deliveredBy: e.target.value }))} />
              </FormGroup>
            </Col>
            <Col md="6">
              <FormGroup>
                <Label>Recibido por</Label>
                <Input type="text" value={editForm.receivedBy}
                  onChange={e => setEditForm(p => ({ ...p, receivedBy: e.target.value }))} />
              </FormGroup>
            </Col>
          </Row>
          <FormGroup>
            <Label>Documento de Compra</Label>
            <Input type="text" value={editForm.purchaseDocument}
              onChange={e => setEditForm(p => ({ ...p, purchaseDocument: e.target.value }))} />
          </FormGroup>
          <FormGroup>
            <Label>Observaciones</Label>
            <Input type="textarea" rows="2" value={editForm.observations}
              onChange={e => setEditForm(p => ({ ...p, observations: e.target.value }))} />
          </FormGroup>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => setShowEditModal(false)}>Cancelar</Button>
          <Button color="warning" onClick={handleSaveEdit} disabled={savingEdit}>
            {savingEdit ? <Spinner size="sm" /> : "Guardar Cambios"}
          </Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL ANULAR MOVIMIENTO ═══ */}
      <Modal isOpen={showCancelModal} toggle={() => setShowCancelModal(false)}>
        <ModalHeader toggle={() => setShowCancelModal(false)}>
          <i className="nc-icon nc-simple-remove text-danger" style={{ marginRight: 6 }} />
          Anular Movimiento
        </ModalHeader>
        <ModalBody>
          {movementActionError ? (
            <Alert color="danger" className="py-2" data-testid="movement-action-error">
              {movementActionError}
            </Alert>
          ) : null}
          {cancelTarget && (
            <>
              <Alert color="danger" className="py-2">
                <strong>¡Atención!</strong> Se creará un movimiento de reversa que deshace el efecto en inventario.
                El movimiento original quedará marcado como anulado.
              </Alert>
              <Table bordered size="sm" className="mb-3">
                <tbody>
                  <tr><td><strong>ID</strong></td><td>#{cancelTarget.id}</td></tr>
                  <tr><td><strong>Tipo</strong></td><td>{cancelTarget.movementType}</td></tr>
                  <tr><td><strong>Cuero</strong></td><td>{cancelTarget.materialName}</td></tr>
                  <tr><td><strong>Cantidad</strong></td><td>{formatNum(cancelTarget.quantity)} ft²</td></tr>
                  <tr><td><strong>Fecha</strong></td><td>{cancelTarget.movementDate}</td></tr>
                </tbody>
              </Table>
              <FormGroup>
                <Label>Motivo de la anulación</Label>
                <Input type="textarea" rows="2" value={cancelReason}
                  onChange={e => setCancelReason(e.target.value)}
                  placeholder="Describa el motivo..." />
              </FormGroup>
            </>
          )}
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => setShowCancelModal(false)}>Cancelar</Button>
          <Button color="danger" onClick={handleConfirmCancel} disabled={savingCancel}>
            {savingCancel ? <Spinner size="sm" /> : "Confirmar Anulación"}
          </Button>
        </ModalFooter>
      </Modal>

      {/* ═══ MODAL ENTREGA A PRODUCCIÓN ═══ */}
      <Modal isOpen={showDeliveryModal} toggle={() => { setShowDeliveryModal(false); setDeliveryItems([]); setDeliveryBatchMaterialId(""); setDeliveryBatchMaterialSearch(""); setDeliveryRowMaterialSearch({}); setDeliveryRowProductSearch({}); setDeliveryOrderFamily("ALL"); setDeliveryMode("WITH_PO"); }} size="xl">
        <ModalHeader toggle={() => { setShowDeliveryModal(false); setDeliveryItems([]); setDeliveryBatchMaterialId(""); setDeliveryBatchMaterialSearch(""); setDeliveryRowMaterialSearch({}); setDeliveryRowProductSearch({}); setDeliveryOrderFamily("ALL"); setDeliveryMode("WITH_PO"); }}>
          <i className="nc-icon nc-delivery-fast text-info" style={{ marginRight: 6 }} />
          Entrega de Cuero a Producción
        </ModalHeader>
        <ModalBody>
          <Row className="mb-2">
            <Col md="6">
              <FormGroup>
                <Label>Tipo de entrega *</Label>
                <Input type="select" value={deliveryMode}
                  onChange={e => {
                    const nextMode = e.target.value;
                    setDeliveryMode(nextMode);
                    if (nextMode === "WITHOUT_PO") ensureProducts();
                    setDeliveryItems([]);
                    setDeliveryBatchMaterialId("");
                    setDeliveryBatchMaterialSearch("");
                    setDeliveryRowMaterialSearch({});
                    setDeliveryRowProductSearch({});
                    setDeliveryOrderFamily("ALL");
                    setDeliveryForm(p => ({
                      ...p,
                      productionOrderId: nextMode === "WITH_PO" ? p.productionOrderId : "",
                    }));
                  }}>
                  <option value="WITH_PO">Con orden de producción</option>
                  <option value="WITHOUT_PO">Entrega normal (sin orden)</option>
                </Input>
              </FormGroup>
            </Col>
          </Row>
          {cueroPorMateriales && deliveryMode === "WITH_PO" && (
            <Alert color="warning" className="py-2">
              El cuero de las tareas lo entrega Materiales por requisición (Entrega de Materiales → Cuero por entregar).
              Aquí solo se pueden registrar órdenes que todavía no tienen tareas.
            </Alert>
          )}
          {quickLeatherOptions.length > 0 && (
            <Alert color="light" className="py-2">
              <strong>Cueros principales / más usados:</strong>
              <div className="mt-1">
                {quickLeatherOptions.map((m) => (
                  <Button
                    key={`quick-delivery-${m.id}`}
                    size="sm"
                    color={Number(deliveryBatchMaterialId) === Number(m.id) ? "primary" : "light"}
                    className="mr-1 mb-1"
                    onClick={() => {
                      setDeliveryBatchMaterialId(String(m.id));
                      setDeliveryBatchMaterialSearch(leatherOptionLabel(m));
                    }}
                  >
                    {primaryLeatherIds.includes(Number(m.id)) ? "★ " : ""}{m.name}
                  </Button>
                ))}
              </div>
            </Alert>
          )}
          <Row>
            {deliveryMode === "WITH_PO" ? (
            <Col md="6">
              <FormGroup>
                <Label>Orden de Producción *</Label>
                <div className="mb-2">
                  {visibleDeliveryFamilies.map((f) => {
                    const count = f.key === "ALL"
                      ? leatherQueueOrders.length
                      : deliveryFamilyCounts[f.key] || 0;
                    const selected = deliveryOrderFamily === f.key;
                    return (
                      <Button
                        key={f.key}
                        size="sm"
                        color={selected ? "info" : "light"}
                        className="mr-1 mb-1"
                        onClick={() => handleDeliveryFamilyChange(f.key)}
                      >
                        {f.label} ({count})
                      </Button>
                    );
                  })}
                </div>
                <FilterableSelect
                  value={deliveryForm.productionOrderId}
                  onChange={handleSelectDeliveryOrder}
                  options={deliveryOrderSelectOptions}
                  placeholder="Buscar por código, cliente o tipo..."
                  emptyLabel="Seleccione..."
                  maxVisibleOptions={200}
                />
                {ordersLoading ? (
                  <small className="text-muted d-block mt-1"><Spinner size="sm" /> Buscando órdenes que esperan cuero…</small>
                ) : filteredDeliveryOrders.length === 0 && (
                  <small className="text-muted">
                    {leatherQueueOrders.length === 0
                      ? "No hay órdenes pendientes de cuero en este momento."
                      : "No hay órdenes de este tipo pendientes de cuero."}
                  </small>
                )}
              </FormGroup>
            </Col>
            ) : (
            <Col md="6">
              <FormGroup>
                <Label>Productos destino *</Label>
                <div>
                  <Button color="primary" size="sm" onClick={addManualDeliveryItem}>
                    <i className="nc-icon nc-simple-add mr-1" />
                    Agregar producto
                  </Button>
                  <small className="d-block text-muted mt-1">
                    Debe elegir productos para dejar trazabilidad del consumo de cuero.
                  </small>
                </div>
              </FormGroup>
            </Col>
            )}
            <Col md="3">
              <FormGroup>
                <Label>Fecha</Label>
                <Input type="date" value={deliveryForm.movementDate}
                  onChange={e => setDeliveryForm(p => ({ ...p, movementDate: e.target.value }))} />
              </FormGroup>
            </Col>
          </Row>

          {/* ── Tabla interactiva: asignar cuero por artículo ── */}
          {deliveryItems.length > 0 && (
            <div className="mb-3">
              <Row className="mb-2 align-items-end">
                <Col md="6">
                  <Label className="mb-1">Aplicar mismo cuero a todos</Label>
                  <Input
                    type="text"
                    list="delivery-batch-leather-list"
                    bsSize="sm"
                    placeholder="Escriba para buscar cuero..."
                    value={deliveryBatchMaterialSearch}
                    onChange={e => {
                      const text = e.target.value;
                      setDeliveryBatchMaterialSearch(text);
                      const selected = resolveMaterialBySearch(text);
                      setDeliveryBatchMaterialId(selected ? String(selected.id) : "");
                    }}
                  />
                  <datalist id="delivery-batch-leather-list">
                    {materialOptions.map(m => (
                      <option key={m.id} value={leatherOptionLabel(m)} />
                    ))}
                  </datalist>
                </Col>
                <Col md="3">
                  <Button color="primary" size="sm" block onClick={applyDeliveryMaterialToAll}>
                    Aplicar a todos
                  </Button>
                </Col>
              </Row>
              <Label className="font-weight-bold" style={{ fontSize: 13 }}>
                <i className="nc-icon nc-ruler-pencil mr-1" />
                Asignar tipo de cuero por artículo
              </Label>
              <div className="table-responsive">
                <Table bordered size="sm" style={{ fontSize: 13 }}>
                  <thead style={{ background: "#f5f5f5" }}>
                    <tr>
                      <th className="text-center" style={{ width: 70 }}>¿Entregar?</th>
                      <th>Producto</th>
                      <th className="text-center" style={{ width: 85 }}>
                        {deliveryMode === "WITH_PO" ? "Color / Cant." : "Cant. prod."}
                      </th>
                      <th className="text-right" style={{ width: 90 }}>Cuero/ud</th>
                      <th style={{ width: 220 }}>Tipo de Cuero *</th>
                      <th className="text-right" style={{ width: 100 }}>Entregar (ft²)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deliveryItems.map((it, idx) => {
                      const stock = it.materialId ? getAvailableStock(it.materialId) : null;
                      return (
                        <tr key={idx}>
                          <td className="text-center align-middle">
                            <Input
                              type="checkbox"
                              checked={it.enabled !== false}
                              onChange={e => updateDeliveryItem(idx, "enabled", e.target.checked)}
                            />
                          </td>
                          <td style={{ fontWeight: 600 }}>
                            {deliveryMode === "WITHOUT_PO" ? (
                              <>
                                <Input
                                  type="text"
                                  list="delivery-row-product-list"
                                  bsSize="sm"
                                  disabled={it.enabled === false}
                                  placeholder="Buscar producto..."
                                  value={
                                    deliveryRowProductSearch[idx] !== undefined
                                      ? deliveryRowProductSearch[idx]
                                      : (it.productId
                                        ? productOptionLabel(activeProductOptions.find((p) => String(p.id) === String(it.productId)) || { code: "", name: "" })
                                        : "")
                                  }
                                  onChange={e => {
                                    const text = e.target.value;
                                    setDeliveryRowProductSearch((prev) => ({ ...prev, [idx]: text }));
                                    const selected = resolveProductBySearch(text);
                                    updateDeliveryItem(idx, "productId", selected ? String(selected.id) : "");
                                  }}
                                />
                                <datalist id="delivery-row-product-list">
                                  {activeProductOptions.map(p => (
                                    <option key={p.id} value={productOptionLabel(p)} />
                                  ))}
                                </datalist>
                              </>
                            ) : (
                              it.productName
                            )}
                          </td>
                          <td className="text-center">
                            {deliveryMode === "WITHOUT_PO" ? (
                              <Input
                                type="number"
                                bsSize="sm"
                                step="1"
                                min="1"
                                disabled={it.enabled === false}
                                value={it.quantity}
                                onChange={e => updateDeliveryItem(idx, "quantity", e.target.value)}
                                style={{ textAlign: "center", fontWeight: 600 }}
                              />
                            ) : (
                              <div>
                                <div style={{ fontSize: 12 }}>{it.colorName}</div>
                                <Input
                                  type="number"
                                  bsSize="sm"
                                  step="1"
                                  min="0"
                                  max={it.quantity || 0}
                                  disabled={it.enabled === false}
                                  value={it.deliveryProductQty ?? it.quantity ?? 0}
                                  onChange={e => updateDeliveryItem(idx, "deliveryProductQty", e.target.value)}
                                  style={{ textAlign: "center", fontWeight: 600, marginTop: 4 }}
                                />
                                <small className="text-muted">de {it.quantity || 0}</small>
                              </div>
                            )}
                          </td>
                          <td className="text-right">
                            {it.leatherConsumption ? formatNum(it.leatherConsumption) : <span className="text-muted">—</span>}
                          </td>
                          <td>
                            <Input
                              type="text"
                              list="delivery-row-leather-list"
                              bsSize="sm"
                              disabled={it.enabled === false}
                              placeholder="Buscar cuero..."
                              value={
                                deliveryRowMaterialSearch[idx] !== undefined
                                  ? deliveryRowMaterialSearch[idx]
                                  : (it.materialId
                                    ? leatherOptionLabel(materialOptions.find((m) => String(m.id) === String(it.materialId)) || { name: "", sku: "" })
                                    : "")
                              }
                              onChange={e => {
                                const text = e.target.value;
                                setDeliveryRowMaterialSearch((prev) => ({ ...prev, [idx]: text }));
                                const selected = resolveMaterialBySearch(text);
                                updateDeliveryItem(idx, "materialId", selected ? String(selected.id) : "");
                              }}
                            />
                            <datalist id="delivery-row-leather-list">
                              {materialOptions.map(m => (
                                <option key={m.id} value={leatherOptionLabel(m)} />
                              ))}
                            </datalist>
                            {it.materialId && stock != null && Number(it.adjustedQty) > stock && (
                              <small className="text-danger">Excede stock ({formatNum(stock)})</small>
                            )}
                          </td>
                          <td>
                            <Input type="number" bsSize="sm" step="0.01" min="0"
                              disabled={it.enabled === false}
                              value={it.adjustedQty}
                              onChange={e => updateDeliveryItem(idx, "adjustedQty", e.target.value)}
                              style={{ textAlign: "right", fontWeight: 600 }} />
                            {deliveryMode === "WITHOUT_PO" && (
                              <Button
                                color="danger"
                                size="sm"
                                className="mt-1"
                                onClick={() => removeManualDeliveryItem(idx)}
                                block
                              >
                                Quitar
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot style={{ background: "#e3f2fd" }}>
                    <tr>
                      <td colSpan="5" className="text-right" style={{ fontWeight: 700 }}>
                        Total cuero a entregar:
                      </td>
                      <td className="text-right" style={{ fontWeight: 800, fontSize: 14 }}>
                        {formatNum(deliveryTotalFt2)} ft²
                        {Number(price?.pricePerSqft) > 0 ? (
                          <div style={{ fontWeight: 600, fontSize: 12, color: "#2c9fa2" }}>
                            ≈ {fmtMoney(deliveryTotalValue)}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  </tfoot>
                </Table>
              </div>
            </div>
          )}

          <Row>
            <Col md="4">
              <FormGroup>
                <Label>Entregado por *</Label>
                <Input type="text" placeholder="Nombre de quien entrega" value={deliveryForm.deliveredBy}
                  readOnly />
              </FormGroup>
            </Col>
            <Col md="4">
              <FormGroup>
                <Label>Recibido por *</Label>
                <Input type="text" placeholder="Nombre de quien recibe" value={deliveryForm.receivedBy}
                  onChange={e => setDeliveryForm(p => ({ ...p, receivedBy: e.target.value }))} />
              </FormGroup>
            </Col>
            <Col md="4">
              <FormGroup>
                <Label>Observaciones</Label>
                <Input type="textarea" rows="2" value={deliveryForm.observations}
                  onChange={e => setDeliveryForm(p => ({ ...p, observations: e.target.value }))} />
              </FormGroup>
            </Col>
          </Row>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => { setShowDeliveryModal(false); setDeliveryItems([]); setDeliveryBatchMaterialId(""); setDeliveryBatchMaterialSearch(""); setDeliveryRowMaterialSearch({}); setDeliveryRowProductSearch({}); setDeliveryMode("WITH_PO"); }}>Cancelar</Button>
          <Button color="info" onClick={handleSaveDelivery}
            disabled={savingDelivery || deliveryItems.filter(it => it.materialId && Number(it.adjustedQty) > 0).length === 0}>
            {savingDelivery ? <Spinner size="sm" /> : "Registrar Entrega"}
          </Button>
        </ModalFooter>
      </Modal>
    </div>
  );
}

function Kpi({ label, value, money, note, onClick, warn }) {
  return (
    <div
      className={`kfin-kpi ${warn ? "lc-kpi--warn" : ""}`}
      role={onClick ? "button" : "group"}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (e) => (e.key === "Enter" ? onClick() : null) : undefined}
      aria-label={`${label}: ${value}, ${money}`}
      style={onClick ? { cursor: "pointer" } : undefined}
    >
      <div className="kfin-kpi-label">{label}</div>
      <div className="kfin-kpi-value lc-kpi-value">{value}</div>
      <div className="lc-kpi-money">{money}</div>
      {note ? <div className="lc-kpi-note">{note}</div> : null}
    </div>
  );
}

export default LeatherInventory;

