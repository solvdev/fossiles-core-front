import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  confirmDayPlan,
  getDayPlanOrders,
  getTasksByDate,
  previewDayPlan,
} from "services/taskService";
import { getProductionOrders } from "services/productionOrderService";
import { getDeskSupervisorsForDate } from "services/deskSupervisorService";
import { getDeskCountForDate } from "services/deskCountService";
import { getTaskBaseHours } from "utils/taskHoursHelper";
import { mergeOrdersForDownload } from "components/production/DownloadOpsModal";
import { buildTableCenterTasks } from "utils/cinchoProductionHelper";
import { getOrganizerDayDeskTasks } from "utils/organizerDayTasks";
import { buildProductionTasksSheetPrintModel } from "utils/productionTasksSheetPrintData";
import {
  downloadProductionTasksSheetExcel,
  openProductionTasksSheetPrintWindow,
} from "utils/productionTasksSheetPrintHtml";
import { formatDateGt, getTodayYmdGuatemala, isWeekendYmd, shiftYmdGuatemala } from "utils/dateTimeHelper";
import { showError, showSuccess } from "utils/notificationHelper";
import { contar } from "utils/textHelper";
import {
  addItemQuantity,
  assignedQuantity,
  buildDayPlanPayload,
  capacityStatus,
  clampTasksToRemaining,
  dayCapacity,
  isConsolidatedTask,
  isFixedTask,
  isPriorityOrder,
  leftoverQuantity,
  lineFromItem,
  orderPrioritiesFromSelection,
  packGroupLines,
  packOrderLines,
  removeItemQuantity,
  sortTasksBySelection,
  splitOverflow,
  taskBaseHours,
} from "utils/dayPlanHelper";

const DRAFT_KEY = "dayplanner.draft.v2";
/** Valor del filtro de familia que deja solo las OPV de Luis Felipe. */
export const LF_FILTER = "LF";
/** El servidor devuelve a lo más 200 OPs por consulta. */
const ORDERS_PAGE_SIZE = 200;
const EPS = 1e-6;

/** Ítem del servidor → forma que usan los helpers del planificador. */
const toPlannerItem = (i) => ({
  productionOrderItemId: i.productionOrderItemId,
  productId: i.productId,
  productCode: i.productCode,
  productName: i.productName,
  colorId: i.colorId,
  colorName: i.colorName,
  totalQuantity: i.totalQuantity,
  assignedQuantity: i.assignedQuantity,
  remainingQuantity: i.remainingQuantity,
  prdTimePerUnit: i.prdTimePerUnit,
  unitsPerTask: i.unitsPerTask,
  observations: i.observations,
});

