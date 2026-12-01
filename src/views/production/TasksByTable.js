import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Card,
  CardHeader,
  CardBody,
  Row,
  Col,
  Table,
  Badge,
  Input,
  Label,
  Button,
  FormGroup,
  Alert,
  Modal,
  ModalBody,
  ModalHeader,
  ModalFooter,
  Spinner,
  Nav,
  NavItem,
  NavLink,
  UncontrolledDropdown,
  DropdownToggle,
  DropdownMenu,
  DropdownItem,
} from "reactstrap";
import DatePickerField from "components/common/DatePickerField";
import {
  getTasks,
  getBoardTasks,
  updateTaskStatus,
  pauseTask,
  resumeTask,
  cancelTask,
  forgiveTaskDelay,
  toggleDieCut,
  setLeatherDelivery,
  setTaskItemLeatherDelivery,
  autoAssignTaskDesk,
  getDaySaleCandidates,
  addDaySaleItemsToTask,
  getBlockedLeatherLines,
  getDaySalesSummary,
  getOplDispatchSummary,
} from "services/taskService";
import { getProductionOrders } from "services/productionOrderService";
import {
  isCinchoOrderType,
  orderHasOnlyCinchoLineItems,
  buildTableCenterTasks,
} from "utils/cinchoProductionHelper";
import { showSuccess, showError } from "utils/notificationHelper";
import TaskTicketPrint from "./TaskTicketPrint";
import TaskReasonModal from "components/production/TaskReasonModal";
import ConsolidatedOrdersModal from "components/production/ConsolidatedOrdersModal";
import { getProductionOrderGroups } from "services/productionOrderGroupService";
import TaskHistoryModal from "components/production/TaskHistoryModal";
import TaskAddItemsModal from "components/production/TaskAddItemsModal";
import DownloadOpsModal, { mergeOrdersForDownload } from "components/production/DownloadOpsModal";
import { taskSkipsMaterials } from "utils/materialRequirementHelper";
import { formatDateGt, formatDateTimeGt, getTodayYmdGuatemala, isWeekendYmd, shiftYmdGuatemala } from "utils/dateTimeHelper";
import { openOplDispatchSummaryPrintWindow, downloadOplDispatchSummaryExcel } from "utils/oplDispatchSummaryExport";
import { openProductionTasksSheetPrintWindow, downloadProductionTasksSheetExcel } from "utils/productionTasksSheetPrintHtml";
import { buildProductionTasksSheetPrintModel } from "utils/productionTasksSheetPrintData";
import { getOrganizerDayDeskTasks, getOrganizerDayBoletaTasks, isCarryOverTask } from "utils/organizerDayTasks";
import { getDeskSupervisorsForDate, replaceDeskSupervisorsForDate } from "services/deskSupervisorService";
import {
  getDeskCountForDate,
  replaceDeskCountForDate,
  listSpecialDesks,
  saveSpecialDesk,
  deactivateSpecialDesk,
} from "services/deskCountService";
import {
  deskDisplayLabel as deskDisplayLabelBase,
  deskNumbersWithSpecial,
  findSpecialDesk,
} from "utils/deskSupervisorDisplay";
import {
  cinchoDayFromApi,
  filterPendingCinchoRows,
  orderWorkAnchorYmd,
} from "utils/cinchoDayBoardHelper";
import { getCinchoDay } from "services/cinchoProductionService";
import {
  setCinchoDayDelivered,
  setCinchoDayWorkStatus,
} from "services/cinchoDayStatusService";
import CinchosDayBoard from "./CinchosDayBoard";
import RedistributeBoard from "./components/RedistributeBoard";
import DieCutListPanel from "./dayboard/DieCutListPanel";
import LateTasksPanel from "./dayboard/LateTasksPanel";
import useCutAndLate from "./dayboard/useCutAndLate";
import DayCapacityBar from "./dayplanner/DayCapacityBar";
import { capacityStatus, dayCapacity, parseConsolidated } from "utils/dayPlanHelper";
import { useAuth } from "contexts/AuthContext";
import useMoveTaskItem from "./hooks/useMoveTaskItem";
import useLeatherByMaterials from "hooks/useLeatherByMaterials";
import { MAX_HOURS_PER_DESK, getTaskBaseHours, getTaskExtraHours } from "utils/taskHoursHelper";
import { formatProductionDuration, workingMinutesBetween } from "utils/productionTimeHelper";

/** En tarjetas con fondo claro: Paper fuerza texto blanco en `.badge`, lo que deja cantidades ilegibles. */
const BADGE_READABLE_ON_LIGHT = {
  color: "#111827",
  backgroundColor: "#fff",
  border: "1px solid rgba(0,0,0,0.2)",
  fontWeight: 600,
};

/**
 * Estilos del tablero de mesas. Se aislan bajo `.tbs` para no alterar otras vistas y
 * conviven con Paper Dashboard: solo ajustan densidad, jerarquia y estados.
 */
const STATION_STYLESHEET = `
  .tbs {
    --tbs-line: #e9ecef;
    --tbs-line-soft: #f1f3f5;
    --tbs-muted: #8b9096;
    --tbs-ink: #32363b;
    --tbs-accent: #51cbce;
  }

  /* ---------- Tablero ----------
     Columnas CSS en vez de rejilla: con la rejilla, todas las mesas de una fila
     adoptan la altura de la más cargada y dejan huecos enormes. Aquí las tarjetas
     fluyen y rellenan el espacio, sin filas y sin coste de reflow. */
  .tbs-pill { border-radius: 999px; padding: 2px 10px; font-weight: 600; background: #f1f3f5; color: #32363b; }
  .tbs-pill--warn { background: #fff3cd; color: #7a5a00; }
  .tbs-pill--bad { background: #fde2dc; color: #a3300f; }
  .tbs-pill--info { background: #dff3f9; color: #0b5c75; }
  .tbs-grid { display: grid; gap: 16px; align-items: stretch; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
  .tbs-grid .tbs-board-item { margin-bottom: 0; }
  .tbs-grid .tbs-board-item > .tbs-desk { height: 100%; }
  /* Mesas del día: una mesa por columna, de izquierda a derecha en orden; si no caben,
     se desplaza en horizontal. Cada columna crece hacia abajo con sus tareas. */
  .tbs-cols { display: flex; gap: 12px; align-items: flex-start; overflow-x: auto; padding-bottom: 8px; }
  .tbs-cols > .tbs-board-item { flex: 1 0 300px; max-width: 380px; margin-bottom: 0; }
  @media (max-width: 575px) { .tbs-cols > .tbs-board-item { flex-basis: 82vw; } }
  .tbs-board { column-gap: 16px; column-count: 1; }
  .tbs-board-item { break-inside: avoid; page-break-inside: avoid; margin-bottom: 16px; }
  @media (min-width: 768px)  { .tbs-board { column-count: 2; } }
  @media (min-width: 1200px) { .tbs-board { column-count: 3; } }
  @media (min-width: 1600px) { .tbs-board { column-count: 4; } }

  /* ---------- Tarjeta de mesa ---------- */
  .tbs-desk {
    border: 1px solid var(--tbs-line);
    border-radius: 10px;
    background: #fff;
    box-shadow: 0 1px 2px rgba(16,24,40,.04);
    overflow: hidden;
    transition: box-shadow .18s ease;
  }
  .tbs-desk:hover { box-shadow: 0 4px 14px rgba(16,24,40,.07); }
  .tbs-desk-top {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 9px 12px 8px;
    border-bottom: 1px solid var(--tbs-line-soft);
  }
  .tbs-desk-name { font-size: 12.5px; font-weight: 700; color: var(--tbs-ink); letter-spacing: -.01em; }
  .tbs-desk-load { font-size: 10.5px; color: var(--tbs-muted); white-space: nowrap; }
  .tbs-desk-load b { color: var(--tbs-ink); font-weight: 700; }
  .tbs-desk-bar { height: 3px; background: var(--tbs-line-soft); }
  .tbs-desk-bar > i { display: block; height: 100%; transition: width .35s ease; }
  .tbs-desk-body { padding: 9px; }

  /* ---------- Tarjeta de tarea ---------- */
  .tbs-task {
    position: relative;
    border: 1px solid var(--tbs-line);
    border-radius: 8px;
    background: #fff;
    padding: 9px 11px 9px 13px;
    margin-bottom: 7px;
    cursor: pointer;
    transition: box-shadow .16s ease, transform .16s ease, border-color .16s ease;
  }
  .tbs-task::before {
    content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px;
    border-radius: 0 3px 3px 0; background: var(--tbs-state, #ced4da);
  }
  .tbs-task:last-child { margin-bottom: 0; }
  .tbs-task:hover { border-color: #d3dade; box-shadow: 0 3px 12px rgba(16,24,40,.08); transform: translateY(-1px); }
  .tbs-task:focus-visible { outline: 2px solid var(--tbs-accent); outline-offset: 2px; }
  .tbs-task--cancelled { opacity: .6; }

  .tbs-task-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 4px 8px; }
  .tbs-task-prod {
    font-size: 12.5px; font-weight: 700; color: var(--tbs-ink);
    line-height: 1.3; min-width: 0; letter-spacing: -.01em;
  }
  .tbs-task-prod .tbs-color { font-weight: 500; color: var(--tbs-muted); }
  .tbs-qty {
    flex-shrink: 0; font-size: 10px; font-weight: 700; color: var(--tbs-ink);
    background: #f4f6f7; border: 1px solid var(--tbs-line);
    border-radius: 5px; padding: 2px 7px; white-space: nowrap;
  }
  .tbs-task-sub {
    display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
    margin-top: 3px; font-size: 10px; color: var(--tbs-muted);
  }
  .tbs-op {
    font-weight: 700; color: #5b6167; background: #f4f6f7;
    border-radius: 4px; padding: 1px 6px; letter-spacing: .01em;
  }
  .tbs-carry {
    margin-top: 4px; font-size: 10px; font-weight: 700; color: #7a4b00;
    background: #fff3d6; border: 1px solid #f3d37a; border-radius: 4px; padding: 2px 6px;
  }

  /* Paper Dashboard pone margin: 10px 1px a .btn (_buttons.scss:9) y margin-bottom: 5px
     a .badge (_badges.scss:11). Dentro de la tarjeta eso separa las filas hasta 20px y
     rompe la densidad del tablero. */
  .tbs-task .btn,
  .tbs-task .badge,
  .tbs-desk .btn,
  .tbs-desk .badge { margin: 0; }

  /* Fases */
  .tbs-phases { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-top: 8px; }
  .tbs-phases > * { display: inline-flex; align-items: center; gap: 4px; }
  .tbs-phases .badge { font-size: 9px; padding: 3px 7px; border-radius: 5px; font-weight: 600; }
  .tbs-phases .btn { font-size: 9px; padding: 2px 8px; line-height: 1.5; border-radius: 5px; font-weight: 600; }

  /* Pie en dos filas: la columna de mesa es estrecha y una sola fila recortaba
     los botones de estado en cuanto entraban tres o mas. */
  .tbs-task-foot { margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--tbs-line-soft); }
  /* Todo puede envolverse: en columnas muy estrechas los controles bajan de línea
     en lugar de salirse de la tarjeta. */
  .tbs-foot-top {
    display: flex; align-items: center; justify-content: space-between;
    flex-wrap: wrap; gap: 6px 8px; margin-bottom: 7px;
  }
  .tbs-time { font-size: 11px; font-weight: 700; color: var(--tbs-ink); white-space: nowrap; }
  .tbs-time small { font-weight: 500; color: var(--tbs-muted); }
  .tbs-side { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; margin-left: auto; }

  /* Acciones de estado: ocupan el ancho y reparten, nunca se salen */
  .tbs-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
  .tbs-actions > div { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; width: 100%; }
  .tbs-actions .btn {
    font-size: 10px; padding: 4px 10px; line-height: 1.45; border-radius: 5px;
    font-weight: 600; flex: 1 1 auto; min-width: 0; white-space: nowrap;
  }

  /* Botón "Del día": accion frecuente, necesita etiqueta legible */
  .tbs-day-btn {
    display: inline-flex; align-items: center; gap: 4px;
    font-size: 9.5px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase;
    color: #8a6a00; background: #fff8e6; border: 1px solid #f2dfa8;
    border-radius: 5px; padding: 3px 8px; line-height: 1.5; white-space: nowrap;
    transition: background .15s ease, border-color .15s ease;
  }
  .tbs-day-btn:hover { background: #fdefc9; border-color: #e8cd85; color: #7a5d00; }

  .tbs-icon-btn {
    border: 1px solid var(--tbs-line); background: #fff; color: #7a8085;
    border-radius: 5px; width: 25px; height: 23px; padding: 0; line-height: 1;
    display: inline-flex; align-items: center; justify-content: center; font-size: 11px;
    transition: background .15s ease, color .15s ease, border-color .15s ease;
  }
  .tbs-icon-btn:hover { background: #f4f6f7; color: var(--tbs-ink); border-color: #d3dade; }

  /* Pie de carga progresiva: señala que faltan tareas y las trae al acercarse */
  .tbs-more {
    display: flex; align-items: center; justify-content: center; gap: 7px;
    width: 100%; border: 1px dashed var(--tbs-line); border-radius: 7px;
    background: transparent; color: var(--tbs-muted); padding: 7px; margin-top: 2px;
    font-size: 10.5px; font-weight: 600;
    transition: background .15s ease, color .15s ease, border-color .15s ease;
  }
  .tbs-more:hover { background: #f7f9fa; color: var(--tbs-ink); border-color: #ccd2d7; }
  .tbs-spin {
    width: 11px; height: 11px; border-radius: 50%;
    border: 2px solid var(--tbs-line); border-top-color: var(--tbs-accent);
    animation: tbs-rot .7s linear infinite;
  }
  @keyframes tbs-rot { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .tbs-spin { animation: none; } }

  /* ---------- Selector de jornada ---------- */
  .tbs-days { display: flex; gap: 7px; overflow-x: auto; padding: 2px 0 6px; scrollbar-width: none; }
  .tbs-days::-webkit-scrollbar { height: 0; }
  .tbs-day {
    flex: 0 0 auto; min-width: 66px; border: 1px solid var(--tbs-line); background: #fff;
    border-radius: 9px; padding: 6px 10px; text-align: center; cursor: pointer;
    box-shadow: 0 1px 2px rgba(16,24,40,.03);
    transition: border-color .16s ease, background .16s ease, box-shadow .16s ease, transform .16s ease;
  }
  .tbs-day:hover { border-color: #bfe2e3; background: #f8fdfd; transform: translateY(-1px); }
  .tbs-day--on {
    border-color: var(--tbs-accent); background: #edfafa;
    box-shadow: 0 0 0 1px var(--tbs-accent) inset, 0 2px 8px rgba(81,203,206,.18);
  }
  .tbs-day--today .tbs-day-dow { color: var(--tbs-accent); }
  .tbs-day-dow { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .07em; color: var(--tbs-muted); }
  .tbs-day-num { font-size: 16px; font-weight: 700; line-height: 1.2; color: var(--tbs-ink); }
  .tbs-day-count { font-size: 9px; color: var(--tbs-muted); white-space: nowrap; }

  /* ---------- Detalle ---------- */
  .tbs-modal .modal-content { border: 0; border-radius: 12px; overflow: hidden; box-shadow: 0 18px 50px rgba(16,24,40,.18); }
  .tbs-modal .modal-header { border-bottom: 0; padding: 0; display: block; }
  .tbs-modal .modal-body { padding: 18px 22px 22px; }
  .tbs-modal .modal-footer { border-top: 1px solid var(--tbs-line-soft); padding: 12px 22px; }

  .tbs-dtl-head { padding: 16px 22px 14px; border-bottom: 1px solid var(--tbs-line-soft); position: relative; }
  .tbs-dtl-head::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: var(--tbs-state, #ced4da); }
  .tbs-dtl-code { font-size: 19px; font-weight: 700; letter-spacing: -.02em; color: var(--tbs-ink); line-height: 1.2; }
  .tbs-dtl-sub { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
  .tbs-pill {
    font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em;
    border-radius: 20px; padding: 3px 11px; border: 1px solid transparent;
  }

  .tbs-detail-sec {
    font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .09em;
    color: var(--tbs-muted); margin: 20px 0 10px; display: flex; align-items: center; gap: 8px;
  }
  .tbs-detail-sec::after { content: ""; flex: 1; height: 1px; background: var(--tbs-line-soft); }
  .tbs-detail-sec:first-child { margin-top: 0; }

  .tbs-detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px 22px; }
  .tbs-detail-grid .lbl { font-size: 9.5px; text-transform: uppercase; letter-spacing: .05em; color: var(--tbs-muted); margin-bottom: 1px; }
  .tbs-detail-grid .val { font-size: 13px; font-weight: 600; color: var(--tbs-ink); overflow-wrap: anywhere; }

  .tbs-item-row {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
    background: #f8fafb; border: 1px solid var(--tbs-line-soft);
    border-radius: 7px; padding: 8px 11px; margin-bottom: 6px; font-size: 12.5px;
  }
  .tbs-item-row:last-child { margin-bottom: 0; }

  .tbs-flag { display: flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 600; color: var(--tbs-ink); }
  .tbs-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }

  @media (max-width: 576px) {
    .tbs-detail-grid { grid-template-columns: minmax(0,1fr); }
    .tbs-task-foot { flex-wrap: wrap; }
  }
`;