const readDraft = () => {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
const writeDraft = (draft) => {
  try {
    if (draft) window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* sin almacenamiento, la pantalla funciona igual */
  }
};

/** Primer día de lunes a viernes desde `ymd`, inclusive. */
export const nextWorkdayYmd = (ymd) => {
  let d = ymd;
  for (let i = 0; i < 7 && isWeekendYmd(d); i += 1) d = shiftYmdGuatemala(d, 1);
  return d;
};

const supervisorMap = (res) => {
  const m = {};
  (res?.assignments || []).forEach((a) => {
    if (a.desk != null) m[a.desk] = a.supervisorName || "";
  });
  return m;
};

/** Ids de lo fijo que va hoy (OPL y OPCK que el jefe no sacó), en el orden del listado. */
const fixedIdsOf = (orders, excluded) => (orders || [])
  .filter((o) => isPriorityOrder(o) && !(excluded || []).includes(o.id))
  .map((o) => o.id);

/**
 * Lo fijo del día va sí o sí: a cada OPL y OPCK que no se sacó se le agrega a las tareas todo lo
 * que le quede sin repartir. Con las tareas vacías arma lo fijo desde cero; con un borrador, solo
 * suma lo nuevo (una OPL que entró después) sin tocar lo ya armado.
 */
export function syncFixedTasks(tasks, orders, excluded) {
  let next = tasks || [];
  (orders || []).forEach((order) => {
    if (!isPriorityOrder(order) || (excluded || []).includes(order.id)) return;
    (order.items || []).forEach((item) => {
      const left = leftoverQuantity(item, next);
      if (left > 0) next = addItemQuantity(next, orders, order, item, left);
    });
  });
  return next;
}

/**
 * Estado de «Armar el día» en una sola pantalla.
 *
 * Lo fijo (OPL y OPCK, con todo su pendiente) ya viene armado en tareas al entrar. Lo demás se
 * agrega producto por producto u OP por OP, y cada agregado suma a las tareas sin rearmar lo que
 * ya estaba. Un solo botón crea todo. Nada se guarda hasta confirmar; el borrador vive en
 * sessionStorage para que recargar no lo pierda.
 */
export default function useDayPlanner() {
  const draft = useRef(readDraft()).current;

  const [date, setDateState] = useState(draft?.date || getTodayYmdGuatemala());

  // --- Órdenes
  const [orders, setOrdersState] = useState([]);
  const ordersRef = useRef([]);
  const setOrders = useCallback((next) => {
    ordersRef.current = next;
    setOrdersState(next);
  }, []);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  /** OPs que no son fijas y a las que se les agregó algo, en el orden en que se agregaron. */
  const [addedIds, setAddedIds] = useState(draft?.addedIds || []);
  /** OPL / OPCK que el jefe sacó de hoy. */
  const [excludedFixed, setExcludedFixed] = useState(draft?.excludedFixed || []);
  const excludedRef = useRef(excludedFixed);
  excludedRef.current = excludedFixed;
  /** Mesas activas de la fecha y horas ya planificadas ese día (null = aún no se sabe). */
  const [dayLoad, setDayLoad] = useState(null);

  // --- Tareas
  const [tasks, setTasks] = useState(draft?.tasks || []);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const [notice, setNotice] = useState(null);

  // --- Revisión (solo si hace falta) y confirmación
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  /** Día que el jefe eligió para una tarea (clientId → yyyy-MM-dd). */
  const [dates, setDates] = useState({});
  const previewSeq = useRef(0);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState(null);
  const [result, setResult] = useState(null);
  const sheetCache = useRef({});

  const weekend = isWeekendYmd(date);

  // ------------------------------------------------------- Capacidad del día
  useEffect(() => {
    let cancelled = false;
    setDayLoad(null);
    Promise.all([
      getDeskCountForDate(date),
      getTasksByDate(date).catch(() => []),
    ]).then(([count, dayTasks]) => {
      if (cancelled) return;
      const plantDesks = Number(count?.numDesks) || 0;
      const plannedHours = (Array.isArray(dayTasks) ? dayTasks : [])
        .filter((t) => t.status !== "CANCELLED")
        // La mesa de maquila (número > mesas de planta) no ocupa cupo de la planta.
        .filter((t) => !t.desk || Number(t.desk) <= plantDesks)
        .reduce((sum, t) => sum + getTaskBaseHours(t), 0);
      setDayLoad({ numDesks: plantDesks, plannedHours });
    }).catch(() => { if (!cancelled) setDayLoad(null); });
    return () => { cancelled = true; };
  }, [date, result]);

  // ---------------------------------------------------------------- OPs
  /**
   * Lee todas las OPs con sus productos en UNA petición y deja lo fijo armado.
   * `keepTasks`: solo refresca el listado (tras confirmar, las tareas son el recibo de lo creado).
   * `base`: tareas de las que partir (por defecto, las que hay).
   */
  const loadOrders = useCallback(async (opts) => {
    const keepTasks = !!opts?.keepTasks;
    setLoading(true);
    setLoadError(false);
    try {
      const data = await getDayPlanOrders({ type: "ALL", size: ORDERS_PAGE_SIZE, withItems: true });
      const list = (Array.isArray(data?.content) ? data.content : [])
        .map((o) => ({ ...o, items: (o.items || []).map(toPlannerItem) }));
      setOrders(list);
      setTotalElements(Number(data?.totalElements) || list.length);
      setAddedIds((prev) => prev.filter((id) => list.some((o) => o.id === id)));
      if (!keepTasks) {
        const base = Array.isArray(opts?.base) ? opts.base : tasksRef.current;
        // Un borrador puede haberse quedado atrás: alguien más pudo tomar unidades.
        const clamped = clampTasksToRemaining(base, list);
        if (clamped.changed && base.length > 0) {
          setNotice("Mientras tanto otra persona tomó unidades de algunos productos. Actualicé las cantidades.");
        }
        const excluded = excludedRef.current.filter((id) => list.some((o) => o.id === id));
        const synced = syncFixedTasks(clamped.tasks, list, excluded);
        setTasks(sortTasksBySelection(synced, list, fixedIdsOf(list, excluded)));
        previewSeq.current += 1;
        setPreview(null);
      }
      return list;
    } catch (err) {
      setLoadError(true);
      showError(err.message);
      return null;
    } finally {
      setLoading(false);
    }
  }, [setOrders]);

  useEffect(() => { loadOrders(); }, [loadOrders]);

  /** Los productos ya vienen con el listado; se conserva para «Enviar a maquila». */
  const ensureItems = useCallback(async () => ordersRef.current, []);

  const priorityOrders = useMemo(() => orders.filter(isPriorityOrder), [orders]);
  const otherOrders = useMemo(() => orders.filter((o) => !isPriorityOrder(o)), [orders]);
  /** Orden de reparto: lo fijo y luego las demás OPs en el orden en que se agregaron. */
  const ids = useMemo(
    () => [...fixedIdsOf(orders, excludedFixed), ...addedIds.filter((id) => orders.some((o) => o.id === id))],
    [orders, excludedFixed, addedIds]
  );
  const selectedOrders = useMemo(
    () => ids.map((id) => orders.find((o) => o.id === id)).filter(Boolean),
    [ids, orders]
  );
  /** Ítem → su OP, para no buscar en todas las órdenes a cada tecla. */
  const itemIndex = useMemo(() => {
    const m = new Map();
    orders.forEach((o) => (o.items || []).forEach((it) => m.set(it.productionOrderItemId, { order: o, item: it })));
    return m;
  }, [orders]);
  const itemById = useCallback((itemId) => itemIndex.get(itemId)?.item || null, [itemIndex]);
  /** Prioridad manual solo para las OPs que de verdad llevan tareas. */
  const orderPriorities = useMemo(() => {
    const withTasks = new Set();
    tasks.forEach((t) => {
      withTasks.add(t.orderId);
      t.lines.forEach((l) => { if (l.orderId) withTasks.add(l.orderId); });
    });
    return orderPrioritiesFromSelection(orders, ids.filter((id) => withTasks.has(id)));
  }, [orders, ids, tasks]);

  // -------------------------------------------------------------- Fecha
  const invalidatePreview = useCallback(() => {
    previewSeq.current += 1;
    setPreview(null);
    setPreviewError(null);
    setConfirmError(null);
  }, []);

  const setDate = useCallback((ymd) => {
    if (!ymd || ymd === date) return;
    setDateState(ymd);
    setDates({});
    invalidatePreview();
  }, [date, invalidatePreview]);

  const goToMonday = useCallback(() => setDate(nextWorkdayYmd(date)), [date, setDate]);

  const capacity = useMemo(() => (dayLoad ? dayCapacity(dayLoad) : null), [dayLoad]);

  // ------------------------------------------------------------- Tareas
  /** Aplica un cambio a las tareas; las que se quedan sin productos desaparecen. */
  const editTasks = useCallback((fn, { keepEmpty = false } = {}) => {
    setTasks((prev) => {
      const next = fn(prev);
      return keepEmpty ? next : next.filter((t) => t.lines.length > 0);
    });
    invalidatePreview();
  }, [invalidatePreview]);

  const markAdded = useCallback((orderList) => {
    const fresh = orderList.filter((o) => o && !isPriorityOrder(o)).map((o) => o.id);
    if (fresh.length === 0) return;
    setAddedIds((prev) => [...prev, ...fresh.filter((id) => !prev.includes(id))]);
  }, []);

  /**
   * Fija cuántas unidades de un producto van hoy, entre todas las tareas. Subir agrega sin
   * rearmar lo que ya está; bajar descuenta desde las últimas tareas.
   */
  const setPlannedQty = useCallback((itemId, wanted) => {
    const found = itemIndex.get(itemId);
    if (!found) return;
    const { order, item } = found;
    const target = Math.min(Math.max(0, Math.floor(Number(wanted) || 0)), item.remainingQuantity || 0);
    editTasks((prev) => {
      const current = assignedQuantity(prev, itemId);
      if (target > current) return sortTasksBySelection(addItemQuantity(prev, orders, order, item, target - current), orders, ids);
      if (target < current) return removeItemQuantity(prev, itemId, current - target);
      return prev;
    });
    if (target > 0) markAdded([order]);
  }, [itemIndex, editTasks, orders, ids, markAdded]);

  /** Horas base que caben todavía en las horas ideales del día (Infinity si no se conoce). */
  const roomHours = useCallback((current) => {
    if (!capacity || !capacity.hardHours) return Infinity;
    return Math.max(0, capacity.remainingIdeal - current.reduce((s, t) => s + taskBaseHours(t), 0));
  }, [capacity]);

  /** Agrega todo lo que queda de una o varias OPs (las de una consolidada van juntas). */
  const addWholeOrder = useCallback((orderIds, { onlyWhatFits = false } = {}) => {
    const list = [].concat(orderIds).map((id) => orders.find((o) => o.id === id)).filter(Boolean);
    if (list.length === 0) return;
    editTasks((prev) => {
      let next = prev;
      let room = onlyWhatFits ? roomHours(prev) : Infinity;
      list.forEach((order) => (order.items || []).forEach((item) => {
        const perUnit = item.prdTimePerUnit || 0.1;
        let qty = leftoverQuantity(item, next);
        if (Number.isFinite(room)) {
          qty = Math.min(qty, Math.floor((room + EPS) / perUnit));
          room -= qty * perUnit;
        }
        if (qty > 0) next = addItemQuantity(next, orders, order, item, qty);
      }));
      return sortTasksBySelection(next, orders, ids);
    });
    markAdded(list);
  }, [orders, ids, editTasks, roomHours, markAdded]);

  const addWhatFits = useCallback((orderIds) => addWholeOrder(orderIds, { onlyWhatFits: true }), [addWholeOrder]);

  /** Quita de las tareas todo lo de una o varias OPs. */
  const removeOrder = useCallback((orderIds) => {
    const itemIds = new Set();
    [].concat(orderIds).forEach((id) => (orders.find((o) => o.id === id)?.items || [])
      .forEach((it) => itemIds.add(it.productionOrderItemId)));
    editTasks((prev) => prev.map((t) => ({ ...t, lines: t.lines.filter((l) => !itemIds.has(l.productionOrderItemId)) })));
  }, [orders, editTasks]);

  /** «No va hoy» / «Devolver» de una OPL u OPCK. */
  const toggleFixed = useCallback((orderId) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;
    if (excludedFixed.includes(orderId)) {
      const nextExcluded = excludedFixed.filter((id) => id !== orderId);
      setExcludedFixed(nextExcluded);
      editTasks((prev) => sortTasksBySelection(
        syncFixedTasks(prev, [order], []), orders, fixedIdsOf(orders, nextExcluded).concat(addedIds)));
    } else {
      setExcludedFixed([...excludedFixed, orderId]);
      removeOrder(orderId);
    }
  }, [orders, excludedFixed, addedIds, editTasks, removeOrder]);

  /** Lo fijo que se quitó a mano de las tareas y sigue sin repartir. */
  const fixedLeftovers = useMemo(() => {
    const out = [];
    priorityOrders.forEach((o) => {
      if (excludedFixed.includes(o.id)) return;
      (o.items || []).forEach((it) => {
        const qty = leftoverQuantity(it, tasks);
        if (qty > 0) out.push({ order: o, item: it, quantity: qty });
      });
    });
    return out;
  }, [priorityOrders, excludedFixed, tasks]);

  const restoreFixed = useCallback(() => {
    editTasks((prev) => sortTasksBySelection(syncFixedTasks(prev, orders, excludedFixed), orders, ids));
  }, [editTasks, orders, excludedFixed, ids]);

  /**
   * Fija cuántas unidades lleva una celda de la tabla (un producto y un color en una tarea).
   * La celda puede juntar varios ítems: al subir se llena el primero que tenga restante; al
   * bajar se descuenta desde el último. Nunca pasa de lo que queda por repartir.
   */
  const setCellQty = useCallback((clientId, itemIds, wanted) => {
    const target = Math.max(0, Math.floor(Number(wanted) || 0));
    editTasks((prev) => prev.map((t) => {
      if (t.clientId !== clientId) return t;
      const inCell = t.lines.filter((l) => itemIds.includes(l.productionOrderItemId));
      let delta = target - inCell.reduce((s, l) => s + l.quantity, 0);
      if (delta === 0) return t;
      const qty = new Map(inCell.map((l) => [l.productionOrderItemId, l.quantity]));
      if (delta > 0) {
        inCell.forEach((l) => {
          if (delta <= 0) return;
          const item = itemById(l.productionOrderItemId);
          const room = item ? leftoverQuantity(item, prev) : 0;
          const add = Math.min(delta, room);
          qty.set(l.productionOrderItemId, qty.get(l.productionOrderItemId) + add);
          delta -= add;
        });
      } else {
        [...inCell].reverse().forEach((l) => {
          if (delta >= 0) return;
          const take = Math.min(-delta, qty.get(l.productionOrderItemId));
          qty.set(l.productionOrderItemId, qty.get(l.productionOrderItemId) - take);
          delta += take;
        });
      }
      const lines = t.lines
        .map((l) => (qty.has(l.productionOrderItemId) ? { ...l, quantity: qty.get(l.productionOrderItemId) } : l))
        .filter((l) => l.quantity > 0);
      return { ...t, lines };
    }));
  }, [editTasks, itemById]);

  /** Quita de la tarea una o varias líneas (una fila de la tabla). */
  const removeLine = useCallback((clientId, itemIds) => {
    const set = new Set([].concat(itemIds));
    editTasks((prev) => prev.map((t) => (t.clientId === clientId
      ? { ...t, lines: t.lines.filter((l) => !set.has(l.productionOrderItemId)) }
      : t)));
  }, [editTasks]);

  /**
   * Mueve una o varias líneas enteras (una fila de la tabla) a otra tarea de la misma OP o
   * consolidada, o a una nueva con target = "new".
   */
  const moveLine = useCallback((clientId, itemIds, target) => {
    const set = new Set([].concat(itemIds));
    editTasks((prev) => {
      const from = prev.find((t) => t.clientId === clientId);
      const moving = from ? from.lines.filter((l) => set.has(l.productionOrderItemId)) : [];
      if (!from || moving.length === 0) return prev;
      let next = prev.map((t) => (t.clientId === clientId
        ? { ...t, lines: t.lines.filter((l) => !set.has(l.productionOrderItemId)) }
        : t));
      if (target === "new") {
        const order = orders.find((o) => o.id === from.orderId);
        // Si lo que se mueve pasa de 4 h, se parte en varias tareas en vez de perder unidades.
        next = [...next, ...(from.groupId
          ? packGroupLines(moving.map((l) => ({ ...l, orderId: l.orderId || from.orderId, orderCode: l.orderCode || from.orderCode })), orders)
          : packOrderLines(order, moving.map((l) => ({ item: { ...l }, quantity: l.quantity }))))];
      } else {
        next = next.map((t) => {
          if (t.clientId !== target) return t;
          let lines = t.lines;
          moving.forEach((line) => {
            const same = lines.find((l) => l.productionOrderItemId === line.productionOrderItemId);
            lines = same
              ? lines.map((l) => (l === same ? { ...l, quantity: l.quantity + line.quantity } : l))
              : [...lines, line];
          });
          return { ...t, lines };
        });
      }
      return sortTasksBySelection(next, orders, ids);
    });
  }, [editTasks, orders, ids]);

  /** Agrega a una tarea todo lo que queda de un producto de su OP (o de su OP consolidada). */
  const addItem = useCallback((clientId, itemId) => {
    const found = itemIndex.get(itemId);
    if (!found) return;
    const { item, order: owner } = found;
    editTasks((prev) => {
      const qty = leftoverQuantity(item, prev);
      if (qty <= 0) return prev;
      return prev.map((t) => {
        if (t.clientId !== clientId) return t;
        const same = t.lines.find((l) => l.productionOrderItemId === itemId);
        if (same) return { ...t, lines: t.lines.map((l) => (l === same ? { ...l, quantity: l.quantity + qty } : l)) };
        // En una tarea de consolidada cada línea recuerda su OP.
        const tagged = t.groupId && owner ? { ...item, orderId: owner.id, orderCode: owner.code } : item;
        return { ...t, lines: [...t.lines, lineFromItem(tagged, qty)] };
      });
    }, { keepEmpty: true });
  }, [editTasks, itemIndex]);

  /** Tarea vacía para una OP. Devuelve su clientId para abrirla. */
  const newTask = useCallback((orderId) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return null;
    const clientId = `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const task = {
      clientId, orderId: order.id, orderCode: order.code, family: order.family || null,
      onlineSale: !!order.onlineSale, kioskClient: isPriorityOrder(order) && !order.onlineSale,
      luisFelipe: !!order.luisFelipe,
      groupId: order.groupId || null, groupCode: order.groupCode || null,
      customerName: order.customerName || null, lines: [],
    };
    editTasks((prev) => sortTasksBySelection([...prev, task], orders, ids), { keepEmpty: true });
    return clientId;
  }, [orders, ids, editTasks]);

  /** «Arreglar sola»: deja la tarea en 4 h y pasa el excedente a tareas nuevas. */
  const fixTask = useCallback((clientId) => {
    editTasks((prev) => {
      const task = prev.find((t) => t.clientId === clientId);
      const order = orders.find((o) => o.id === task?.orderId);
      if (!task || !order) return prev;
      if (isConsolidatedTask(task)) {
        // Se vuelve a repartir en tareas de hasta 4 h con las órdenes de la consolidada.
        const parts = packGroupLines(task.lines.map((l) => ({
          ...l, orderId: l.orderId || task.orderId, orderCode: l.orderCode || task.orderCode,
        })), orders);
        const at = prev.indexOf(task);
        return [...prev.slice(0, at), ...parts, ...prev.slice(at + 1)];
      }
      const { task: fixed, extra } = splitOverflow(task, order);
      return sortTasksBySelection(prev.map((t) => (t.clientId === clientId ? fixed : t)).concat(extra), orders, ids);
    });
  }, [editTasks, orders, ids]);

  // ------------------------------------------------------------ Carga del día
  /** Horas que cuentan contra las mesas: lo fijo (solo OPCK; las OPL no cuentan) y lo agregado. */
  const hours = useMemo(() => {
    let fixed = 0;
    let added = 0;
    let online = 0;
    tasks.forEach((t) => {
      if (t.onlineSale) online += t.lines.reduce((s, l) => s + l.quantity * (l.prdTimePerUnit || 0.1), 0);
      else if (isFixedTask(t)) fixed += taskBaseHours(t);
      else added += taskBaseHours(t);
    });
    return { fixed, added, online, base: fixed + added };
  }, [tasks]);
  const planLoad = useMemo(() => capacityStatus(hours.base, capacity), [hours.base, capacity]);
  /** Lo fijo va aunque el día se pase; el tope solo frena cuando hay horas de otras órdenes. */
  const dayBlocked = planLoad.level === "over" && hours.added > EPS;

  // ------------------------------------------------------------ Revisar
  const payloadContext = useCallback((datesOverride) => ({
    anchorDate: date, orderPriorities, dates: datesOverride || dates, defaultDate: nextWorkdayYmd(date),
  }), [date, orderPriorities, dates]);

  const runPreview = useCallback(async (datesOverride) => {
    const seq = ++previewSeq.current;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await previewDayPlan(buildDayPlanPayload(tasks, payloadContext(datesOverride)));
      if (seq === previewSeq.current) setPreview(res);
      return res;
    } catch (err) {
      if (seq === previewSeq.current) setPreviewError(err.message);
      return null;
    } finally {
      if (seq === previewSeq.current) setPreviewLoading(false);
    }
  }, [tasks, payloadContext]);

  /** Abre o cierra «Cambiar el día de alguna tarea»; al abrir calcula la propuesta. */
  const toggleReview = useCallback(() => {
    if (!reviewOpen && tasks.length > 0) runPreview();
    setReviewOpen(!reviewOpen);
  }, [reviewOpen, runPreview, tasks.length]);

  const changeTaskDate = useCallback((clientId, ymd) => {
    const next = { ...dates, [clientId]: ymd };
    setDates(next);
    runPreview(next);
  }, [dates, runPreview]);

  const previewByClientId = useMemo(() => {
    const m = {};
    (preview?.tasks || []).forEach((t) => { m[t.clientId] = t; });
    return m;
  }, [preview]);

  // ------------------------------------------------------------ Crear
  /**
   * Un clic: calcula la propuesta y, si nada lo impide, crea las tareas enseguida. Solo cuando el
   * servidor bloquea algo se abre la revisión con el motivo de cada tarea.
   */
  const createTasks = useCallback(async ({ acceptChanges = false } = {}) => {
    if (tasks.length === 0) return;
    setConfirming(true);
    setConfirmError(null);
    try {
      // Siempre con una propuesta recién calculada: la carga de las mesas cambia durante el día.
      const pv = await runPreview();
      if (!pv) {
        setConfirmError({ code: "ERROR", message: "No se pudo calcular la propuesta. Intente otra vez." });
        return;
      }
      if (pv.blocked) {
        setReviewOpen(true);
        setConfirmError({
          code: "PLAN_BLOCKED",
          message: "Hay tareas que no se pueden crear. Abajo está el motivo de cada una; corríjalas y vuelva a crear.",
        });
        return;
      }
      const res = await confirmDayPlan(buildDayPlanPayload(tasks, {
        ...payloadContext(), planFingerprint: pv.planFingerprint, acceptChanges,
      }));
      setResult(res);
      setReviewOpen(false);
      writeDraft(null);
      sheetCache.current = {};
      showSuccess(`${contar(res?.created?.length || tasks.length, "tarea creada", "tareas creadas")}.`);
      loadOrders({ keepTasks: true });
    } catch (err) {
      const code = err.body?.code;
      if (err.status === 409 && code === "PLAN_CHANGED") {
        if (err.body?.preview) setPreview(err.body.preview);
        setReviewOpen(true);
        setConfirmError({
          code,
          message: "La carga de las mesas cambió en este momento. Recalculé la propuesta: revísela y cree las tareas otra vez.",
        });
      } else if (err.status === 409 && code === "QTY_UNAVAILABLE") {
        await loadOrders();
        setNotice("Alguien más ya tomó unidades de algunos productos. Actualicé las cantidades: revise y cree las tareas otra vez.");
      } else if (err.status === 409 && code === "CAPACITY_EXCEEDED") {
        setConfirmError({
          code,
          message: err.message || "Lo agregado de otras órdenes ya no cabe en las mesas de ese día. Quite productos o déjelos para otro día.",
        });
      } else if (err.status === 409 && code === "LOCK_TIMEOUT") {
        setConfirmError({ code, message: "El sistema está ocupado con otro reparto. No se creó ninguna tarea; intente otra vez." });
      } else {
        if (err.body?.preview) { setPreview(err.body.preview); setReviewOpen(true); }
        setConfirmError({ code: code || "ERROR", message: err.message || "No se pudieron crear las tareas." });
      }
    } finally {
      setConfirming(false);
    }
  }, [tasks, runPreview, payloadContext, loadOrders]);

  // -------------------------------------------------------------- Otro grupo
  const startOver = useCallback(() => {
    setDates({});
    setResult(null);
    invalidatePreview();
    setNotice(null);
    setReviewOpen(false);
    setAddedIds([]);
    setExcludedFixed([]);
    excludedRef.current = [];
    setTasks([]);
    writeDraft(null);
    loadOrders({ base: [] });
  }, [loadOrders, invalidatePreview]);

  // ------------------------------------------------------------ Hoja del día
  /** Modelo de la hoja con las tareas ya guardadas de ese día (lo mismo que arma el Centro). */
  const loadSheetModel = useCallback(async (ymd) => {
    const [tasksOfDay, productionOrders, countRes, supRes] = await Promise.all([
      getTasksByDate(ymd),
      getProductionOrders({ cached: true }),
      getDeskCountForDate(ymd).catch(() => null),
      getDeskSupervisorsForDate(ymd).catch(() => null),
    ]);
    const center = buildTableCenterTasks(Array.isArray(tasksOfDay) ? tasksOfDay : [], productionOrders);
    return buildProductionTasksSheetPrintModel(getOrganizerDayDeskTasks(center, ymd), productionOrders, {
      workDateYmd: ymd,
      deskSupervisorByDesk: supervisorMap(supRes),
      numDesksForLegend: countRes?.numDesks,
      specialDesks: countRes?.specialDesks,
    });
  }, []);

  const sheetFor = useCallback(async (ymd, { fresh = false } = {}) => {
    if (!fresh && sheetCache.current[ymd]) return sheetCache.current[ymd];
    const model = await loadSheetModel(ymd);
    sheetCache.current[ymd] = model;
    return model;
  }, [loadSheetModel]);

  /**
   * Datos de «Descargar OPs» para un día: las OPs con tareas ese día (con o sin mesa) y el
   * catálogo de órdenes para armar el lote. Es la hoja que se baja al terminar de armar el día.
   */
  const loadOpsDownload = useCallback(async (ymd) => {
    const [tasksOfDay, productionOrders] = await Promise.all([
      getTasksByDate(ymd),
      getProductionOrders({ cached: true }),
    ]);
    const center = buildTableCenterTasks(Array.isArray(tasksOfDay) ? tasksOfDay : [], productionOrders);
    return {
      date: ymd,
      orders: mergeOrdersForDownload(productionOrders, []),
      dayDeskTasks: getOrganizerDayDeskTasks(center, ymd),
    };
  }, []);

  const downloadSheet = useCallback(async (ymd = date) => {
    try {
      const model = await sheetFor(ymd, { fresh: true });
      downloadProductionTasksSheetExcel(model, `hoja_mesas_${String(ymd).replace(/-/g, "")}.xlsx`);
    } catch (err) {
      showError(err.message || "No se pudo preparar la hoja.");
    }
  }, [date, sheetFor]);

  const printSheet = useCallback(async (ymd = date) => {
    try {
      const model = await sheetFor(ymd);
      openProductionTasksSheetPrintWindow(model, `Hoja de mesas — organizador ${formatDateGt(ymd)}`);
    } catch (err) {
      showError(err.message || "No se pudo preparar la hoja.");
    }
  }, [date, sheetFor]);

  // Con las tareas recién creadas, la hoja se prepara de antemano: abrir la ventana de
  // impresión después de esperar al servidor lo bloquea el navegador.
  useEffect(() => {
    if (!result) return;
    const days = new Set([date, ...((result.created || []).map((c) => c.scheduledDate).filter(Boolean))]);
    days.forEach((d) => { sheetFor(d, { fresh: true }).catch(() => {}); });
  }, [result, date, sheetFor]);

  // ------------------------------------------------------------ Borrador
  useEffect(() => {
    if (result || loading) return;
    writeDraft({ date, addedIds, excludedFixed, tasks });
  }, [date, addedIds, excludedFixed, tasks, result, loading]);

  return {
    // fecha
    date, setDate, weekend, goToMonday,
    // órdenes
    orders, priorityOrders, otherOrders, selectedOrders, hasMoreOrders: totalElements > ORDERS_PAGE_SIZE,
    loading, loadError, loadOrders, ensureItems,
    // lo fijo
    excludedFixed, toggleFixed, fixedLeftovers, restoreFixed,
    // agregar de otras órdenes
    addedIds, setPlannedQty, addWholeOrder, addWhatFits, removeOrder,
    // capacidad del día
    capacity, planLoad, hours, dayBlocked,
    // tareas
    tasks, notice, setNotice, setCellQty, removeLine, moveLine, addItem, newTask, fixTask, itemById,
    // revisión
    preview, previewLoading, previewError, previewByClientId, dates, runPreview, changeTaskDate,
    reviewOpen, toggleReview,
    // crear
    createTasks, confirm: createTasks, confirming, confirmError, result, startOver,
    // hoja
    downloadSheet, printSheet, loadOpsDownload,
  };
}