/** Día laboral anterior o siguiente: sábado y domingo no se produce. */
const stepWorkday = (ymd, dir) => {
  let d = shiftYmdGuatemala(ymd, dir);
  for (let i = 0; i < 3 && isWeekendYmd(d); i += 1) d = shiftYmdGuatemala(d, dir);
  return d;
};

function TasksByTable() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tasks, setTasks] = useState([]);
  /**
   * `loading` es solo la primera carga, cuando todavia no hay nada que pintar.
   * `refreshing` es el refresco en segundo plano: el tablero se queda en pantalla
   * y el aviso va en la cabecera, para no perder la vista ni el scroll.
   */
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /** { [taskId]: nuevoEstado } mientras el cambio esta en vuelo. */
  const [statusChanging, setStatusChanging] = useState({});
  // Pausar, cancelar y perdonar un atraso piden motivo; el historial se abre desde la tarjeta.
  const [reasonDialog, setReasonDialog] = useState(null); // { task, kind: "pause" | "cancel" | "forgive" }
  const [reasonBusy, setReasonBusy] = useState(false);
  const [historyTask, setHistoryTask] = useState(null);
  const [addItemsTask, setAddItemsTask] = useState(null);
  /** Carga de órdenes de producción: alimenta las mesas de cinchos y el filtro por OP. */
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [error, setError] = useState("");
  const [deskConfigWarning, setDeskConfigWarning] = useState("");
  const [activeTab, setActiveTab] = useState("board"); // "board" | "late"
  const [moveMode, setMoveMode] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  // Los listados de Por cortar y Atrasadas se piden al abrir su pestaña; el tablero trae solo los conteos.
  const late = useCutAndLate({ autoLoad: false });
  /** Conteos que manda el servidor con el tablero (null si todavía usa el listado completo). */
  const [boardCounts, setBoardCounts] = useState(null);
  /** true = el servidor tiene /tasks/board; false = se usa el listado completo; null = aún no se sabe. */
  const boardModeRef = useRef(null);
  const dayRef = useRef(getTodayYmdGuatemala());
  /** Las órdenes de producción tardan decenas de segundos: solo se piden cuando alguien las necesita. */
  const [ordersReady, setOrdersReady] = useState(false);
  const ordersPromiseRef = useRef(null);
  const [showCinchos, setShowCinchos] = useState(false);
  /** OP consolidadas activas: el modal para crearlas y, por OP, a cuál pertenece (para cinchos). */
  const [showConsolidated, setShowConsolidated] = useState(false);
  const [orderGroups, setOrderGroups] = useState([]);
  const loadOrderGroups = useCallback(() => {
    getProductionOrderGroups().then((g) => setOrderGroups(Array.isArray(g) ? g : [])).catch(() => setOrderGroups([]));
  }, []);
  useEffect(() => { loadOrderGroups(); }, [loadOrderGroups]);
  const groupByOrderId = useMemo(() => {
    const m = {};
    orderGroups.forEach((g) => (g.orders || []).forEach((o) => { m[o.id] = g; }));
    return m;
  }, [orderGroups]);
  const [pendingSheet, setPendingSheet] = useState(null);
  // Mover líneas entre mesas y fechas solo lo hacen administración y producción.
  const { hasAnyRole } = useAuth();
  const canRedistribute = hasAnyRole(["ADMIN", "ADMINISTRADOR", "PRODUCCION"]);
  // Perdonar un atraso (devuelve la comisión) solo lo aprueba el jefe.
  const canForgiveDelay = hasAnyRole(["ADMIN"]);
  const [filterDesk, setFilterDesk] = useState("");
  const [filterDate, setFilterDate] = useState(getTodayYmdGuatemala());
  const [searchTerm, setSearchTerm] = useState("");
  const [printTaskId, setPrintTaskId] = useState(null);
  const [printBatchTaskIds, setPrintBatchTaskIds] = useState(null);
  const [printSupervisorByDesk, setPrintSupervisorByDesk] = useState(null);
  const [numDesks, setNumDesks] = useState(12);
  /** Mesas especiales activas (maquila): fuera de 1..numDesks, solo reciben tareas a mano. */
  const [specialDesks, setSpecialDesks] = useState([]);
  /** Borrador de la mesa de maquila en el modal de mesas. */
  const [maquilaDraft, setMaquilaDraft] = useState({ enabled: false, desk: 12, name: "Maquila", supervisorName: "", prevDesk: null });
  const deskDisplayLabel = (desk, supervisorByDesk) => deskDisplayLabelBase(desk, supervisorByDesk, specialDesks);
  const [workingDesksCount, setWorkingDesksCount] = useState(12);
  const [showQuickGuide, setShowQuickGuide] = useState(false);
  const [showDownloadOpsModal, setShowDownloadOpsModal] = useState(false);
  const [deskSupervisorsByDate, setDeskSupervisorsByDate] = useState({});
  const [showDeskSupervisorsModal, setShowDeskSupervisorsModal] = useState(false);
  const [deskSupervisorModalDate, setDeskSupervisorModalDate] = useState("");
  const [deskSupervisorDraft, setDeskSupervisorDraft] = useState([]);
  const [deskCountDraft, setDeskCountDraft] = useState(12);
  const [savingDeskSupervisors, setSavingDeskSupervisors] = useState(false);
  const [productionOrders, setProductionOrders] = useState([]);
  /** Todas las OP activas para filtro/búsqueda (sin excluir cinchos ni estados intermedios). */
  const [productionOrdersForFilter, setProductionOrdersForFilter] = useState([]);
  /** Órdenes activas OPL/OPCK/OPC (para cuadro cinchos del día). */
  const [productionOrdersForCinchos, setProductionOrdersForCinchos] = useState([]);
  /** Filas de cinchos por día, de `GET /production/cinchos/day` (ya no del listado completo de órdenes). */
  const [cinchoRowsByDate, setCinchoRowsByDate] = useState({});
  const [cinchoDeliveredByDate, setCinchoDeliveredByDate] = useState({});
  const [cinchoWorkStatusByDate, setCinchoWorkStatusByDate] = useState({});
  const [cinchoStatusLoadingByDate, setCinchoStatusLoadingByDate] = useState({});
  const [cinchoSavingKey, setCinchoSavingKey] = useState(null);
  const [showDaySaleModal, setShowDaySaleModal] = useState(false);
  const [daySaleTask, setDaySaleTask] = useState(null);
  const [daySaleCandidates, setDaySaleCandidates] = useState([]);
  const [selectedDaySaleItems, setSelectedDaySaleItems] = useState([]);
  const [loadingDaySaleCandidates, setLoadingDaySaleCandidates] = useState(false);
  const [savingDaySaleItems, setSavingDaySaleItems] = useState(false);
  const [showLeatherModal, setShowLeatherModal] = useState(false);
  // Con la requisición encendida el cuero se entrega en Entrega de Materiales, no desde aquí.
  const { byMaterials: cueroPorMateriales } = useLeatherByMaterials();
  const [leatherTask, setLeatherTask] = useState(null);
  const [selectedLeatherItems, setSelectedLeatherItems] = useState([]);
  const [leatherSelectionCount, setLeatherSelectionCount] = useState("");
  const [savingLeatherItems, setSavingLeatherItems] = useState(false);
  const [blockedLeather, setBlockedLeather] = useState([]);
  const [daySalesSummary, setDaySalesSummary] = useState(null);
  const [oplDispatchSummary, setOplDispatchSummary] = useState(null);

  /** Tarea abierta en el panel de detalle; la tarjeta solo muestra lo esencial. */
  const [detailTask, setDetailTask] = useState(null);
  /**
   * Cuántas tareas se pintan por mesa. Crece sola al acercarse el final de la columna,
   * de modo que una jornada con muchas tareas no monta cientos de tarjetas de golpe
   * ni necesita barras de scroll internas.
   */
  const [deskVisible, setDeskVisible] = useState({});
  const DESK_PAGE = 5;
  /**
   * Tope de la carga automática: a partir de aquí hace falta un clic, para que una mesa
   * muy cargada no estire el tablero varias pantallas sin que el usuario lo pida. El valor
   * es una decisión de interfaz, no una medida: en la copia de coretest hay mesa-días de
   * hasta 20 tareas, así que en esos casos el pie "ver N más" si aparece.
   */
  const DESK_AUTO_MAX = 8;

  const loadDesksCount = useCallback(async () => {
    try {
      const d = filterDate || getTodayYmdGuatemala();
      const res = await getDeskCountForDate(d);
      const count = res.numDesks ?? 12;
      setNumDesks(count);
      setWorkingDesksCount(count);
      setSpecialDesks(Array.isArray(res.specialDesks) ? res.specialDesks : []);
      if (res.isDefault) {
        setDeskConfigWarning(
          `No se pudo leer la configuración de mesas activas; se está usando ${count}. ` +
            `Revisa la configuración general (llaves: MANUFACTURING_NUMBER_OF_TABLES / PRODUCTION_TABLES_COUNT).`
        );
      } else {
        setDeskConfigWarning("");
      }
    } catch {
      /* use default */
    }
  }, [filterDate]);

  /**
   * `GET /api/tasks` devuelve el listado completo y tarda; por eso hay dos modos.
   * En segundo plano (`background`) el tablero no se desmonta: se actualiza en su
   * sitio cuando llegan los datos y el usuario no pierde la vista ni el scroll.
   */
  const loadTasks = useCallback(async ({ background = false } = {}) => {
    const marcar = background ? setRefreshing : setLoading;
    try {
      marcar(true);
      setError("");
      if (boardModeRef.current !== false) {
        try {
          const data = await getBoardTasks(dayRef.current || getTodayYmdGuatemala());
          setTasks(data?.tasks || []);
          setBoardCounts(data?.counts || null);
          boardModeRef.current = true;
          return;
        } catch (err) {
          // Sin endpoint nuevo (404/405/501) se sigue con el listado completo de siempre.
          if (![404, 405, 501].includes(err.status)) throw err;
          boardModeRef.current = false;
          setBoardCounts(null);
        }
      }
      const data = await getTasks();
      setTasks(data || []);
    } catch (err) {
      setError(err.message || "Error al cargar tareas");
    } finally {
      marcar(false);
    }
  }, []);

  const loadDayPlanPanels = useCallback(async () => {
    const day = filterDate || getTodayYmdGuatemala();
    try {
      const [blocked, summary, opl] = await Promise.all([
        getBlockedLeatherLines(),
        getDaySalesSummary(day),
        getOplDispatchSummary(day),
      ]);
      setBlockedLeather(blocked || []);
      setDaySalesSummary(summary || null);
      setOplDispatchSummary(opl || null);
    } catch (err) {
      console.error("Error loading day plan panels:", err);
    }
  }, [filterDate]);

  /**
   * `GET /api/production-orders` tarda decenas de segundos (33,8 s con 1.266 órdenes en
   * la copia de coretest). De el dependen las mesas de cinchos y el filtro por orden, así
   * que el tablero se pinta antes y esos bloques aparecen después: hay que avisarlo o
   * parece que la pantalla ya terminó de cargar.
   */
  const loadProductionOrders = async () => {
    setLoadingOrders(true);
    try {
      const data = await getProductionOrders({ cached: true });
      const activeStatuses = new Set(["PENDING", "IN_PROGRESS", "DRAFT"]);
      const closedStatuses = new Set(["COMPLETED", "CANCELLED", "PRODUCED", "FINISHED", "TERMINATED", "DONE"]);
      const active = (data || []).filter((o) => {
        const status = String(o?.status || "").toUpperCase();
        if (closedStatuses.has(status)) return false;
        if (activeStatuses.size > 0 && status && !activeStatuses.has(status)) return false;
        return true;
      });
      setProductionOrdersForCinchos(
        active.filter((o) => {
          const orderType = String(o?.orderType || "").trim().toUpperCase();
          return (
            orderType === "VENTA_EN_LINEA"
            || orderType === "CLIENTE_KIOSKO"
            || isCinchoOrderType(orderType)
          );
        })
      );
      setProductionOrders(
        active.filter((o) => {
          const orderType = String(o?.orderType || "").trim().toUpperCase();
          const status = String(o?.status || "").toUpperCase();
          if (status === "DRAFT") return false;
          if (isCinchoOrderType(orderType)) return false;
          if (orderHasOnlyCinchoLineItems(o)) return false;
          return true;
        })
      );
      setProductionOrdersForFilter(
        (data || []).filter((o) => String(o?.status || "").toUpperCase() !== "CANCELLED")
      );
    } catch (err) {
      console.error("Error loading production orders:", err);
    } finally {
      setLoadingOrders(false);
      setOrdersReady(true);
    }
  };

  /** Pide las órdenes una sola vez, y solo cuando algo las necesita (cinchos, hoja, descarga de OPs). */
  const ensureOrders = () => {
    if (!ordersPromiseRef.current) ordersPromiseRef.current = loadProductionOrders();
    return ordersPromiseRef.current;
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await loadTasks();
      if (cancelled) return;
      // Servidor sin /tasks/board: se carga todo como antes.
      if (boardModeRef.current === false) {
        ensureOrders();
        late.loadAll();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const first = dayRef.current === filterDate;
    dayRef.current = filterDate;
    if (!first && boardModeRef.current !== false) loadTasks({ background: true });
  }, [filterDate, loadTasks]);

  // Ventas en línea y cuero son tres consultas que casi nadie abre: solo se piden al desplegar el panel.
  useEffect(() => {
    if (showSummary) loadDayPlanPanels();
  }, [showSummary, loadDayPlanPanels]);

  useEffect(() => {
    loadDesksCount();
  }, [filterDate, loadDesksCount]);

  useEffect(() => {
    const orderIdFromUrl = searchParams.get("orderId");
    if (!orderIdFromUrl || productionOrdersForFilter.length === 0) return;
    const exists = productionOrdersForFilter.some((o) => Number(o.id) === Number(orderIdFromUrl));
    if (!exists) return;

    const found = productionOrdersForFilter.find((o) => Number(o.id) === Number(orderIdFromUrl));
    if (found?.code) setSearchTerm(String(found.code));

    const next = new URLSearchParams(searchParams);
    next.delete("orderId");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, productionOrdersForFilter]);

  useEffect(() => {
    if (!showLeatherModal) return;
    setLeatherSelectionCount(String(selectedLeatherItems.length));
  }, [selectedLeatherItems, showLeatherModal]);

  const mapFromSupervisorResponse = useCallback((res) => {
    const m = {};
    (res?.assignments || []).forEach((a) => {
      if (a.desk != null) m[a.desk] = a.supervisorName || "";
    });
    return m;
  }, []);

  const normalizeSupervisorRowsForCount = useCallback((rows, num) => {
    const n = Math.max(1, Math.min(32, Number(num) || 1));
    const byDesk = new Map();
    (rows || []).forEach((r) => {
      const d = Number(r?.desk);
      if (!Number.isFinite(d) || d < 1) return;
      byDesk.set(d, { desk: d, supervisorName: r?.supervisorName || "" });
    });
    const next = [];
    for (let d = 1; d <= n; d++) {
      next.push(byDesk.get(d) || { desk: d, supervisorName: "" });
    }
    return next;
  }, []);

  const refreshDeskSupervisorsForDates = useCallback(
    async (dateStrList) => {
      const unique = [...new Set(dateStrList)].filter(Boolean);
      if (unique.length === 0) return;
      const next = {};
      await Promise.all(
        unique.map(async (d) => {
          try {
            const res = await getDeskSupervisorsForDate(d);
            next[d] = mapFromSupervisorResponse(res);
          } catch {
            // ignore per-date errors
          }
        })
      );
      if (Object.keys(next).length > 0) {
        setDeskSupervisorsByDate((prev) => ({ ...prev, ...next }));
      }
    },
    [mapFromSupervisorResponse]
  );

  // ==================== HANDLERS ====================

  const handleStatusChange = async (taskId, newStatus) => {
    // Un segundo clic mientras el primero viaja duplicaria la petición.
    if (statusChanging[taskId]) return;
    setStatusChanging((prev) => ({ ...prev, [taskId]: newStatus }));
    try {
      const updated = await updateTaskStatus(taskId, newStatus);
      // La tarjeta cambia de estado en cuanto responde el backend (~150 ms).
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      if (updated?.status === "AWAITING_WAREHOUSE") {
        showSuccess("Trabajo terminado en mesa. Pendiente recepción en bodega PT.");
      } else {
        showSuccess("Estado actualizado");
      }
      // Completar libera la mesa y el backend reasígna otras tareas pendientes, así que
      // hace falta releer el listado. Va en segundo plano y sin await: el aviso ya se dio
      // y el tablero sigue en pantalla mientras llega.
      if (newStatus === "COMPLETED" || updated?.status === "AWAITING_WAREHOUSE") {
        loadTasks({ background: true });
      }
    } catch (err) {
      showError(err.message);
    } finally {
      setStatusChanging((prev) => {
        const siguiente = { ...prev };
        delete siguiente[taskId];
        return siguiente;
      });
    }
  };


  // Drag & drop de ítems entre mesas/fechas (optimista + rollback), compartido con el Organizador.
  const handleMoveTaskItem = useMoveTaskItem(setTasks);

  const handleDieCutToggle = async (taskId, currentValue) => {
    if (currentValue) return;
    try {
      const updated = await toggleDieCut(taskId, true);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      showSuccess("Troquelado marcado");
    } catch (err) {
      showError(err.message);
    }
  };

  const handleLeatherDeliveryToggle = async (taskId, currentValue) => {
    if (currentValue) return;
    try {
      const updated = await setLeatherDelivery(taskId, true);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      showSuccess("Cuero entregado");
    } catch (err) {
      showError(err.message);
    }
  };

  const openLeatherDeliveryModal = (task) => {
    if (cueroPorMateriales) {
      navigate(`/admin/materials-tasks?tab=leather&q=${encodeURIComponent(task?.code || "")}`);
      return;
    }
    const query = task?.productionOrderId
      ? `?openDelivery=1&productionOrderId=${task.productionOrderId}`
      : "?openDelivery=1";
    navigate(`/admin/leather-inventory${query}`);
  };

  const toggleLeatherItemSelection = (taskItemId) => {
    setSelectedLeatherItems((prev) =>
      prev.includes(taskItemId)
        ? prev.filter((id) => id !== taskItemId)
        : [...prev, taskItemId]
    );
  };

  const applyLeatherSelectionCount = (rawCount) => {
    const pendingIds = (leatherTask?.items || [])
      .filter((item) => item?.id && !item?.leatherDelivered)
      .map((item) => item.id);
    const max = pendingIds.length;
    const parsed = Number.parseInt(rawCount, 10);
    const safeCount = Number.isFinite(parsed) ? Math.max(0, Math.min(max, parsed)) : 0;
    setSelectedLeatherItems(pendingIds.slice(0, safeCount));
    setLeatherSelectionCount(String(safeCount));
  };

  const handleConfirmLeatherDelivery = async () => {
    if (!leatherTask?.id) return;
    try {
      setSavingLeatherItems(true);
      const items = leatherTask.items || [];
      if (items.length === 0) {
        await handleLeatherDeliveryToggle(leatherTask.id, false);
      } else {
        const deliverableIds = items
          .filter((item) => item?.id && selectedLeatherItems.includes(item.id) && !item.leatherDelivered)
          .map((item) => item.id);
        if (deliverableIds.length === 0) {
          showError("Seleccione al menos un producto pendiente de cuero.");
          return;
        }
        await Promise.all(
          deliverableIds.map((itemId) => setTaskItemLeatherDelivery(leatherTask.id, itemId, true))
        );
        showSuccess(`Cuero entregado para ${deliverableIds.length} producto(s).`);
        await loadTasks({ background: true });
      }
      setShowLeatherModal(false);
      setLeatherTask(null);
      setSelectedLeatherItems([]);
      setLeatherSelectionCount("");
    } catch (err) {
      showError(err.message || "No se pudo registrar la entrega de cuero");
    } finally {
      setSavingLeatherItems(false);
    }
  };

  /**
   * La mesa la elige el backend con la misma regla que usa al troquelar: menor carga con
   * cupo y desempate al azar. Antes se calculaba aquí, sin cupo ni compuerta de troquel,
   * y el backend rechazaba la mitad de los intentos.
   */
  const handleAutoAssignDesk = async (taskId) => {
    try {
      const updated = await autoAssignTaskDesk(taskId);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      showSuccess(`${updated.code || "Tarea"} asignada a Mesa ${updated.desk}`);
    } catch (err) {
      showError(err.message);
    }
  };

  const openDaySaleModal = async (task) => {
    if (!task?.id) return;
    try {
      setLoadingDaySaleCandidates(true);
      setDaySaleTask(task);
      setShowDaySaleModal(true);
      setSelectedDaySaleItems([]);
      const candidates = await getDaySaleCandidates(task.id);
      setDaySaleCandidates(candidates || []);
    } catch (err) {
      showError(err.message || "No se pudieron cargar productos de venta del dia");
      setShowDaySaleModal(false);
    } finally {
      setLoadingDaySaleCandidates(false);
    }
  };

  const toggleDaySaleItem = (productionOrderItemId) => {
    setSelectedDaySaleItems((prev) =>
      prev.includes(productionOrderItemId)
        ? prev.filter((id) => id !== productionOrderItemId)
        : [...prev, productionOrderItemId]
    );
  };

  const handleAddDaySaleItems = async () => {
    if (!daySaleTask?.id || selectedDaySaleItems.length === 0) {
      showError("Seleccione al menos un producto para agregar.");
      return;
    }
    try {
      setSavingDaySaleItems(true);
      const updated = await addDaySaleItemsToTask(daySaleTask.id, selectedDaySaleItems);
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      showSuccess(`Se agregaron ${selectedDaySaleItems.length} producto(s) de venta del dia.`);
      setShowDaySaleModal(false);
      setDaySaleTask(null);
      setDaySaleCandidates([]);
      setSelectedDaySaleItems([]);
    } catch (err) {
      showError(err.message || "No se pudieron agregar productos de venta del dia");
    } finally {
      setSavingDaySaleItems(false);
    }
  };

  const matchesSearchTerm = useCallback((task) => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    const itemsText = (task.items || [])
      .map((i) => `${i.productCode || ""} ${i.productName || ""} ${i.colorName || ""}`)
      .join(" ");
    // Una tarea de OP consolidada se encuentra por la consolidada o por cualquiera de sus órdenes.
    const cons = parseConsolidated(task.observations);
    const lfText = cons ? `${cons.groupCode} ${cons.codes.join(" ")}` : "";
    const searchable = `${task.code || ""} ${task.productionOrderCode || ""} ${lfText} ${task.productName || ""} ${task.productCode || ""} ${task.colorName || ""} ${itemsText}`.toLowerCase();
    return searchable.includes(term);
  }, [searchTerm]);

  // ==================== COMPUTED ====================

  /** Tareas visibles en centro de producción (mesas): sin OPC/cinchos ni líneas cincho. */
  const tableCenterTasks = useMemo(
    () => buildTableCenterTasks(tasks, productionOrders),
    [tasks, productionOrders]
  );

  const ordersForDownload = useMemo(
    () => mergeOrdersForDownload(productionOrders, productionOrdersForCinchos),
    [productionOrders, productionOrdersForCinchos]
  );

  /**
   * Carga progresiva por mesa: cuando el pie de una columna se acerca a la pantalla,
   * se añade otro bloque de tarjetas. Antes se pintaban todas de golpe.
   */
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const alcanzados = entries
          .filter((e) => e.isIntersecting)
          .map((e) => ({ key: e.target.dataset.tbsKey, total: Number(e.target.dataset.tbsTotal) || 0 }))
          .filter((x) => x.key);
        if (!alcanzados.length) return;
        setDeskVisible((prev) => {
          const siguiente = { ...prev };
          let cambio = false;
          alcanzados.forEach(({ key, total }) => {
            const actual = siguiente[key] || DESK_PAGE;
            // Más allá del tope automático el usuario decide con un clic.
            if (actual < total && actual < DESK_AUTO_MAX) {
              siguiente[key] = Math.min(actual + DESK_PAGE, total, DESK_AUTO_MAX);
              cambio = true;
            }
          });
          return cambio ? siguiente : prev;
        });
      },
      { rootMargin: "150px 0px" }
    );
    document.querySelectorAll("[data-tbs-key]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
    // deskVisible no va aquí: cada bloque cargado volvía a crear el observador entero.
  }, [tasks, filterDate, moveMode, activeTab]);

  const filteredTasks = useMemo(() => {
    return tableCenterTasks.filter((task) => {
      if (filterDesk && task.desk !== parseInt(filterDesk)) return false;
      if (filterDate && task.scheduledDate !== filterDate
        && !isCarryOverTask(task, filterDate, getTodayYmdGuatemala())) return false;
      if (!matchesSearchTerm(task)) return false;
      return true;
    });
  }, [
    tableCenterTasks,
    filterDesk,
    filterDate,
    matchesSearchTerm,
  ]);

  // "Pendientes de asignar" deben ser solo tareas activas sin mesa (no incluir COMPLETED/CANCELLED).
  // Cuando una tarea se completa, se limpia desk para liberar capacidad, pero queda el historial en workedDesk.
  const unassignedTasks = useMemo(
    () => tableCenterTasks.filter(
      (t) => !t.desk
        && t.status !== "CANCELLED"
        && t.status !== "COMPLETED"
        && t.status !== "AWAITING_WAREHOUSE"
        && matchesSearchTerm(t)
    ).sort((a, b) => {
      // OPL primero, luego OPCK, luego el resto.
      const rank = (t) => {
        const code = String(t.productionOrderCode || "").toUpperCase();
        return code.startsWith("OPL") ? 0 : code.startsWith("OPCK") ? 1 : 2;
      };
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      return (a.id || 0) - (b.id || 0);
    }),
    [tableCenterTasks, matchesSearchTerm]
  );

  const scheduleByDate = useMemo(() => {
    const map = {};
    filteredTasks
      .filter((t) => t.desk && t.scheduledDate)
      .forEach((task) => {
        // La que quedó a medias un día anterior va en el día que se ve, en su misma mesa.
        const date = isCarryOverTask(task, filterDate, getTodayYmdGuatemala()) ? filterDate : task.scheduledDate;
        if (!map[date]) map[date] = {};
        const desk = task.desk;
        if (!map[date][desk]) map[date][desk] = [];
        map[date][desk].push(task);
      });
    return map;
  }, [filteredTasks, filterDate]);

  const supervisorMapForDate = useCallback(
    (dateYmd) => (dateYmd ? deskSupervisorsByDate[dateYmd] : null) || {},
    [deskSupervisorsByDate]
  );

  /**
   * La boleta solo se imprime a partir del arranque: lleva la hora de inicio real y la
   * entrega estimada calculada desde ella, datos que no existen mientras está pendiente.
   */
  const taskYaIniciada = (task) => Boolean(task?.startedAt);

  /**
   * Tiempo realmente trabajado, recalculado desde el inicio y el fin.
   *
   * No se usa el `actualDurationMinutes` que viene de la base: las tareas cerradas
   * antes de modelar la jornada lo tienen como resta simple, así que incluye noches
   * y fines de semana. Recalcular aquí hace que el histórico se vea bien sin tocar
   * un solo registro, y que este número coincida con el de la boleta.
   *
   * Solo se cae al valor guardado si falta la hora de inicio, que es cuando no hay
   * nada que recalcular.
   */
  const tiempoRealMinutos = (task) => {
    if (task?.startedAt && task?.completedAt) {
      return workingMinutesBetween(task.startedAt, task.completedAt);
    }
    return task?.actualDurationMinutes ?? null;
  };

  /**
   * Ids de las boletas imprimibles de una fecha: con mesa y ya iniciadas. Mismo criterio
   * que la boleta individual, para que el botón de lote se oculte cuando no hay nada que
   * imprimir en vez de abrir y avisar después.
   */
  const boletasImprimiblesEnFecha = (date) =>
    getOrganizerDayBoletaTasks(tableCenterTasks, date)
      .filter(taskYaIniciada)
      .map((t) => t.id)
      .filter(Boolean);

  const openPrintForTask = (task) => {
    const dateKey = task.scheduledDate || getTodayYmdGuatemala();
    setPrintSupervisorByDesk(supervisorMapForDate(dateKey));
    setPrintBatchTaskIds(null);
    setPrintTaskId(task.id);
  };

  const openPrintBoletasForDate = (date) => {
    setPrintTaskId(null);
    setPrintSupervisorByDesk(supervisorMapForDate(date));
    const ids = boletasImprimiblesEnFecha(date);
    if (!ids.length) {
      showError("No hay tareas iniciadas con mesa en esta fecha; la boleta se imprime desde que la tarea arranca.");
      return;
    }
    setPrintBatchTaskIds(ids);
  };

  const closePrintModal = () => {
    setPrintTaskId(null);
    setPrintBatchTaskIds(null);
    setPrintSupervisorByDesk(null);
  };

  const scheduleDateKeysStr = useMemo(
    () => Object.keys(scheduleByDate || {}).sort().join(","),
    [scheduleByDate]
  );

  const pendingCinchoRowsByDate = useMemo(() => {
    const map = {};
    Object.entries(cinchoRowsByDate).forEach(([date, rows]) => {
      const pending = filterPendingCinchoRows(
        rows,
        cinchoDeliveredByDate[date] || {},
        cinchoWorkStatusByDate[date] || {}
      );
      if (pending.length) map[date] = pending;
    });
    return map;
  }, [cinchoRowsByDate, cinchoDeliveredByDate, cinchoWorkStatusByDate]);

  const scheduleViewDates = useMemo(() => {
    const dateHasVisibleWork = (date) => {
      if (Object.keys(scheduleByDate[date] || {}).length > 0) return true;
      if ((pendingCinchoRowsByDate[date] || []).length > 0) return true;
      if (
        cinchoStatusLoadingByDate[date]
        && (cinchoRowsByDate[date] || []).length > 0
      ) {
        return true;
      }
      return false;
    };

    if (filterDate) {
      return dateHasVisibleWork(filterDate) ? [filterDate] : [];
    }

    const dates = new Set(Object.keys(scheduleByDate || {}));
    Object.keys(cinchoRowsByDate).forEach((d) => dates.add(d));
    return [...dates].filter(dateHasVisibleWork).sort();
  }, [
    scheduleByDate,
    cinchoRowsByDate,
    pendingCinchoRowsByDate,
    cinchoStatusLoadingByDate,
    filterDate,
  ]);

  /** Un pedido por día trae las filas de cinchos y su estado de ese día. */
  const refreshCinchoDayStatusesForDates = useCallback(async (dateStrList) => {
    const unique = [...new Set(dateStrList)].filter(Boolean);
    if (!unique.length) return;
    setCinchoStatusLoadingByDate((prev) => {
      const next = { ...prev };
      unique.forEach((d) => {
        next[d] = true;
      });
      return next;
    });
    await Promise.all(
      unique.map(async (d) => {
        try {
          const { rows, deliveredMap, workStatusMap } = cinchoDayFromApi(await getCinchoDay(d));
          setCinchoRowsByDate((prev) => ({ ...prev, [d]: rows }));
          setCinchoDeliveredByDate((prev) => ({ ...prev, [d]: deliveredMap }));
          setCinchoWorkStatusByDate((prev) => ({ ...prev, [d]: workStatusMap }));
        } catch {
          // ignore per-date errors
        } finally {
          setCinchoStatusLoadingByDate((prev) => ({ ...prev, [d]: false }));
        }
      })
    );
  }, []);

  const handleCinchoWorkStatusChange = async (row, workStatus, workDateYmd) => {
    const workDate =
      workDateYmd || filterDate || orderWorkAnchorYmd(row.order);
    if (!workDate) return;
    setCinchoSavingKey(row.key);
    try {
      await setCinchoDayWorkStatus({
        workDate,
        productionOrderId: row.productionOrderId,
        productionOrderItemId: row.productionOrderItemId,
        workStatus,
      });
      setCinchoWorkStatusByDate((prev) => {
        const map = { ...(prev[workDate] || {}) };
        map[row.productionOrderItemId] = workStatus;
        map[String(row.productionOrderItemId)] = workStatus;
        return { ...prev, [workDate]: map };
      });
    } catch (e) {
      showError(e.message || "No se pudo guardar el estado de la línea");
    } finally {
      setCinchoSavingKey(null);
    }
  };

  const handleToggleCinchoDelivered = async (row, delivered, workDateYmd) => {
    const workDate =
      workDateYmd || filterDate || orderWorkAnchorYmd(row.order);
    if (!workDate) return;
    setCinchoSavingKey(row.key);
    try {
      await setCinchoDayDelivered({
        workDate,
        productionOrderId: row.productionOrderId,
        productionOrderItemId: row.productionOrderItemId,
        delivered,
      });
      setCinchoDeliveredByDate((prev) => {
        const map = { ...(prev[workDate] || {}) };
        map[row.productionOrderItemId] = delivered;
        map[String(row.productionOrderItemId)] = delivered;
        return { ...prev, [workDate]: map };
      });
    } catch (e) {
      showError(e.message || "No se pudo guardar el estado de entregado");
    } finally {
      setCinchoSavingKey(null);
    }
  };

  useEffect(() => {
    const dates = new Set();
    dates.add(getTodayYmdGuatemala());
    if (filterDate) dates.add(filterDate);
    if (scheduleDateKeysStr) {
      scheduleDateKeysStr.split(",").filter(Boolean).forEach((d) => dates.add(d));
    }
    const dateList = [...dates];
    refreshDeskSupervisorsForDates(dateList);
    refreshCinchoDayStatusesForDates(dateList);
  }, [
    filterDate,
    scheduleDateKeysStr,
    refreshDeskSupervisorsForDates,
    refreshCinchoDayStatusesForDates,
  ]);

  const printWorkDateYmd = filterDate || getTodayYmdGuatemala();

  // OPs/OPL del día (con o sin mesa); excluye CANCELLED/COMPLETED. Alimenta hoja + descarga.
  const organizerDayDeskTasks = useMemo(
    () => getOrganizerDayDeskTasks(tableCenterTasks, printWorkDateYmd),
    [tableCenterTasks, printWorkDateYmd]
  );

  const tasksSheetPrintModel = useMemo(() => {
    return buildProductionTasksSheetPrintModel(organizerDayDeskTasks, productionOrders, {
      workDateYmd: printWorkDateYmd,
      deskSupervisorByDesk: supervisorMapForDate(printWorkDateYmd),
      numDesksForLegend: workingDesksCount,
      specialDesks,
    });
  }, [organizerDayDeskTasks, productionOrders, supervisorMapForDate, workingDesksCount, printWorkDateYmd, specialDesks]);

  const handlePrintTasksSheet = useCallback(() => {
    openProductionTasksSheetPrintWindow(
      tasksSheetPrintModel,
      `Hoja de mesas — organizador ${formatDateGt(printWorkDateYmd)}`
    );
  }, [tasksSheetPrintModel, printWorkDateYmd]);

  const handleExcelTasksSheet = useCallback(() => {
    downloadProductionTasksSheetExcel(
      tasksSheetPrintModel,
      `hoja_mesas_${String(printWorkDateYmd).replace(/-/g, "")}.xlsx`
    );
  }, [tasksSheetPrintModel, printWorkDateYmd]);

  // La hoja necesita las órdenes: si aún no están, se piden y la hoja sale al llegar.
  const requestSheet = (kind) => { setPendingSheet(kind); ensureOrders(); };
  useEffect(() => {
    if (!pendingSheet || !ordersReady) return;
    if (pendingSheet === "pdf") handlePrintTasksSheet();
    else handleExcelTasksSheet();
    setPendingSheet(null);
  }, [pendingSheet, ordersReady, handlePrintTasksSheet, handleExcelTasksSheet]);

  const supervisorMapForUi = useMemo(
    () => supervisorMapForDate(filterDate || getTodayYmdGuatemala()),
    [supervisorMapForDate, filterDate]
  );

  const openDeskSupervisorsModal = async () => {
    const d = filterDate || getTodayYmdGuatemala();
    setDeskSupervisorModalDate(d);
    try {
      const [countRes, supRes, specialList] = await Promise.all([
        getDeskCountForDate(d),
        getDeskSupervisorsForDate(d),
        listSpecialDesks().catch(() => []),
      ]);
      const count = Number(countRes?.numDesks ?? 12);
      setDeskCountDraft(count);
      setDeskSupervisorDraft(
        normalizeSupervisorRowsForCount(
          (supRes.assignments || []).map((a) => ({ desk: a.desk, supervisorName: a.supervisorName || "" })),
          count
        )
      );
      const maquila = (Array.isArray(specialList) ? specialList : []).find((s) => s.active)
        || (Array.isArray(specialList) ? specialList : [])[0];
      const maquilaDesk = maquila ? Number(maquila.desk) : 12;
      const maquilaSup = (supRes.assignments || []).find((a) => Number(a.desk) === maquilaDesk);
      setMaquilaDraft({
        enabled: Boolean(maquila?.active),
        desk: maquilaDesk,
        name: maquila?.name || "Maquila",
        supervisorName: maquilaSup?.supervisorName || "",
        prevDesk: maquila?.active ? maquilaDesk : null,
      });
      setShowDeskSupervisorsModal(true);
    } catch (e) {
      showError(e.message || "No se pudieron cargar encargados");
    }
  };

  const saveDeskSupervisorsModal = async () => {
    try {
      setSavingDeskSupervisors(true);
      const nextCount = Math.max(1, Math.min(32, Number(deskCountDraft) || 1));
      const maquilaDesk = Math.floor(Number(maquilaDraft.desk) || 0);
      if (maquilaDraft.enabled && (maquilaDesk < 1 || maquilaDesk > 32)) {
        throw new Error("El número de la mesa de maquila tiene que ser de 1 a 32.");
      }
      if (maquilaDraft.enabled && maquilaDesk <= nextCount) {
        throw new Error(
          `La mesa de maquila (${maquilaDesk}) tiene que ser un número mayor que las ${nextCount} mesas de planta.`
        );
      }
      // Se quita primero la maquila que ya no va (o que cambió de número), para que el
      // número quede libre; el back no deja si todavía tiene tareas abiertas.
      if (maquilaDraft.prevDesk != null && (!maquilaDraft.enabled || maquilaDraft.prevDesk !== maquilaDesk)) {
        await deactivateSpecialDesk(maquilaDraft.prevDesk);
      }
      await replaceDeskCountForDate(deskSupervisorModalDate, nextCount);
      if (maquilaDraft.enabled) {
        await saveSpecialDesk({
          desk: maquilaDesk,
          name: (maquilaDraft.name || "").trim() || "Maquila",
          active: true,
        });
      }
      // Ajustar draft a 1..N (evitar enviar mesas fuera de rango)
      const normalizedDraft = normalizeSupervisorRowsForCount(deskSupervisorDraft, nextCount);
      const body = normalizedDraft.map((r) => ({
        desk: Number(r.desk),
        supervisorName: (r.supervisorName || "").trim(),
      }));
      if (maquilaDraft.enabled) {
        body.push({ desk: maquilaDesk, supervisorName: (maquilaDraft.supervisorName || "").trim() });
      }
      await replaceDeskSupervisorsForDate(deskSupervisorModalDate, body);
      const toRefresh = new Set([
        deskSupervisorModalDate,
        getTodayYmdGuatemala(),
        filterDate,
        ...scheduleViewDates,
        ...Object.keys(deskSupervisorsByDate),
      ].filter(Boolean));
      await refreshDeskSupervisorsForDates([...toRefresh]);
      await loadDesksCount();
      showSuccess("Configuración de mesas guardada. Aplica desde esta fecha en adelante hasta un nuevo cambio.");
      setShowDeskSupervisorsModal(false);
    } catch (e) {
      showError(e.message || "No se pudieron guardar");
    } finally {
      setSavingDeskSupervisors(false);
    }
  };

  /**
   * Contadores de la cabecera. Solo cuentan tareas vivas: `tableCenterTasks` ya descarta
   * COMPLETED y CANCELLED en el origen (cinchoProductionHelper.buildTableCenterTasks), así
   * que esta pantalla no puede contar completadas — antes se devolvia `completed: 0` fijo.
   * En su lugar se expone "esperando bodega", que si esta en los datos y hoy no se veia.
   */
  /**
   * Resumen de la jornada elegida (hoy si no hay fecha). Antes sumaba todos los días, y
   * "Sin asignar" mezclaba lo que espera troquel (que no puede ir a mesa) con lo que ya
   * está listo: el número salía siempre en rojo y no decía qué hacer.
   */
  const statsDay = filterDate || getTodayYmdGuatemala();
  // Las tarjetas usan el mismo corte que el resumen de arriba, para que los números cuadren.
  const unassignedUpToDay = unassignedTasks.filter((t) => !t.scheduledDate || t.scheduledDate <= statsDay);
  const stats = useMemo(() => {
    const active = tableCenterTasks.filter((t) => t.status !== "CANCELLED" && t.status !== "COMPLETED");
    // Las que quedaron a medias de un día anterior siguen ocupando su mesa en el día que se ve.
    const ofDay = active.filter((t) => t.scheduledDate === statsDay
      || isCarryOverTask(t, statsDay, getTodayYmdGuatemala()));
    const sinMesaHastaHoy = active.filter(
      (t) => t.status === "PENDING" && !t.desk && (!t.scheduledDate || t.scheduledDate <= statsDay)
    );
    const waitingCut = sinMesaHastaHoy.filter((t) => !t.dieCutReady).length;
    const readyNoDesk = sinMesaHastaHoy.length - waitingCut;
    return {
      waitingCut,
      readyNoDesk,
      unassigned: waitingCut + readyNoDesk,
      pending: ofDay.filter((t) => t.status === "PENDING").length,
      inProgress: ofDay.filter((t) => t.status === "IN_PROGRESS").length,
      // La mesa de maquila (número > mesas de planta) no ocupa cupo de la planta.
      dayHours: ofDay
        .filter((t) => !t.desk || Number(t.desk) <= numDesks)
        .reduce((sum, t) => sum + getTaskBaseHours(t), 0),
    };
  }, [tableCenterTasks, statsDay, numDesks]);

  const daySaleModalOrderCodes = useMemo(() => {
    const unique = [...new Set((daySaleCandidates || []).map((c) => c.productionOrderCode).filter(Boolean))];
    return unique;
  }, [daySaleCandidates]);

  // ==================== HELPERS ====================

  const getStatusBadge = (status) => {
    const map = {
      PENDING: { color: "warning", text: "Pendiente" },
      IN_PROGRESS: { color: "info", text: "En Proceso" },
      AWAITING_WAREHOUSE: { color: "primary", text: "Pendiente bodega PT" },
      COMPLETED: { color: "success", text: "Completada" },
      CANCELLED: { color: "danger", text: "Cancelada" },
    };
    const info = map[status] || { color: "secondary", text: status };
    return <Badge color={info.color}>{info.text}</Badge>;
  };

  const hasPhaseReached = (task, phaseKey) => {
    const ws = task.workflowStatus || "";
    if (phaseKey === "LEATHER") {
      return Boolean(task.leatherDelivered) || [
        "PENDING_DIE_CUT",
        "PENDING_TABLE_ENTRY",
        "PENDING_MATERIAL_DELIVERY",
        "READY_TO_START",
        "IN_PRODUCTION",
        "COMPLETED",
      ].includes(ws);
    }
    if (phaseKey === "DIE_CUT") {
      return Boolean(task.dieCutReady) || [
        "PENDING_TABLE_ENTRY",
        "PENDING_MATERIAL_DELIVERY",
        "READY_TO_START",
        "IN_PRODUCTION",
        "COMPLETED",
      ].includes(ws);
    }
    if (phaseKey === "MATERIALS") {
      if (taskSkipsMaterials(task)) {
        return true;
      }
      return Boolean(task.materialsDelivered) || [
        "READY_TO_START",
        "IN_PRODUCTION",
        "COMPLETED",
      ].includes(ws);
    }
    return false;
  };

  const renderPhaseControl = (task, phaseKey, compact = false) => {
    const small = compact ? "sm" : "sm";
    const style = compact ? { padding: "1px 6px", fontSize: "10px" } : { fontSize: "11px" };

    if (phaseKey === "LEATHER") {
      const done = hasPhaseReached(task, "LEATHER");
      if (done) return <Badge color="success">Cuero OK</Badge>;
      const totalItems = (task.items || []).length;
      const deliveredItems = (task.items || []).filter((item) => item.leatherDelivered).length;
      const actionLabel = totalItems > 0 ? "Seleccionar piezas de cuero" : "Entregar cuero";
      return (
        <div className="d-flex align-items-center" style={{ gap: 4, flexWrap: "wrap", justifyContent: "center" }}>
          <Button
            color={compact ? "outline-secondary" : "dark"}
            size={small}
            style={compact ? style : { fontWeight: 700, minWidth: 220 }}
            onClick={() => openLeatherDeliveryModal(task)}
            title={cueroPorMateriales ? "Materiales entrega el cuero por requisición" : "Registrar entrega de cuero por producto"}
          >
            {compact ? "Cuero" : cueroPorMateriales ? "Ver en Materiales" : actionLabel}
          </Button>
          {totalItems > 0 && (
            <Badge
              color="light"
              className="text-dark border"
              style={{ ...BADGE_READABLE_ON_LIGHT, fontSize: compact ? "10px" : "11px", padding: compact ? "1px 6px" : undefined }}
            >
              {deliveredItems}/{totalItems}
            </Badge>
          )}
        </div>
      );
    }

    if (phaseKey === "DIE_CUT") {
      const done = hasPhaseReached(task, "DIE_CUT");
      const leatherDone = hasPhaseReached(task, "LEATHER");
      if (done) return <Badge color="success">Troquel OK</Badge>;
      return (
        <Button
          color="outline-secondary"
          size={small}
          style={style}
          onClick={() => handleDieCutToggle(task.id, false)}
          title={!leatherDone ? "Aviso: cuero aún no registrado; puede marcar troquel si ya aplica" : "Registrar troquelado"}
        >
          Marcar troquel
        </Button>
      );
    }

    const done = hasPhaseReached(task, "MATERIALS");
    if (taskSkipsMaterials(task)) return <Badge color="info">No requiere</Badge>;
    if (done) return <Badge color="success">Materiales OK</Badge>;
    // En compacto el chip convive con otros dos: el texto largo rompe la fila.
    return (
      <Badge color="warning" title="Pendiente en Vista Materiales">
        {compact ? "Materiales" : "Pendiente en Vista Materiales"}
      </Badge>
    );
  };

  const replaceTask = (updated) => setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));

  const REASON_DIALOGS = {
    pause: {
      title: "Pausar tarea",
      description: "El tiempo en pausa no cuenta para el atraso. Se reanuda con el botón «Reanudar».",
      confirmLabel: "Pausar",
      confirmColor: "warning",
    },
    cancel: {
      title: "Cancelar tarea",
      description: "Los productos de la tarea vuelven a «no asignado» y la OP regresa a pendiente si no le quedan otras tareas.",
      confirmLabel: "Cancelar tarea",
      confirmColor: "danger",
    },
    forgive: {
      title: "Perdonar atraso",
      description: "La tarea vuelve a ser comisionable. Queda registrado quién lo perdonó, cuándo y por qué.",
      confirmLabel: "Perdonar atraso",
      confirmColor: "primary",
    },
  };

  const handleReasonConfirm = async (reason) => {
    if (!reasonDialog) return;
    const { task, kind } = reasonDialog;
    setReasonBusy(true);
    try {
      let updated;
      if (kind === "pause") updated = await pauseTask(task.id, reason);
      else if (kind === "cancel") updated = await cancelTask(task.id, reason);
      else updated = await forgiveTaskDelay(task.id, reason);
      replaceTask(updated);
      showSuccess(kind === "pause" ? "Tarea pausada" : kind === "cancel" ? "Tarea cancelada" : "Atraso perdonado");
      setReasonDialog(null);
      // Cancelar libera mesa y unidades: se relee el tablero sin bloquear la pantalla.
      if (kind === "cancel") loadTasks({ background: true });
    } catch (err) {
      showError(err.message);
    } finally {
      setReasonBusy(false);
    }
  };

  const handleResume = async (task) => {
    if (statusChanging[task.id]) return;
    setStatusChanging((prev) => ({ ...prev, [task.id]: "RESUME" }));
    try {
      replaceTask(await resumeTask(task.id));
      showSuccess("Tarea reanudada");
    } catch (err) {
      showError(err.message);
    } finally {
      setStatusChanging((prev) => {
        const siguiente = { ...prev };
        delete siguiente[task.id];
        return siguiente;
      });
    }
  };

  /** Atraso y comisión de la tarea, para que se vea de un vistazo. */
  const renderDelayBadges = (task, compact = false) => {
    const size = { fontSize: compact ? "10px" : "11px", whiteSpace: "normal" };
    return (
      <>
        {task.pausedAt && task.status === "IN_PROGRESS" && (
          <Badge color="warning" style={size} title="El reloj está detenido">En pausa</Badge>
        )}
        {task.delayed && !task.delayForgivenAt && (
          <Badge color="danger" style={size} title={`Pasó ${task.delayMinutes || 0} min del tiempo esperado (más 30 de tolerancia)`}>
            Atrasada · sin comisión
          </Badge>
        )}
        {task.delayed && task.delayForgivenAt && (
          <Badge color="success" style={size} title={task.delayForgivenReason || ""}>Atraso perdonado · comisionable</Badge>
        )}
      </>
    );
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "-";
    const d = new Date(dateStr + "T00:00:00");
    const days = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    return `${days[d.getDay()]} ${formatDateGt(dateStr)}`;
  };

  /** Planta 1..N y después la mesa de maquila. */
  const allDeskNumbers = deskNumbersWithSpecial(numDesks, specialDesks);

  const getTaskItems = (task) =>
    task.items && task.items.length > 0
      ? task.items
      : [{ productCode: task.productCode, productName: task.productName, colorName: task.colorName, quantity: task.quantity }];

  // ==================== TABLERO DEL DÍA ====================

  const boardDay = filterDate || getTodayYmdGuatemala();
  const lateCount = boardCounts ? (boardCounts.backlog || 0) + (boardCounts.unfinished || 0) : late.backlog.length + late.unfinished.length;
  const cutCount = boardCounts ? (boardCounts.dieCutPending || 0) : late.dieCutPending.length;
  const dayCap = dayCapacity({ numDesks, plannedHours: stats.dayHours });
  const dayLoad = capacityStatus(0, dayCap);
  const sinMesaListas = unassignedUpToDay.filter((t) => t.dieCutReady);
  const dayDeskMap = scheduleByDate[boardDay] || {};
  const dayDeskTaskCount = Object.values(dayDeskMap).flat().length;
  const deskNumbers = filterDesk
    ? [Number(filterDesk)]
    : [...new Set([
      ...allDeskNumbers,
      ...Object.keys(dayDeskMap).map(Number),
    ])].sort((a, b) => a - b);
  const cinchoRows = pendingCinchoRowsByDate[boardDay] || [];
  const boletasDelDia = boardDay === getTodayYmdGuatemala() ? boletasImprimiblesEnFecha(boardDay) : [];

  // ==================== RENDER ====================

  /**
   * Tarjeta de tarea, igual que la del tablero de siempre: todos los productos, OP e inicio,
   * las tres fases, el tiempo con «Del día» y la boleta, y los botones de estado a la vista.
   * Pausar y cancelar piden motivo (queda en el historial). Sin menús desplegables: dentro
   * de la columna de la mesa se recortaban.
   */
  const renderBoardCard = (task) => {
    const items = getTaskItems(task);
    const totalTaskHours = task.estimatedHours || 0;
    const extraHours = getTaskExtraHours(task);
    const baseTaskHours = Math.max(totalTaskHours - extraHours, 0);
    const tiempo = extraHours > 0
      ? formatProductionDuration(baseTaskHours) + " + " + formatProductionDuration(extraHours)
      : formatProductionDuration(baseTaskHours);
    const tono =
      task.status === "COMPLETED" ? { mod: "", line: "#6bd098" } :
      task.status === "IN_PROGRESS" ? { mod: "", line: task.pausedAt ? "#fbc658" : "#51bcda" } :
      task.status === "CANCELLED" ? { mod: "tbs-task--cancelled", line: "#ef8157" } :
      !task.dieCutReady ? { mod: "", line: "#f5a3c7" } : { mod: "", line: "#fbc658" };
    const enCurso = statusChanging[task.id];
    const open = task.status === "PENDING" || task.status === "IN_PROGRESS";
    const paused = !!task.pausedAt;
    const cons = parseConsolidated(task.observations);
    const commonStyle = { fontSize: "10px", padding: "1px 6px", height: "22px" };
    // Cualquier punto de la tarjeta abre el detalle salvo los controles reales.
    const abrirDetalle = (e) => {
      if (e.target.closest("button, a, input, select, textarea, label, .btn")) return;
      setDetailTask(task);
    };
    const boton = ({ estado, color, outline, etiqueta, enMarcha, title, onClick }) => (
      <Button
        color={color} outline={outline} size="sm" style={commonStyle} disabled={!!enCurso}
        title={enCurso ? "Aplicando el cambio…" : title}
        onClick={onClick || (() => handleStatusChange(task.id, estado))}
      >
        {estado && enCurso === estado ? (
          <><Spinner size="sm" style={{ width: 10, height: 10, borderWidth: 1.5 }} className="mr-1" />{enMarcha}</>
        ) : etiqueta}
      </Button>
    );

    let acciones;
    if (task.status === "PENDING") {
      acciones = (
        <div>
          {boton({ estado: "IN_PROGRESS", color: "info", etiqueta: "Iniciar", enMarcha: "Iniciando…", title: "Iniciar tarea" })}
          {boton({ color: "danger", outline: true, etiqueta: "Cancelar", title: "Cancelar tarea (pide motivo)",
            onClick: () => setReasonDialog({ task, kind: "cancel" }) })}
        </div>
      );
    } else if (task.status === "IN_PROGRESS" && paused) {
      acciones = (
        <div>
          <Badge color="warning" style={{ fontSize: 10 }}>En pausa</Badge>
          {boton({ color: "warning", etiqueta: "Reanudar", title: "Reanudar la tarea", onClick: () => handleResume(task) })}
        </div>
      );
    } else if (task.status === "IN_PROGRESS") {
      acciones = (
        <div>
          {boton({ estado: "COMPLETED", color: "success", etiqueta: "Completar", enMarcha: "Completando…", title: "Completar tarea" })}
          {boton({ color: "warning", outline: true, etiqueta: "Pausar", title: "Pausar (pide motivo; el reloj se detiene)",
            onClick: () => setReasonDialog({ task, kind: "pause" }) })}
        </div>
      );
    } else {
      acciones = getStatusBadge(task.status);
    }

    return (
      <div
        key={task.id}
        className={"tbs-task " + tono.mod}
        style={{ "--tbs-state": tono.line }}
        role="button"
        tabIndex={0}
        title="Ver detalle de la tarea"
        onClick={abrirDetalle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDetailTask(task); }
        }}
      >
        <div className="tbs-task-head">
          <div className="tbs-task-prod">
            {items.map((item, i) => (
              <span key={i}>
                {i > 0 && <span className="tbs-color">, </span>}
                {item.productCode}
                {item.colorName && <span className="tbs-color"> {"·"} {item.colorName}</span>}
              </span>
            ))}
          </div>
          <span className="tbs-qty">{task.quantity} uds</span>
        </div>

        {isCarryOverTask(task, boardDay, getTodayYmdGuatemala()) && (
          <div className="tbs-carry" title="Se empezó un día anterior y sigue en proceso: se termina en la misma mesa, la de su boleta">
            ↻ {task.scheduledDate === stepWorkday(boardDay, -1) ? "Ayer" : formatDateGt(task.scheduledDate)}: Mesa {task.desk}
            {" → "}{boardDay === getTodayYmdGuatemala() ? "Hoy" : formatDateGt(boardDay)}: Mesa {task.desk}
          </div>
        )}
        <div className="tbs-task-sub">
          {cons ? (
            <span className="tbs-op" style={{ background: "#ebe3fa", color: "#4a2f8a" }}
              title={`OP consolidada ${cons.groupCode}: ${cons.codes.join(", ")}`}>
              {cons.groupCode} · {cons.codes.length} OP
            </span>
          ) : (
            <span className="tbs-op">{task.productionOrderCode}</span>
          )}
          {task.startTime && <span>Inicio {task.startTime}</span>}
          {renderDelayBadges(task, true)}
        </div>

        <div className="tbs-phases">
          {renderPhaseControl(task, "LEATHER", true)}
          {renderPhaseControl(task, "DIE_CUT", true)}
          {renderPhaseControl(task, "MATERIALS", true)}
        </div>

        <div className="tbs-task-foot">
          <div className="tbs-foot-top">
            <span className="tbs-time" title="Tiempo base + extra de venta del día">{tiempo}</span>
            <div className="tbs-side">
              {open && (
                <button type="button" className="tbs-day-btn" title="Agregar productos de venta del día"
                  onClick={() => openDaySaleModal(task)}>
                  <i className="nc-icon nc-simple-add" /> Del día
                </button>
              )}
              {open && (
                <button type="button" className="tbs-icon-btn" title="Agregar productos de la OP"
                  onClick={() => setAddItemsTask(task)}>
                  <i className="nc-icon nc-bag-16" />
                </button>
              )}
              {taskYaIniciada(task) && (
                <button type="button" className="tbs-icon-btn" title="Imprimir boleta" onClick={() => openPrintForTask(task)}>
                  <i className="nc-icon nc-single-copy-04" />
                </button>
              )}
              <button type="button" className="tbs-icon-btn" title="Historial" onClick={() => setHistoryTask(task)}>
                <i className="nc-icon nc-time-alarm" />
              </button>
            </div>
          </div>
          <div className="tbs-actions">
            {acciones}
            {canForgiveDelay && task.delayed && !task.delayForgivenAt && (
              <Button color="link" size="sm" className="p-0" style={{ fontSize: 10 }}
                onClick={() => setReasonDialog({ task, kind: "forgive" })}>
                Perdonar atraso
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderTaskCards = (list) => <>{list.map(renderBoardCard)}</>;

  /** Una mesa del día: carga contra el cupo y sus tarjetas. */
  const renderDeskColumn = (date, desk, tasksOfDesk) => {
    // Lo que quedó a medias de un día anterior es lo primero que se retoma en la mesa.
    const deArrastre = (t) => (isCarryOverTask(t, date, getTodayYmdGuatemala()) ? 0 : 1);
    const deskTasks = [...tasksOfDesk].sort((a, b) => deArrastre(a) - deArrastre(b));
    const totalHours = deskTasks
      .filter((t) => t.status !== "CANCELLED")
      .reduce((sum, t) => sum + getTaskBaseHours(t), 0);
    const capacityPct = Math.min((totalHours / MAX_HOURS_PER_DESK) * 100, 100);
    const supMap = supervisorMapForDate(date);
    const cupoColor = capacityPct >= 90 ? "#ef8157" : capacityPct >= 60 ? "#fbc658" : "#6bd098";
    const claveMesa = date + "|" + desk;
    const tope = deskVisible[claveMesa] || DESK_PAGE;
    const visibles = deskTasks.slice(0, tope);
    const ocultas = deskTasks.length - visibles.length;
    // Mesa de maquila: no tiene cupo de planta, as\u00ed que no lleva barra ni tope de horas.
    const esMaquila = Boolean(findSpecialDesk(desk, specialDesks));
    return (
      <div key={desk} className="tbs-board-item">
        <div className="tbs-desk" style={esMaquila ? { border: "2px solid #9b59b6" } : undefined}>
          <div className="tbs-desk-top">
            <span className="tbs-desk-name">
              {deskDisplayLabel(Number(desk), supMap)}
              {esMaquila && <Badge className="ml-1" style={{ background: "#9b59b6" }}>Maquila</Badge>}
            </span>
            <span className="tbs-desk-load">
              <b>{formatProductionDuration(totalHours)}</b>
              {!esMaquila && <>{" / "}{formatProductionDuration(MAX_HOURS_PER_DESK)}</>}
              {"  \u00b7  "}{deskTasks.length}
            </span>
          </div>
          {!esMaquila && (
            <div className="tbs-desk-bar">
              <i style={{ width: capacityPct + "%", background: cupoColor }} />
            </div>
          )}
          <div className="tbs-desk-body">
            {deskTasks.length === 0 && <small className="text-muted">Libre</small>}
            {renderTaskCards(visibles)}
            {ocultas > 0 && (
              <button
                type="button"
                className="tbs-more"
                data-tbs-key={claveMesa}
                data-tbs-total={deskTasks.length}
                title={tope >= DESK_AUTO_MAX
                  ? "Mesa muy cargada: pulsa para ver el resto"
                  : "Se cargan solas al desplazar; púlsalo para verlas ya"}
                onClick={() => setDeskVisible((prev) => ({ ...prev, [claveMesa]: deskTasks.length }))}
              >
                {tope < DESK_AUTO_MAX && <span className="tbs-spin" />}
                {tope >= DESK_AUTO_MAX ? "Ver las " : ""}
                {ocultas} tarea{ocultas === 1 ? "" : "s"} más
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="content tbs">
      <style>{STATION_STYLESHEET}</style>
      {/* ========== CABECERA ========== */}
      <div className="d-flex flex-wrap align-items-center justify-content-between mb-3" style={{ gap: 10 }}>
        <div>
          <h4 className="mb-0">Tablero</h4>
          <small className="text-muted">
            {formatDateGt(boardDay)} · lo que se produce, mesa por mesa
            {refreshing ? " · actualizando…" : ""}
            {loadingOrders ? " · cargando órdenes (los cinchos aparecen después)…" : ""}
          </small>
        </div>
        <div className="d-flex flex-wrap align-items-center" style={{ gap: 8 }} role="toolbar" aria-label="Acciones del tablero">
          <Button color="primary" onClick={() => navigate("/admin/day-planner")}>Armar el día</Button>
          <Button outline color="secondary" onClick={() => setShowConsolidated(true)}
            title="Juntar varias OPV u OPC pequeñas de Luis Felipe en una sola OP de producción">
            OP consolidada
          </Button>
          <Button outline color="secondary" disabled={!!pendingSheet} onClick={() => requestSheet("pdf")} title="Hoja de mesas del día para imprimir">{pendingSheet === "pdf" ? "Preparando…" : "Hoja PDF"}</Button>
          <Button outline color="secondary" disabled={!!pendingSheet} onClick={() => requestSheet("excel")} title="Hoja de mesas del día en Excel">{pendingSheet === "excel" ? "Preparando…" : "Hoja Excel"}</Button>
          <UncontrolledDropdown>
            <DropdownToggle caret outline color="secondary">Más</DropdownToggle>
            <DropdownMenu right>
              <DropdownItem onClick={() => { loadTasks({ background: true }); late.loadAll(); }}>Actualizar</DropdownItem>
              <DropdownItem onClick={() => navigate("/admin/leather-inventory?openDelivery=1")}>Entrega de cuero</DropdownItem>
              <DropdownItem onClick={() => navigate("/admin/materials-tasks")}>Materiales</DropdownItem>
              <DropdownItem onClick={() => { ensureOrders(); setShowDownloadOpsModal(true); }}>Descargar OPs</DropdownItem>
              <DropdownItem onClick={openDeskSupervisorsModal}>Encargados de mesa</DropdownItem>
              <DropdownItem divider />
              <DropdownItem onClick={() => setShowQuickGuide(true)}>Guía rápida</DropdownItem>
            </DropdownMenu>
          </UncontrolledDropdown>
        </div>
      </div>

      {/* ========== DÍA + CAPACIDAD + CONTADORES ========== */}
      <Card className="mb-3">
        <CardBody className="py-3">
          <div className="d-flex flex-wrap align-items-center mb-2" style={{ gap: 8 }}>
            <Button outline color="secondary" size="sm" aria-label="Día anterior" onClick={() => setFilterDate(stepWorkday(boardDay, -1))}>‹</Button>
            <strong style={{ minWidth: 190, textAlign: "center" }}>
              {boardDay === getTodayYmdGuatemala() ? "Hoy · " : ""}{formatDate(boardDay)}
            </strong>
            <Button outline color="secondary" size="sm" aria-label="Día siguiente" onClick={() => setFilterDate(stepWorkday(boardDay, 1))}>›</Button>
            {boardDay !== getTodayYmdGuatemala() && (
              <Button color="link" size="sm" onClick={() => setFilterDate(getTodayYmdGuatemala())}>Ir a hoy</Button>
            )}
            <div style={{ width: 150, marginLeft: "auto" }}>
              <DatePickerField value={boardDay} onChange={(v) => v && setFilterDate(v)} soloHabiles bsSize="md" />
            </div>
          </div>
          <DayCapacityBar capacity={dayCap} planLoad={dayLoad} />
          <div className="d-flex flex-wrap align-items-center mt-2" style={{ gap: 8, fontSize: 13 }}>
            {stats.waitingCut > 0 && <span className="tbs-pill tbs-pill--warn" title="Tareas con producto por cortar. Se marcan en «Por cortar».">{stats.waitingCut} esperan corte</span>}
            {stats.readyNoDesk > 0 && <span className="tbs-pill tbs-pill--bad" title="Cortadas pero sin mesa: no había cupo.">{stats.readyNoDesk} sin mesa</span>}
            {stats.inProgress > 0 && <span className="tbs-pill tbs-pill--info">{stats.inProgress} en proceso</span>}
            {lateCount > 0 && <span className="tbs-pill tbs-pill--bad">{lateCount} {lateCount === 1 ? "atrasada" : "atrasadas"}</span>}
            {stats.waitingCut + stats.readyNoDesk + stats.inProgress + lateCount === 0 && <span className="text-muted">Todo en orden.</span>}
          </div>
        </CardBody>
      </Card>

      <Nav tabs className="mb-3">
        <NavItem>
          <NavLink role="button" className={activeTab === "board" ? "active" : ""} onClick={() => setActiveTab("board")}>
            Tablero
          </NavLink>
        </NavItem>
        <NavItem>
          <NavLink role="button" className={activeTab === "cut" ? "active" : ""} onClick={() => { setActiveTab("cut"); late.loadDieCutPending(); }}>
            Por cortar
            {cutCount > 0 && <Badge color="warning" className="ml-1">{cutCount}</Badge>}
          </NavLink>
        </NavItem>
        <NavItem>
          <NavLink role="button" className={activeTab === "late" ? "active" : ""} onClick={() => { setActiveTab("late"); late.loadAll(); }}>
            Atrasadas
            {lateCount > 0 && <Badge color="danger" className="ml-1">{lateCount}</Badge>}
          </NavLink>
        </NavItem>
      </Nav>

      {error && <Alert color="danger">{error}</Alert>}
      {deskConfigWarning && <Alert color="warning" className="mb-2">{deskConfigWarning}</Alert>}

      {activeTab === "cut" && (
        <DieCutListPanel
          tareas={late.dieCutPending}
          loading={late.loadingDieCut}
          onReload={() => { late.loadDieCutPending(); loadTasks({ background: true }); }}
        />
      )}

      {activeTab === "late" && (
        <Card>
          <CardBody>
            <LateTasksPanel
              late={late}
              numDesks={numDesks}
              specialDesks={specialDesks}
              onChanged={async () => { await Promise.all([late.loadAll(), loadTasks({ background: true })]); }}
            />
          </CardBody>
        </Card>
      )}

      {activeTab === "board" && (
        <>
          <Row className="mb-3 align-items-end">
            <Col md="5" className="mb-2 mb-md-0">
              <Input
                type="search"
                placeholder="Buscar tarea, OP o producto"
                aria-label="Buscar tarea, OP o producto"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </Col>
            <Col md="3" className="mb-2 mb-md-0">
              <Input type="select" aria-label="Mesa" value={filterDesk} onChange={(e) => setFilterDesk(e.target.value)}>
                <option value="">Todas las mesas</option>
                {allDeskNumbers.map((d) => (
                  <option key={d} value={d}>{deskDisplayLabel(d, supervisorMapForUi)}</option>
                ))}
              </Input>
            </Col>
            <Col md="4" className="text-md-right">
              {canRedistribute && (
                <Button outline color={moveMode ? "warning" : "secondary"} onClick={() => setMoveMode((v) => !v)}
                  title="Arrastrar líneas de una mesa a otra">
                  {moveMode ? "Volver al tablero" : "Mover entre mesas"}
                </Button>
              )}
            </Col>
          </Row>

          {loading && tableCenterTasks.length === 0 ? (
            <div className="text-center py-5"><Spinner /></div>
          ) : moveMode && canRedistribute ? (
            <Card>
              <CardBody>
                <RedistributeBoard
                  tasks={tasks}
                  numDesks={numDesks}
                  specialDesks={specialDesks}
                  date={boardDay}
                  setDate={setFilterDate}
                  onMove={handleMoveTaskItem}
                  introText={<><strong>Mover entre mesas</strong>: arrastre una línea a otra mesa del día.</>}
                />
              </CardBody>
            </Card>
          ) : (
            <>
              {/* Sin mesa: cortadas que esperan cupo */}
              {sinMesaListas.length > 0 && (
                <Card className="mb-3" style={{ border: "1px solid #ffe8a3" }}>
                  <CardHeader className="py-2">
                    <strong>Sin mesa <Badge color="warning" className="ml-1">{sinMesaListas.length}</Badge></strong>
                    <small className="text-muted ml-2">Cortadas, esperan cupo. Entran a la primera mesa que se libere.</small>
                  </CardHeader>
                  <CardBody className="p-2">
                    <div className="tbs-grid">
                      {sinMesaListas.map((task) => (
                        <div key={task.id} className="tbs-board-item">
                          <div className="tbs-desk"><div className="tbs-desk-body">
                            {renderTaskCards([task])}
                            <Button size="sm" color="warning" outline onClick={() => handleAutoAssignDesk(task.id)}
                              title="El sistema elige la mesa con menos carga y cupo libre">
                              Asignar mesa
                            </Button>
                          </div></div>
                        </div>
                      ))}
                    </div>
                  </CardBody>
                </Card>
              )}

              {/* Las mesas del día */}
              <Card className="mb-3" style={{ border: "1px solid #e0e0e0" }}>
                <CardHeader style={{ backgroundColor: "#f8f9fa", padding: "8px 16px" }}>
                  <div className="d-flex justify-content-between align-items-center flex-wrap" style={{ gap: 8 }}>
                    <strong style={{ fontSize: 14 }}>
                      Mesas · {formatDate(boardDay)}
                      {boletasDelDia.length > 0 && (
                        <Button color="default" size="sm" className="ml-2" outline
                          onClick={() => openPrintBoletasForDate(boardDay)}
                          title="Imprimir las boletas de hoy (solo tareas con mesa y ya iniciadas)">
                          <i className="nc-icon nc-paper" /> Boletas del día
                        </Button>
                      )}
                    </strong>
                    <small className="text-muted">{dayDeskTaskCount} tarea(s)</small>
                  </div>
                </CardHeader>
                <CardBody className="p-2">
                  <div className="tbs-cols">
                    {deskNumbers.map((desk) => renderDeskColumn(boardDay, desk, dayDeskMap[desk] || []))}
                  </div>
                  <div className="mt-3 pt-2" style={{ borderTop: "1px solid #e0e0e0" }}>
                    <button type="button" className="btn btn-link p-0" aria-expanded={showCinchos}
                      onClick={() => setShowCinchos((v) => !v)}>
                      Cinchos del día {showCinchos ? "▾" : "▸"}
                    </button>
                    {showCinchos && cinchoRows.length === 0 && !cinchoStatusLoadingByDate[boardDay] && (
                      <p className="text-muted small mb-0 py-2">Sin cinchos para este día.</p>
                    )}
                  {showCinchos && (cinchoRows.length > 0 || cinchoStatusLoadingByDate[boardDay]) && (
                    <div className="mt-4 pt-3" style={{ borderTop: "2px solid #adb5bd" }}>
                      <CinchosDayBoard
                        rows={cinchoRows}
                        groupByOrderId={groupByOrderId}
                        workDateYmd={boardDay}
                        deliveredMap={cinchoDeliveredByDate[boardDay] || {}}
                        workStatusMap={cinchoWorkStatusByDate[boardDay] || {}}
                        loading={!!cinchoStatusLoadingByDate[boardDay]}
                        savingKey={cinchoSavingKey}
                        onToggleDelivered={(row, delivered) => handleToggleCinchoDelivered(row, delivered, boardDay)}
                        onWorkStatusChange={(row, workStatus) => handleCinchoWorkStatusChange(row, workStatus, boardDay)}
                      />
                    </div>
                  )}
                  </div>
                </CardBody>
              </Card>

              {/* Resumen del día: ventas en línea a despachar y lo que no tiene cuero */}
              <Card className="mb-3">
                <CardHeader className="py-2" style={{ cursor: "pointer" }} onClick={() => setShowSummary((v) => !v)}
                  role="button" aria-expanded={showSummary}>
                  <strong>Ventas en línea y cuero</strong>
                  <small className="text-muted ml-2">{showSummary ? "Ocultar ▾" : "Mostrar ▸"}</small>
                </CardHeader>
                {showSummary && (
                  <CardBody>
                    <Card className="mb-3" style={{ border: "1px solid #c5e1a5", background: "#f8fff4" }}>
                    <CardBody className="py-2">
                      <div className="d-flex flex-wrap align-items-start justify-content-between" style={{ gap: 8 }}>
                        <div>
                          <small className="text-muted d-block mb-1">
                            <strong>Ventas de ayer a despachar hoy</strong>
                            {oplDispatchSummary?.saleDate && oplDispatchSummary?.dispatchDate
                              ? ` — todas las ventas pedidas el ${formatDateGt(oplDispatchSummary.saleDate)}, salen el ${formatDateGt(oplDispatchSummary.dispatchDate)}`
                              : ""}
                          </small>
                          <small className="d-block">
                            {(oplDispatchSummary?.saleCount || 0)} ventas · {(oplDispatchSummary?.oplSaleCount || 0)} con OPL · {(oplDispatchSummary?.stockSaleCount || 0)} sin OPL · {(oplDispatchSummary?.unitCount || 0)} unidades
                            {oplDispatchSummary?.excludedCount
                              ? ` · ${oplDispatchSummary.excludedCount} anuladas/devueltas`
                              : ""}
                          </small>
                        </div>
                        <div className="d-flex" style={{ gap: 6 }}>
                          <Button
                            color="secondary"
                            outline
                            size="sm"
                            className="mb-0"
                            disabled={!oplDispatchSummary}
                            onClick={() => openOplDispatchSummaryPrintWindow(oplDispatchSummary)}
                          >
                            Imprimir
                          </Button>
                          <Button
                            color="success"
                            size="sm"
                            className="mb-0"
                            disabled={!oplDispatchSummary}
                            onClick={() => downloadOplDispatchSummaryExcel(oplDispatchSummary)}
                          >
                            Descargar Excel
                          </Button>
                        </div>
                      </div>
                      {(oplDispatchSummary?.sales || []).length === 0 ? (
                        <small className="text-muted d-block mt-2">No hay ventas en línea del día anterior.</small>
                      ) : (
                        <Table size="sm" className="mb-0 mt-2" responsive>
                          <thead>
                            <tr>
                              <th>Venta</th>
                              <th>Cliente</th>
                              <th>Salida</th>
                              <th>OPL</th>
                              <th>Productos</th>
                              <th className="text-center">Cant.</th>
                              <th>Estado</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(oplDispatchSummary.sales || []).slice(0, 40).map((sale) => {
                              const qty = (sale.lines || []).reduce((s, l) => s + Number(l.quantity || 0), 0);
                              return (
                                <tr key={sale.onlineSaleId}>
                                  <td>{sale.saleNumber || sale.onlineSaleId}</td>
                                  <td>
                                    {sale.customerName || "—"}
                                    {sale.phone ? <small className="d-block text-muted">{sale.phone}</small> : null}
                                  </td>
                                  <td>
                                    {sale.dispatchKind === "OPL" && "Genera OPL"}
                                    {sale.dispatchKind === "STOCK" && "Sin OPL (stock)"}
                                    {sale.dispatchKind === "MIXTA" && "Mixta"}
                                    {sale.dispatchKind === "ANULADA" && "Anulada"}
                                    {sale.dispatchKind === "PENDIENTE" && "Pendiente"}
                                    {!sale.dispatchKind && "—"}
                                  </td>
                                  <td>{sale.productionOrderCode || "—"}</td>
                                  <td style={{ fontSize: 12 }}>
                                    {(sale.lines || []).map((l, i) => (
                                      <div key={`${sale.onlineSaleId}-${i}`}>
                                        {[l.productCode, l.productName, l.colorName, l.size].filter(Boolean).join(" · ")}
                                      </div>
                                    ))}
                                  </td>
                                  <td className="text-center font-weight-bold">{qty}</td>
                                  <td>{sale.status || "—"}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </Table>
                      )}
                      {(oplDispatchSummary?.sales || []).length > 40 && (
                        <small className="text-muted d-block mt-1">
                          Mostrando 40 de {oplDispatchSummary.sales.length}. El Excel trae todas.
                        </small>
                      )}
                    </CardBody>
                  </Card>
                  <Row className="mb-3">
                    <Col md="6">
                      <Card className="mb-0" style={{ border: "1px solid #ffe8a3" }}>
                        <CardBody className="py-2">
                          <small className="text-muted d-block mb-1"><strong>Cola sin cuero</strong></small>
                          {(blockedLeather || []).length === 0 ? (
                            <small className="text-muted">No hay líneas bloqueadas por receta o ft².</small>
                          ) : (
                            <ul className="mb-0 pl-3" style={{ fontSize: 12 }}>
                              {blockedLeather.slice(0, 12).map((row) => (
                                <li key={`${row.productionOrderItemId}-${row.productCode}`}>
                                  {row.productionOrderCode} · {row.productCode} × {row.remainingQuantity}
                                  {row.reason ? ` — ${row.reason}` : ""}
                                </li>
                              ))}
                            </ul>
                          )}
                        </CardBody>
                      </Card>
                    </Col>
                    <Col md="6">
                      <Card className="mb-0">
                        <CardBody className="py-2">
                          <small className="text-muted d-block mb-1">
                            <strong>OP de venta del día</strong>
                            {daySalesSummary?.date ? ` (${formatDateGt(daySalesSummary.date)})` : ""}
                          </small>
                          <Row>
                            <Col>
                              <small className="d-block font-weight-bold">Van a producción</small>
                              {(daySalesSummary?.goingToProduction || []).length === 0 ? (
                                <small className="text-muted">Ninguna</small>
                              ) : (
                                <ul className="mb-0 pl-3" style={{ fontSize: 12 }}>
                                  {(daySalesSummary.goingToProduction || []).map((row) => (
                                    <li key={`go-${row.productionOrderId}`}>
                                      {row.onlineSale ? "OPL " : ""}{row.code}
                                      {row.reason ? ` — ${row.reason}` : ""}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </Col>
                            <Col>
                              <small className="d-block font-weight-bold">No van</small>
                              {(daySalesSummary?.notGoingToProduction || []).length === 0 ? (
                                <small className="text-muted">Ninguna</small>
                              ) : (
                                <ul className="mb-0 pl-3" style={{ fontSize: 12 }}>
                                  {(daySalesSummary.notGoingToProduction || []).map((row) => (
                                    <li key={`no-${row.productionOrderId}`}>
                                      {row.code}{row.reason ? ` — ${row.reason}` : ""}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </Col>
                          </Row>
                        </CardBody>
                      </Card>
                    </Col>
                  </Row>
                  </CardBody>
                )}
              </Card>
            </>
          )}
        </>
      )}

      <TaskReasonModal
        isOpen={!!reasonDialog}
        busy={reasonBusy}
        {...(reasonDialog ? REASON_DIALOGS[reasonDialog.kind] : {})}
        description={reasonDialog ? `${REASON_DIALOGS[reasonDialog.kind].description} (${reasonDialog.task.code})` : ""}
        onConfirm={handleReasonConfirm}
        onCancel={() => setReasonDialog(null)}
      />
      <TaskHistoryModal task={historyTask} onClose={() => setHistoryTask(null)} />
      <TaskAddItemsModal
        task={addItemsTask}
        onClose={() => setAddItemsTask(null)}
        onAdded={(updated) => {
          replaceTask(updated);
          setAddItemsTask(null);
          showSuccess("Productos agregados a la tarea");
        }}
      />
      <ConsolidatedOrdersModal
        isOpen={showConsolidated}
        onClose={() => setShowConsolidated(false)}
        onChanged={loadOrderGroups}
      />
      <DownloadOpsModal
        isOpen={showDownloadOpsModal}
        toggle={() => setShowDownloadOpsModal(false)}
        orders={ordersForDownload}
        tasks={organizerDayDeskTasks}
        dayDeskTasks={organizerDayDeskTasks}
        workDateYmd={printWorkDateYmd}
      />

      {/* Print Ticket Modal */}
      <Modal
        isOpen={!!printTaskId || (printBatchTaskIds?.length > 0)}
        toggle={closePrintModal}
        size="lg"
      >
        <ModalBody className="p-0">
          {printBatchTaskIds?.length > 0 ? (
            <TaskTicketPrint
              taskIds={printBatchTaskIds}
              supervisorByDesk={printSupervisorByDesk}
              autoPrintOnLoad
              onClose={closePrintModal}
            />
          ) : (
            printTaskId && (
              <TaskTicketPrint
                taskId={printTaskId}
                supervisorByDesk={printSupervisorByDesk}
                onClose={closePrintModal}
              />
            )
          )}
        </ModalBody>
      </Modal>

      {/* Detalle de tarea: concentra los campos que la tarjeta ya no muestra */}
      <Modal
        isOpen={!!detailTask}
        toggle={() => setDetailTask(null)}
        size="lg"
        scrollable
        centered
        fade
        className="tbs-modal"
      >
        <ModalHeader toggle={() => setDetailTask(null)} tag="div" close={<span />}>
          {(() => {
            const est = {
              PENDING: { txt: "Pendiente", bg: "#fff6e0", fg: "#8a6a00", bd: "#f2dfa8", line: "#fbc658" },
              IN_PROGRESS: { txt: "En proceso", bg: "#e8f6fb", fg: "#1f7d99", bd: "#bde3f0", line: "#51bcda" },
              COMPLETED: { txt: "Completada", bg: "#e9f8ef", fg: "#1e7f45", bd: "#bde8cd", line: "#6bd098" },
              CANCELLED: { txt: "Cancelada", bg: "#fdeeea", fg: "#a2432a", bd: "#f5cfc3", line: "#ef8157" },
              AWAITING_WAREHOUSE: { txt: "Esperando bodega", bg: "#f0f1f3", fg: "#54595f", bd: "#dfe2e5", line: "#9aa0a6" },
            }[detailTask?.status] || { txt: detailTask?.status || "-", bg: "#f0f1f3", fg: "#54595f", bd: "#dfe2e5", line: "#ced4da" };
            return (
              <div className="tbs-dtl-head" style={{ "--tbs-state": est.line }}>
                <div className="d-flex align-items-start justify-content-between" style={{ gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="tbs-dtl-code">{detailTask?.code || "Tarea"}</div>
                    <div className="tbs-dtl-sub">
                      <span className="tbs-pill" style={{ background: est.bg, color: est.fg, borderColor: est.bd }}>
                        {est.txt}
                      </span>
                      {detailTask?.productionOrderCode && (
                        <span className="tbs-op">{detailTask.productionOrderCode}</span>
                      )}
                      {detailTask?.desk && (
                        <span className="text-muted" style={{ fontSize: 11.5 }}>
                          {deskDisplayLabel(detailTask.desk, supervisorMapForUi)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="tbs-icon-btn"
                    onClick={() => setDetailTask(null)}
                    title="Cerrar"
                    aria-label="Cerrar"
                  >
                    <i className="nc-icon nc-simple-remove" />
                  </button>
                </div>
              </div>
            );
          })()}
        </ModalHeader>
        <ModalBody>
          {detailTask && (() => {
            const items = getTaskItems(detailTask);
            const extraHours = getTaskExtraHours(detailTask);
            const totalHours = detailTask.estimatedHours || 0;
            const baseHours = Math.max(totalHours - extraHours, 0);
            const dato = (label, valor) => (
              <div>
                <div className="lbl">{label}</div>
                <div className="val">{valor === null || valor === undefined || valor === "" ? "-" : valor}</div>
              </div>
            );
            const si = (v) => (v ? "Sí" : "No");
            /** Fase con indicador de color: se lee más rápido que un "Sí/No". */
            const fase = (label, hecho, textoFijo) => (
              <div>
                <div className="lbl">{label}</div>
                <div className="tbs-flag">
                  <span
                    className="tbs-dot"
                    style={{ background: textoFijo ? "#adb5bd" : hecho ? "#6bd098" : "#f0ad4e" }}
                  />
                  {textoFijo || si(hecho)}
                </div>
              </div>
            );
            return (
              <>
                <div className="tbs-detail-sec">Identificación</div>
                <div className="tbs-detail-grid">
                  {dato("Código de tarea", detailTask.code)}
                  {dato("Orden de producción", detailTask.productionOrderCode)}
                  {dato("Cantidad", detailTask.quantity ? detailTask.quantity + " uds" : null)}
                  {dato("Productos", items.length)}
                </div>
                {items.length > 0 && (
                  <div className="mt-3">
                    {items.map((item, i) => (
                      <div key={i} className="tbs-item-row">
                        <strong>{item.productCode}</strong>
                        {item.productName && <span className="text-muted">{item.productName}</span>}
                        {item.colorName && (
                          <span className="tbs-op" style={{ textTransform: "none" }}>{item.colorName}</span>
                        )}
                        {item.daySaleExtra && (
                          <span className="tbs-pill" style={{ background: "#fff8e6", color: "#8a6a00", borderColor: "#f2dfa8" }}>
                            Del día
                          </span>
                        )}
                        <span className="ml-auto font-weight-bold">×{item.quantity}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="tbs-detail-sec">Planificación</div>
                <div className="tbs-detail-grid">
                  {dato("Mesa asignada", detailTask.desk ? deskDisplayLabel(detailTask.desk, supervisorMapForUi) : "Sin mesa")}
                  {dato("Fecha programada", detailTask.scheduledDate ? formatDate(detailTask.scheduledDate) : null)}
                  {dato("Fecha de entrega", detailTask.deliveryDate ? formatDate(detailTask.deliveryDate) : null)}
                  {dato("Tiempo estimado", extraHours > 0
                    ? formatProductionDuration(baseHours) + " + " + formatProductionDuration(extraHours) + " del dia"
                    : formatProductionDuration(baseHours))}
                </div>

                <div className="tbs-detail-sec">Ejecución</div>
                <div className="tbs-detail-grid">
                  {dato("Hora de inicio", detailTask.startedAt ? formatDateTimeGt(detailTask.startedAt) : (detailTask.startTime || null))}
                  {dato("Hora de fin", detailTask.completedAt ? formatDateTimeGt(detailTask.completedAt) : null)}
                  {dato("Duración real", tiempoRealMinutos(detailTask)
                    ? formatProductionDuration(tiempoRealMinutos(detailTask) / 60)
                    : null)}
                  {dato("Mesa trabajada", detailTask.workedDesk || null)}
                </div>

                <div className="tbs-detail-sec">Avance de fases</div>
                <div className="tbs-detail-grid">
                  {fase("Cuero entregado", detailTask.leatherDelivered)}
                  {fase(
                    "Materiales entregados",
                    taskSkipsMaterials(detailTask) ? null : detailTask.materialsDelivered,
                    taskSkipsMaterials(detailTask) ? "No requiere" : null
                  )}
                  {fase("Troquel listo", detailTask.dieCutReady)}
                  {dato("Fecha de troquel", detailTask.dieCutDate ? formatDate(detailTask.dieCutDate) : null)}
                </div>

                {(detailTask.wasteQuantity || detailTask.wasteNotes) && (
                  <>
                    <div className="tbs-detail-sec">Merma</div>
                    <div className="tbs-detail-grid">
                      {dato("Cantidad", detailTask.wasteQuantity)}
                      {dato("Motivo", detailTask.wasteNotes)}
                    </div>
                  </>
                )}

                {detailTask.observations && (
                  <>
                    <div className="tbs-detail-sec">Observaciones</div>
                    <div style={{ fontSize: 12.5 }}>{detailTask.observations}</div>
                  </>
                )}
              </>
            );
          })()}
        </ModalBody>
        <ModalFooter>
          {taskYaIniciada(detailTask) && (
            <Button
              color="info"
              size="sm"
              onClick={() => {
                const t = detailTask;
                setDetailTask(null);
                if (t) openPrintForTask(t);
              }}
            >
              <i className="nc-icon nc-single-copy-04 mr-1" /> Imprimir boleta
            </Button>
          )}
          <Button color="secondary" outline size="sm" onClick={() => setDetailTask(null)}>
            Cerrar
          </Button>
        </ModalFooter>
      </Modal>


      <Modal
        isOpen={showDaySaleModal}
        toggle={() => {
          if (savingDaySaleItems) return;
          setShowDaySaleModal(false);
          setDaySaleTask(null);
          setDaySaleCandidates([]);
          setSelectedDaySaleItems([]);
        }}
        size="lg"
        modalClassName="day-sale-products-modal"
      >
        <ModalHeader
          toggle={() => {
            if (savingDaySaleItems) return;
            setShowDaySaleModal(false);
            setDaySaleTask(null);
            setDaySaleCandidates([]);
            setSelectedDaySaleItems([]);
          }}
        >
          Agregar productos de venta del dia
          {daySaleTask?.code ? ` · ${daySaleTask.code}` : ""}
        </ModalHeader>
        <ModalBody>
          {loadingDaySaleCandidates ? (
            <div className="text-center py-3">Cargando productos disponibles...</div>
          ) : daySaleCandidates.length === 0 ? (
            <Alert color="info" className="mb-0">
              No hay productos de venta del dia disponibles para agregar.
            </Alert>
          ) : (
            <>
              <small className="text-muted d-block mb-2">
                Los productos que ya se agregan a una tarea no vuelven a aparecer en otras.
              </small>
              <div className="mb-2">
                <small className="text-muted">
                  <strong>PO:</strong>{" "}
                  {daySaleModalOrderCodes.length > 0 ? daySaleModalOrderCodes.join(", ") : "—"}
                </small>
              </div>
              <Table responsive size="sm" bordered>
                <thead>
                  <tr>
                    <th style={{ width: 40 }}>Sel</th>
                    <th>Codigo</th>
                    <th>Producto</th>
                    <th>Color</th>
                    <th className="text-right">Cant.</th>
                    <th className="text-right">Tiempo</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {daySaleCandidates.map((item) => {
                    const assigned = Boolean(item.assignedTaskId);
                    return (
                      <tr key={item.productionOrderItemId} style={assigned ? { backgroundColor: "#f8f9fa", opacity: 0.8 } : undefined}>
                        <td className="text-center">
                          <input
                            type="checkbox"
                            checked={selectedDaySaleItems.includes(item.productionOrderItemId)}
                            onChange={() => toggleDaySaleItem(item.productionOrderItemId)}
                            disabled={savingDaySaleItems || assigned}
                            title={assigned ? "Ya fue agregado a otra tarea" : "Seleccionar producto"}
                          />
                        </td>
                        <td><strong>{item.productCode || "—"}</strong></td>
                        <td>{item.productName || "—"}</td>
                        <td>{item.colorName || "—"}</td>
                        <td className="text-right">{item.quantity || 0}</td>
                        <td className="text-right">{formatProductionDuration(item.estimatedHours || 0)}</td>
                        <td>
                          {assigned ? (
                            <small className="text-muted">
                              En {item.assignedTaskCode || "tarea"}
                              {item.assignedDesk
                                ? ` · ${deskDisplayLabel(
                                    item.assignedDesk,
                                    supervisorMapForDate(daySaleTask?.scheduledDate || getTodayYmdGuatemala())
                                  )}`
                                : " · Sin mesa"}
                            </small>
                          ) : (
                            <small className="text-success">Disponible</small>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              <div className="d-flex justify-content-between align-items-center mt-2">
                <small className="text-muted">
                  Base actual: <strong>{formatProductionDuration(getTaskBaseHours(daySaleTask || {}))}</strong> ·
                  Extra seleccionado: <strong>{formatProductionDuration(daySaleCandidates
                    .filter((c) => selectedDaySaleItems.includes(c.productionOrderItemId))
                    .reduce((sum, c) => sum + (c.estimatedHours || 0), 0))}</strong>
                </small>
                <div>
                  <Button
                    color="secondary"
                    className="mr-2"
                    onClick={() => {
                      if (savingDaySaleItems) return;
                      setShowDaySaleModal(false);
                      setDaySaleTask(null);
                      setDaySaleCandidates([]);
                      setSelectedDaySaleItems([]);
                    }}
                    disabled={savingDaySaleItems}
                  >
                    Cancelar
                  </Button>
                  <Button
                    color="warning"
                    onClick={handleAddDaySaleItems}
                    disabled={savingDaySaleItems || selectedDaySaleItems.length === 0}
                  >
                    {savingDaySaleItems ? "Agregando..." : `Agregar (${selectedDaySaleItems.length})`}
                  </Button>
                </div>
              </div>
            </>
          )}
        </ModalBody>
      </Modal>

      <Modal
        isOpen={showLeatherModal}
        toggle={() => {
          if (savingLeatherItems) return;
          setShowLeatherModal(false);
          setLeatherTask(null);
          setSelectedLeatherItems([]);
          setLeatherSelectionCount("");
        }}
        size="lg"
      >
        <ModalHeader
          toggle={() => {
            if (savingLeatherItems) return;
            setShowLeatherModal(false);
            setLeatherTask(null);
            setSelectedLeatherItems([]);
            setLeatherSelectionCount("");
          }}
        >
          Entrega de cuero por producto
          {leatherTask?.code ? ` · ${leatherTask.code}` : ""}
        </ModalHeader>
        <ModalBody>
          <Alert color="info">
            Seleccione los productos a los que se les entregará cuero para esta tarea. Se autocompletan los pendientes.
          </Alert>
          <div className="mb-2">
            <strong>OP:</strong> {leatherTask?.productionOrderCode || "—"}
          </div>
          <Row className="mb-2 align-items-end">
            <Col md="4">
              <Label className="mb-1">
                <strong>Entregar para cuántos productos</strong>
              </Label>
              <Input
                type="number"
                min="0"
                max={Math.max(
                  0,
                  (leatherTask?.items || []).filter((item) => !item.leatherDelivered).length
                )}
                value={leatherSelectionCount}
                disabled={savingLeatherItems}
                onChange={(e) => applyLeatherSelectionCount(e.target.value)}
              />
            </Col>
            <Col md="8">
              <Alert color="light" className="mb-0 py-2">
                Pendientes:{" "}
                <strong>
                  {(leatherTask?.items || []).filter((item) => !item.leatherDelivered).length}
                </strong>
                {" · "}Seleccionados: <strong>{selectedLeatherItems.length}</strong>
              </Alert>
            </Col>
          </Row>
          {(leatherTask?.items || []).length > 0 && (
            <div className="d-flex justify-content-end mb-2" style={{ gap: 8 }}>
              <Button
                size="sm"
                color="outline-dark"
                disabled={savingLeatherItems}
                onClick={() => applyLeatherSelectionCount((leatherTask?.items || []).filter((item) => !item.leatherDelivered).length)}
              >
                Seleccionar pendientes
              </Button>
              <Button
                size="sm"
                color="outline-secondary"
                disabled={savingLeatherItems}
                onClick={() => applyLeatherSelectionCount(0)}
              >
                Limpiar selección
              </Button>
            </div>
          )}
          <Table responsive size="sm" bordered>
            <thead>
              <tr>
                <th style={{ width: 40 }}>Sel</th>
                <th>Producto</th>
                <th>Color</th>
                <th className="text-right">Cant.</th>
                <th>Estado cuero</th>
              </tr>
            </thead>
            <tbody>
              {(leatherTask?.items || []).map((item) => (
                <tr key={item.id}>
                  <td className="text-center">
                    <input
                      type="checkbox"
                      checked={selectedLeatherItems.includes(item.id)}
                      disabled={savingLeatherItems || item.leatherDelivered}
                      onChange={() => toggleLeatherItemSelection(item.id)}
                    />
                  </td>
                  <td>
                    <strong>{item.productCode || "—"}</strong>
                    {item.productName ? <span className="text-muted"> {item.productName}</span> : null}
                  </td>
                  <td>{item.colorName || "—"}</td>
                  <td className="text-right">{item.quantity || 0}</td>
                  <td>
                    {item.leatherDelivered ? (
                      <Badge color="success">Entregado</Badge>
                    ) : (
                      <Badge color="warning">Pendiente</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="d-flex justify-content-end mt-3">
            <Button
              color="secondary"
              className="mr-2"
              disabled={savingLeatherItems}
              onClick={() => {
                if (savingLeatherItems) return;
                setShowLeatherModal(false);
                setLeatherTask(null);
                setSelectedLeatherItems([]);
                setLeatherSelectionCount("");
              }}
            >
              Cancelar
            </Button>
            <Button
              color="dark"
              disabled={savingLeatherItems || selectedLeatherItems.length === 0}
              onClick={handleConfirmLeatherDelivery}
            >
              {savingLeatherItems ? "Guardando..." : `Entregar cuero (${selectedLeatherItems.length})`}
            </Button>
          </div>
        </ModalBody>
      </Modal>

      <Modal isOpen={showDeskSupervisorsModal} toggle={() => !savingDeskSupervisors && setShowDeskSupervisorsModal(false)}>
        <ModalHeader toggle={() => !savingDeskSupervisors && setShowDeskSupervisorsModal(false)}>
          Encargados por mesa
        </ModalHeader>
        <ModalBody>
          <p className="text-muted small mb-2">
            Vigencia desde: <strong>{formatDateGt(deskSupervisorModalDate)}</strong>
            {" "}(filtro del tablero o hoy). Los nombres se mantienen en todos los días siguientes hasta que
            guardes un cambio con otra fecha efectiva.
          </p>
          <Row className="mb-2">
            <Col md="6">
              <FormGroup className="mb-0">
                <Label className="mb-1">Cantidad de mesas activas</Label>
                <Input
                  bsSize="sm"
                  type="number"
                  min="1"
                  max="32"
                  value={deskCountDraft}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDeskCountDraft(v);
                    setDeskSupervisorDraft((prev) => normalizeSupervisorRowsForCount(prev, v));
                  }}
                />
                <div className="text-muted small mt-1">
                  Si reduces la cantidad, las tareas en mesas fuera de rango se moverán a <strong>Sin asignar</strong>.
                </div>
              </FormGroup>
            </Col>
          </Row>
          <Table size="sm" bordered responsive>
            <thead>
              <tr>
                <th>Mesa</th>
                <th>Encargado</th>
              </tr>
            </thead>
            <tbody>
              {deskSupervisorDraft.map((row) => (
                <tr key={row.desk}>
                  <td className="align-middle">{row.desk}</td>
                  <td>
                    <Input
                      bsSize="sm"
                      value={row.supervisorName}
                      placeholder="Nombre"
                      onChange={(e) => {
                        const v = e.target.value;
                        setDeskSupervisorDraft((prev) =>
                          prev.map((r) => (r.desk === row.desk ? { ...r, supervisorName: v } : r))
                        );
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="p-2 mt-2" style={{ border: "2px solid #9b59b6", borderRadius: 6 }}>
            <FormGroup check className="mb-2">
              <Label check>
                <Input
                  type="checkbox"
                  checked={maquilaDraft.enabled}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setMaquilaDraft((m) => ({ ...m, enabled: on }));
                  }}
                />{" "}
                <strong>Mesa de maquila</strong>
              </Label>
            </FormGroup>
            <div className="text-muted small mb-2">
              Mesa aparte para lo que se manda a maquilar. El sistema nunca le reparte tareas solo:
              se le pasan a mano (Mover entre mesas o la mesa de la tarea). No cuenta en el cupo de la planta.
            </div>
            {maquilaDraft.enabled && (
              <Row>
                <Col xs="3">
                  <FormGroup className="mb-0">
                    <Label className="mb-1 small">Número</Label>
                    <Input
                      bsSize="sm"
                      type="number"
                      min="1"
                      max="32"
                      value={maquilaDraft.desk}
                      onChange={(e) => {
                        const v = e.target.value;
                        setMaquilaDraft((m) => ({ ...m, desk: v }));
                      }}
                    />
                  </FormGroup>
                </Col>
                <Col xs="4">
                  <FormGroup className="mb-0">
                    <Label className="mb-1 small">Nombre</Label>
                    <Input
                      bsSize="sm"
                      value={maquilaDraft.name}
                      placeholder="Maquila"
                      maxLength={100}
                      onChange={(e) => {
                        const v = e.target.value;
                        setMaquilaDraft((m) => ({ ...m, name: v }));
                      }}
                    />
                  </FormGroup>
                </Col>
                <Col xs="5">
                  <FormGroup className="mb-0">
                    <Label className="mb-1 small">Encargado</Label>
                    <Input
                      bsSize="sm"
                      value={maquilaDraft.supervisorName}
                      placeholder="Nombre"
                      onChange={(e) => {
                        const v = e.target.value;
                        setMaquilaDraft((m) => ({ ...m, supervisorName: v }));
                      }}
                    />
                  </FormGroup>
                </Col>
              </Row>
            )}
          </div>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" disabled={savingDeskSupervisors} onClick={() => setShowDeskSupervisorsModal(false)}>
            Cancelar
          </Button>
          <Button color="primary" disabled={savingDeskSupervisors} onClick={saveDeskSupervisorsModal}>
            {savingDeskSupervisors ? "Guardando..." : "Guardar"}
          </Button>
        </ModalFooter>
      </Modal>

      <Modal isOpen={showQuickGuide} toggle={() => setShowQuickGuide(false)} size="lg">
        <ModalHeader toggle={() => setShowQuickGuide(false)}>
          Guia Rapida: Flujo de Tareas por Estacion
        </ModalHeader>
        <ModalBody>
          <Alert color="info" className="mb-2">
            Un solo tablero para el día: siga estos 4 pasos.
          </Alert>
          <ol className="mb-2" style={{ paddingLeft: "18px" }}>
            <li className="mb-1"><strong>Armar el día</strong>: elija las OPs y qué parte de cada una va hoy. El sistema llena el día según las mesas activas y lo que no cabe queda para otro día.</li>
            <li className="mb-1"><strong>Por cortar</strong>: entregue el cuero y marque el corte. Al quedar toda la tarea cortada, el sistema le asigna mesa.</li>
            <li className="mb-1"><strong>En la mesa</strong>: Iniciar, Pausar o Completar desde la tarjeta. Pausar y Cancelar piden motivo.</li>
            <li className="mb-1"><strong>Atrasadas</strong>: lo que no se terminó sigue al día siguiente; ahí se reprograma lo pendiente.</li>
          </ol>
          <Alert color="light" style={{ border: "1px solid #e2e8f0" }}>
            Para mover una línea de una mesa a otra use «Mover entre mesas».
          </Alert>
        </ModalBody>
      </Modal>

    </div>
  );
}

export default TasksByTable;
