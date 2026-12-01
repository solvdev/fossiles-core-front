import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import {
  createLeatherRequisition,
  getLeatherRequisitionQueue,
  getLeatherRequisitions,
} from "../../services/leatherInventoryService";
import { openLeatherRequisitionPrint } from "../../utils/leatherRequisitionPrint";
import { leatherRequisitionStyles } from "./leatherRequisitionStyles";

/**
 * «Cuero por entregar»: Materiales entrega a producción los pies² exactos que pide cada tarea.
 *
 * Se tocan productos (o la tarea completa), abajo se ve cuánto sale de cada cuero contra el stock
 * del kardex, y al confirmar se registra un vale (REQC-…) que se imprime para firmar.
 * Funciona igual en computadora y en teléfono: en pantallas angostas cada producto es una tarjeta.
 */

const RECEIVER_KEY = "fossiles.leatherRequisition.receivedBy";

const STATUS = {
  PENDIENTE: { cls: "pend", label: "Pendiente" },
  ENTREGADO: { cls: "ok", label: "Entregado" },
  SIN_RECETA: { cls: "bad", label: "Sin receta" },
  NO_LLEVA: { cls: "muted", label: "No lleva cuero" },
  CUBIERTO_OP: { cls: "info", label: "Cubierto por OP" },
};

const FAMILY = {
  VENTA_EN_LINEA: { label: "OPL", cls: "opl" },
  CLIENTE_KIOSKO: { label: "OPCK", cls: "opck" },
  NORMAL: { label: "OPK", cls: "" },
  DISTRIBUTION: { label: "OPD", cls: "" },
  MARCAS: { label: "OPV", cls: "" },
  INTERNA: { label: "OPI", cls: "" },
};

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

const fmt = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString("es-GT", { maximumFractionDigits: 2 }) : "—";
};

const fmtDate = (iso) => {
  if (!iso) return "sin fecha";
  const [y, m, d] = String(iso).split("T")[0].split("-");
  return d && m ? `${d}/${m}/${String(y).slice(2)}` : iso;
};

const selectable = (item) => item.leatherStatus !== "ENTREGADO";

const readReceiver = () => {
  try {
    return localStorage.getItem(RECEIVER_KEY) || "";
  } catch (e) {
    return "";
  }
};

const saveReceiver = (value) => {
  try {
    localStorage.setItem(RECEIVER_KEY, value);
  } catch (e) {
    // sin almacenamiento: solo no se recuerda
  }
};

const emptyDraft = (taskId) => ({ taskId, actualFt2: "", reason: "", manualMaterialId: "" });

/** Pies² que salen por una línea marcada: lo escrito, o lo exacto de la receta. */
const lineFt2 = (item, draft) => {
  const typed = num(draft?.actualFt2);
  if (typed !== null) return typed;
  if (item.leatherStatus === "PENDIENTE") return Number(item.ft2Total) || 0;
  return 0;
};

/** Material que sale por una línea marcada. */
const lineMaterial = (item, draft) =>
  item.leatherStatus === "SIN_RECETA" ? num(draft?.manualMaterialId) : item.materialId;

const differsFromRecipe = (item, draft) => {
  const typed = num(draft?.actualFt2);
  return item.leatherStatus === "PENDIENTE" && typed !== null
    && Math.abs(typed - (Number(item.ft2Total) || 0)) > 0.0005;
};

/** Qué le falta a una línea marcada para poder entregarse (null = lista). */
const lineProblem = (item, draft) => {
  const typed = num(draft?.actualFt2);
  const reason = (draft?.reason || "").trim();
  if (draft?.actualFt2 && typed === null) return "Pies² inválidos";
  if (typed !== null && typed < 0) return "Pies² negativos";
  if (item.leatherStatus === "SIN_RECETA") {
    if (!num(draft?.manualMaterialId)) return "Elija el cuero";
    if (typed === null) return "Escriba los pies²";
    if (!reason) return "Escriba el motivo";
    return null;
  }
  if (differsFromRecipe(item, draft) && !reason) return "Distinto a la receta: escriba el motivo";
  return null;
};

/** Fecha que manda: la de troquel prevista o, si no hay, la programada. */
const taskWhen = (t) => [t.dieCutPlannedDate, t.scheduledDate].filter(Boolean).sort()[0] || null;

const LeatherRequisitionTab = ({ initialSearch = "" }) => {
  const [queue, setQueue] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [scope, setScope] = useState(initialSearch ? "ALL" : "URGENT");
  const [search, setSearch] = useState(initialSearch);
  const [materialFilter, setMaterialFilter] = useState("");
  // taskItemId -> { taskId, actualFt2, reason, manualMaterialId }
  const [selected, setSelected] = useState({});
  const [collapsed, setCollapsed] = useState({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [receivedBy, setReceivedBy] = useState(readReceiver);
  const [observations, setObservations] = useState("");
  const [saving, setSaving] = useState(false);

  const [showHistory, setShowHistory] = useState(false);
  const [historyFrom, setHistoryFrom] = useState(todayIso());
  const [historyTo, setHistoryTo] = useState(todayIso());
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setQueue(await getLeatherRequisitionQueue());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      setHistory(await getLeatherRequisitions(historyFrom, historyTo));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingHistory(false);
    }
  }, [historyFrom, historyTo]);

  useEffect(() => {
    if (showHistory) loadHistory();
  }, [showHistory, loadHistory]);

  const stockById = useMemo(() => {
    const map = {};
    (queue?.stock || []).forEach((s) => {
      map[s.materialId] = s;
    });
    return map;
  }, [queue]);

  const canDeliver = Boolean(queue?.canDeliver);
  const today = todayIso();

  const scopedTasks = useMemo(() => (queue?.tasks || []).filter((t) => {
    if (scope !== "URGENT") return true;
    const when = taskWhen(t);
    return !when || when <= today;
  }), [queue, scope, today]);

  const visibleTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mat = num(materialFilter);
    return scopedTasks.filter((t) => {
      if (mat && !(t.items || []).some((i) => i.materialId === mat && selectable(i))) return false;
      if (!q) return true;
      const hay = [t.taskCode, t.productionOrderCode, t.customerName,
        ...(t.items || []).flatMap((i) => [i.productCode, i.productName, i.colorName, i.materialName])]
        .filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [scopedTasks, search, materialFilter]);

  /** Lo que falta entregar en lo que está a la vista: pies² por cuero contra stock, y sin receta. */
  const pendingSummary = useMemo(() => {
    const byMaterial = {};
    let noRecipe = 0;
    visibleTasks.forEach((t) => (t.items || []).forEach((i) => {
      if (i.leatherStatus === "SIN_RECETA") noRecipe += 1;
      if (i.leatherStatus !== "PENDIENTE" || !i.materialId) return;
      byMaterial[i.materialId] = (byMaterial[i.materialId] || 0) + (Number(i.ft2Total) || 0);
    }));
    const materials = Object.entries(byMaterial).map(([id, ft2]) => {
      const stock = stockById[id];
      const available = Number(stock?.availableFt2) || 0;
      return { materialId: Number(id), name: stock?.materialName || `Material ${id}`, ft2, available, short: ft2 > available + 0.0005 };
    }).sort((a, b) => b.ft2 - a.ft2);
    return { materials, noRecipe, totalFt2: materials.reduce((s, m) => s + m.ft2, 0) };
  }, [visibleTasks, stockById]);

  const itemIndex = useMemo(() => {
    const map = {};
    (queue?.tasks || []).forEach((t) => (t.items || []).forEach((i) => {
      map[i.taskItemId] = { task: t, item: i };
    }));
    return map;
  }, [queue]);

  const selectedEntries = useMemo(
    () => Object.entries(selected).map(([id, draft]) => ({ ...itemIndex[id], draft })).filter((e) => e.item),
    [selected, itemIndex]
  );

  /** Total por cuero de lo marcado, contra el stock del kardex. */
  const selectionSummary = useMemo(() => {
    const byMaterial = {};
    selectedEntries.forEach(({ item, draft }) => {
      const materialId = lineMaterial(item, draft);
      const ft2 = lineFt2(item, draft);
      if (!materialId || ft2 <= 0 || item.leatherStatus === "CUBIERTO_OP" || item.leatherStatus === "NO_LLEVA") return;
      byMaterial[materialId] = (byMaterial[materialId] || 0) + ft2;
    });
    return Object.entries(byMaterial).map(([materialId, ft2]) => {
      const stock = stockById[materialId];
      const available = Number(stock?.availableFt2) || 0;
      return { materialId: Number(materialId), name: stock?.materialName || `Material ${materialId}`, ft2, available, short: ft2 > available + 0.0005 };
    }).sort((a, b) => b.ft2 - a.ft2);
  }, [selectedEntries, stockById]);

  const problems = selectedEntries.map((e) => ({ ...e, problem: lineProblem(e.item, e.draft) })).filter((e) => e.problem);
  const anyShort = selectionSummary.some((s) => s.short);
  const taskCount = new Set(selectedEntries.map((e) => e.task?.taskId)).size;
  const blockReason = problems.length > 0
    ? `${problems[0].item.productCode || "Un producto"}: ${problems[0].problem}`
    : anyShort ? "No alcanza el stock de algún cuero" : null;

  const toggleItem = (task, item) => {
    if (!canDeliver || !selectable(item)) return;
    setSelected((prev) => {
      const next = { ...prev };
      if (next[item.taskItemId]) delete next[item.taskItemId];
      else next[item.taskItemId] = emptyDraft(task.taskId);
      return next;
    });
  };

  const toggleTask = (task) => {
    if (!canDeliver) return;
    const items = (task.items || []).filter(selectable);
    const allOn = items.length > 0 && items.every((i) => selected[i.taskItemId]);
    setSelected((prev) => {
      const next = { ...prev };
      items.forEach((i) => {
        if (allOn) delete next[i.taskItemId];
        else if (!next[i.taskItemId]) next[i.taskItemId] = emptyDraft(task.taskId);
      });
      return next;
    });
  };

  const selectAllVisible = () => {
    if (!canDeliver) return;
    setSelected((prev) => {
      const next = { ...prev };
      visibleTasks.forEach((t) => (t.items || []).filter(selectable).forEach((i) => {
        if (!next[i.taskItemId]) next[i.taskItemId] = emptyDraft(t.taskId);
      }));
      return next;
    });
  };

  const updateDraft = (taskItemId, field, value) =>
    setSelected((prev) => (prev[taskItemId] ? { ...prev, [taskItemId]: { ...prev[taskItemId], [field]: value } } : prev));

  const submit = async () => {
    const who = receivedBy.trim();
    if (!who) {
      setError("Indique quién recibe el cuero.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const lines = selectedEntries.map(({ item, draft }) => ({
        taskId: draft.taskId,
        taskItemId: item.taskItemId,
        actualFt2: num(draft.actualFt2),
        reason: (draft.reason || "").trim() || null,
        manualMaterialId: item.leatherStatus === "SIN_RECETA" ? num(draft.manualMaterialId) : null,
      }));
      const vale = await createLeatherRequisition({ receivedBy: who, observations: observations.trim() || null, lines });
      saveReceiver(who);
      setConfirmOpen(false);
      setSelected({});
      setObservations("");
      setNotice(`Vale ${vale.code} registrado: ${lines.length} producto(s) de ${taskCount} tarea(s).`);
      openLeatherRequisitionPrint(vale);
      await load();
      if (showHistory) loadHistory();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  // ───────────────────────────────────────────── Producto

  const renderItem = (task, item) => {
    const draft = selected[item.taskItemId];
    const st = STATUS[item.leatherStatus] || { cls: "muted", label: item.leatherStatus };
    const problem = draft ? lineProblem(item, draft) : null;
    const needsReason = item.leatherStatus === "SIN_RECETA" || differsFromRecipe(item, draft);
    const stock = item.materialId ? stockById[item.materialId] : null;
    const short = stock && item.leatherStatus === "PENDIENTE"
      && (Number(item.ft2Total) || 0) > (Number(stock.availableFt2) || 0) + 0.0005;
    const clickable = canDeliver && selectable(item);
    const editable = draft && (item.leatherStatus === "PENDIENTE" || item.leatherStatus === "SIN_RECETA");

    return (
      <div
        key={item.taskItemId}
        className={`lrq-row${draft ? " is-sel" : ""}${clickable ? " is-click" : ""}${item.leatherStatus === "ENTREGADO" ? " is-done" : ""}`}
        onClick={(e) => {
          if (!clickable || e.target.closest("input,select,button,textarea,label")) return;
          toggleItem(task, item);
        }}
      >
        <div className="lrq-c-check">
          {clickable && (
            <input
              type="checkbox"
              className="lrq-check"
              checked={Boolean(draft)}
              onChange={() => toggleItem(task, item)}
              aria-label={`Entregar cuero de ${item.productCode || "producto"}`}
            />
          )}
        </div>
        <div className="lrq-c-prod">
          <div className="lrq-prod"><strong>{item.productCode}</strong> {item.colorName}</div>
          <div className="lrq-sub">{item.productName}<span className="lrq-m-only"> · {item.quantity} u.</span></div>
        </div>
        <div className="lrq-c-qty">{item.quantity}</div>
        <div className="lrq-c-leather">
          {item.leatherStatus === "SIN_RECETA" && draft ? (
            <select
              className="lrq-input"
              value={draft.manualMaterialId}
              onChange={(e) => updateDraft(item.taskItemId, "manualMaterialId", e.target.value)}
            >
              <option value="">Elija el cuero…</option>
              {(queue?.stock || []).map((s) => (
                <option key={s.materialId} value={s.materialId}>{s.materialName} ({fmt(s.availableFt2)} ft²)</option>
              ))}
            </select>
          ) : item.leatherStatus === "SIN_RECETA" ? (
            <span className="lrq-sub">Sin receta de cuero. Márquelo para elegir el cuero y los pies².</span>
          ) : (
            <>
              <div>{item.materialName || "—"}</div>
              {stock && item.leatherStatus === "PENDIENTE" && (
                <div className={`lrq-sub${short ? " lrq-short" : ""}`}>Stock {fmt(stock.availableFt2)} ft²</div>
              )}
            </>
          )}
        </div>
        <div className="lrq-c-ft2">
          {item.ft2Total != null && (
            <>
              <span className="lrq-ft2">{fmt(item.ft2Total)}</span>
              <span className="lrq-sub"> ft²{item.ft2PerUnit != null ? ` · ${fmt(item.ft2PerUnit)}/u` : ""}</span>
            </>
          )}
        </div>
        <div className="lrq-c-deliver">
          {item.leatherStatus === "ENTREGADO" ? (
            <span className="lrq-sub">
              {item.deliveredFt2 != null ? `${fmt(item.deliveredFt2)} ft² entregados` : "Entregado"}
              {item.requisitionCode ? ` · ${item.requisitionCode}` : ""}
            </span>
          ) : editable ? (
            <>
              <input
                className="lrq-input"
                inputMode="decimal"
                placeholder={item.ft2Total != null ? `${fmt(item.ft2Total)} exacto` : "ft² entregados"}
                value={draft.actualFt2}
                onChange={(e) => updateDraft(item.taskItemId, "actualFt2", e.target.value)}
              />
              {needsReason && (
                <input
                  className="lrq-input"
                  placeholder="Motivo (merma, pieza mala…)"
                  value={draft.reason}
                  onChange={(e) => updateDraft(item.taskItemId, "reason", e.target.value)}
                />
              )}
              {problem && <div className="lrq-err">{problem}</div>}
            </>
          ) : draft ? (
            <span className="lrq-sub">{item.leatherStatus === "NO_LLEVA" ? "Se marca sin descontar" : "Ya cubierto: no descuenta"}</span>
          ) : null}
        </div>
        <div className="lrq-c-status">
          <span className={`lrq-pill ${st.cls}`}>{st.label}</span>
          {item.dieCutReady && <div className="lrq-sub">Ya troquelado</div>}
        </div>
      </div>
    );
  };

  // ───────────────────────────────────────────── Tarea

  const renderTask = (task) => {
    const pending = (task.items || []).filter(selectable);
    const allOn = pending.length > 0 && pending.every((i) => selected[i.taskItemId]);
    const someOn = pending.some((i) => selected[i.taskItemId]);
    const ft2 = pending.reduce((s, i) => s + (i.leatherStatus === "PENDIENTE" ? Number(i.ft2Total) || 0 : 0), 0);
    const noRecipe = pending.filter((i) => i.leatherStatus === "SIN_RECETA").length;
    const when = taskWhen(task);
    const late = when && when < today;
    const isToday = when === today;
    const fam = FAMILY[task.orderType] || null;
    const isCollapsed = collapsed[task.taskId];
    return (
      <section key={task.taskId} className={`lrq-task${allOn ? " is-all" : ""}${late ? " is-late" : ""}`}>
        <header className="lrq-task-h">
          {canDeliver && pending.length > 0 ? (
            <input
              type="checkbox"
              className="lrq-check"
              checked={allOn}
              ref={(el) => { if (el) el.indeterminate = someOn && !allOn; }}
              onChange={() => toggleTask(task)}
              aria-label={`Marcar toda la tarea ${task.taskCode}`}
            />
          ) : <span className="lrq-check-space" />}
          <button
            type="button"
            className="lrq-task-title"
            onClick={() => setCollapsed((p) => ({ ...p, [task.taskId]: !p[task.taskId] }))}
            aria-expanded={!isCollapsed}
          >
            <span className="lrq-code">{task.taskCode}</span>
            <span className="lrq-op">{task.productionOrderCode}</span>
            {fam && <span className={`lrq-fam ${fam.cls}`}>{fam.label}</span>}
            {task.customerName && <span className="lrq-cust">{task.customerName}</span>}
          </button>
          <div className="lrq-task-meta">
            {task.desk ? <span className="lrq-chip">Mesa {task.desk}</span> : null}
            <span className={`lrq-chip${late ? " late" : isToday ? " today" : ""}`}>
              Troquel {late ? "atrasado · " : isToday ? "hoy · " : ""}{fmtDate(when)}
            </span>
            {noRecipe > 0 && <span className="lrq-chip bad">{noRecipe} sin receta</span>}
            <span className="lrq-total">{fmt(ft2)} ft²</span>
            <span className="lrq-caret" aria-hidden="true">{isCollapsed ? "▸" : "▾"}</span>
          </div>
        </header>
        {!isCollapsed && <div className="lrq-rows">{(task.items || []).map((i) => renderItem(task, i))}</div>}
      </section>
    );
  };

  const materialsInQueue = useMemo(() => {
    const ids = new Set();
    scopedTasks.forEach((t) => (t.items || []).forEach((i) => {
      if (i.materialId && selectable(i)) ids.add(i.materialId);
    }));
    return (queue?.stock || []).filter((s) => ids.has(s.materialId));
  }, [queue, scopedTasks]);

  const urgentCount = (queue?.tasks || []).filter((t) => { const w = taskWhen(t); return !w || w <= today; }).length;
  const allCount = (queue?.tasks || []).length;

  return (
    <div className="lrq lrq-page">
      <style>{leatherRequisitionStyles}</style>
      {error && <Alert color="danger" toggle={() => setError(null)}>{error}</Alert>}
      {notice && <Alert color="success" toggle={() => setNotice(null)}>{notice}</Alert>}

      {/* Resumen de lo pendiente */}
      <div className="lrq-kpis">
        <div className="lrq-kpi">
          <div className="lrq-kpi-n">{visibleTasks.length}</div>
          <div className="lrq-kpi-l">tareas con cuero pendiente</div>
        </div>
        <div className="lrq-kpi">
          <div className="lrq-kpi-n">{fmt(pendingSummary.totalFt2)}</div>
          <div className="lrq-kpi-l">ft² por entregar</div>
        </div>
        {pendingSummary.noRecipe > 0 && (
          <div className="lrq-kpi warn">
            <div className="lrq-kpi-n">{pendingSummary.noRecipe}</div>
            <div className="lrq-kpi-l">productos sin receta</div>
          </div>
        )}
        <div className="lrq-kpi lrq-kpi-wide">
          <div className="lrq-kpi-l">Por cuero (pedido / stock)</div>
          <div className="lrq-mats">
            {pendingSummary.materials.length === 0 && <span className="lrq-sub">Nada pendiente</span>}
            {pendingSummary.materials.slice(0, 6).map((m) => (
              <button
                type="button"
                key={m.materialId}
                className={`lrq-mat${m.short ? " short" : ""}${num(materialFilter) === m.materialId ? " on" : ""}`}
                onClick={() => setMaterialFilter((v) => (num(v) === m.materialId ? "" : String(m.materialId)))}
                title={m.short ? "No alcanza el stock" : "Filtrar por este cuero"}
              >
                {m.name} <b>{fmt(m.ft2)}</b> / {fmt(m.available)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="lrq-tools">
        <div className="lrq-seg" role="group" aria-label="Qué mostrar">
          <button type="button" aria-pressed={scope === "URGENT"} onClick={() => setScope("URGENT")}>
            Hoy y atrasadas ({urgentCount})
          </button>
          <button type="button" aria-pressed={scope === "ALL"} onClick={() => setScope("ALL")}>
            Todas ({allCount})
          </button>
        </div>
        <select className="lrq-input lrq-grow" value={materialFilter} onChange={(e) => setMaterialFilter(e.target.value)}>
          <option value="">Todos los cueros</option>
          {materialsInQueue.map((s) => <option key={s.materialId} value={s.materialId}>{s.materialName}</option>)}
        </select>
        <input
          className="lrq-input lrq-grow"
          type="search"
          placeholder="Buscar tarea, OP, producto…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button type="button" className="lrq-btn" onClick={load} disabled={loading}>
          {loading ? <Spinner size="sm" /> : "Actualizar"}
        </button>
        <button type="button" className="lrq-btn ghost" onClick={() => setShowHistory((v) => !v)}>
          {showHistory ? "Ocultar vales" : "Vales entregados"}
        </button>
      </div>

      {queue && !canDeliver && (
        <div className="lrq-note">Solo consulta: su usuario no tiene el permiso para entregar cuero.</div>
      )}
      {queue && canDeliver && !queue.materialsOwnsLeather && (
        <div className="lrq-note">Producción también puede marcar cuero desde Armar el día mientras no se active la entrega solo por Materiales.</div>
      )}

      {showHistory && (
        <section className="lrq-task lrq-history">
          <header className="lrq-task-h">
            <strong className="lrq-grow">Vales de cuero entregados</strong>
            <input type="date" className="lrq-input" value={historyFrom} onChange={(e) => setHistoryFrom(e.target.value)} />
            <input type="date" className="lrq-input" value={historyTo} onChange={(e) => setHistoryTo(e.target.value)} />
            {loadingHistory && <Spinner size="sm" />}
          </header>
          <div className="lrq-rows">
            {history.length === 0 && <div className="lrq-empty-row">Sin vales en esas fechas.</div>}
            {history.map((v) => {
              const total = (v.totals || []).reduce((s, t) => s + (Number(t.ft2) || 0), 0);
              const voided = (v.lines || []).filter((l) => l.status === "ANULADA").length;
              return (
                <div key={v.id} className="lrq-vale">
                  <div><strong>{v.code}</strong> <span className="lrq-sub">{v.createdAt ? new Date(v.createdAt).toLocaleString("es-GT", { dateStyle: "short", timeStyle: "short" }) : ""}</span></div>
                  <div className="lrq-sub">Recibe {v.receivedBy} · entrega {v.deliveredBy}</div>
                  <div>{(v.lines || []).length} producto(s) · <b>{fmt(total)} ft²</b>{voided > 0 ? ` · ${voided} anulada(s)` : ""}</div>
                  <button type="button" className="lrq-btn ghost sm" onClick={() => openLeatherRequisitionPrint(v)}>Reimprimir</button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Lista */}
      {loading && !queue ? (
        <div className="lrq-empty"><Spinner /></div>
      ) : visibleTasks.length === 0 ? (
        <div className="lrq-empty">
          {scope === "URGENT" && allCount > 0
            ? <>No hay cuero pendiente para hoy. <button type="button" className="lrq-link" onClick={() => setScope("ALL")}>Ver todas ({allCount})</button></>
            : "No hay cuero pendiente de entregar."}
        </div>
      ) : (
        <>
          <div className="lrq-cols" aria-hidden="true">
            <span />
            <span>Producto</span>
            <span>Cant.</span>
            <span>Cuero</span>
            <span>Receta</span>
            <span>Entregar</span>
            <span>Estado</span>
          </div>
          {visibleTasks.map(renderTask)}
        </>
      )}

      {/* Barra de entrega */}
      {canDeliver && (
        <div className={`lrq-bar${selectedEntries.length > 0 ? " has-sel" : ""}`}>
          <div className="lrq-bar-info">
            {selectedEntries.length === 0 ? (
              <span className="lrq-sub">Toque productos o tareas completas. Se entrega lo exacto de la receta; si entrega otra cantidad, escríbala con su motivo.</span>
            ) : (
              <>
                <strong>{selectedEntries.length} producto(s) · {taskCount} tarea(s)</strong>
                <div className="lrq-mats">
                  {selectionSummary.map((s) => (
                    <span key={s.materialId} className={`lrq-mat static${s.short ? " short" : ""}`}>
                      {s.name} <b>{fmt(s.ft2)}</b>{s.short ? ` · solo hay ${fmt(s.available)}` : ""}
                    </span>
                  ))}
                </div>
                {blockReason && <div className="lrq-err">{blockReason}</div>}
              </>
            )}
          </div>
          <div className="lrq-bar-actions">
            {selectedEntries.length > 0 ? (
              <button type="button" className="lrq-btn ghost" onClick={() => setSelected({})}>Limpiar</button>
            ) : (
              <button type="button" className="lrq-btn ghost" onClick={selectAllVisible} disabled={visibleTasks.length === 0}>Marcar todo lo visible</button>
            )}
            <button
              type="button"
              className="lrq-btn go"
              disabled={selectedEntries.length === 0 || Boolean(blockReason)}
              onClick={() => setConfirmOpen(true)}
            >
              Entregar e imprimir vale
            </button>
          </div>
        </div>
      )}

      <Modal isOpen={confirmOpen} toggle={() => !saving && setConfirmOpen(false)} size="lg">
        <ModalHeader toggle={() => !saving && setConfirmOpen(false)}>Requisición de cuero</ModalHeader>
        <ModalBody>
          <div className="lrq">
            <label className="lrq-lbl" htmlFor="lrq-receiver">Recibe *</label>
            <input
              id="lrq-receiver"
              autoFocus
              className="lrq-input lrq-full"
              value={receivedBy}
              placeholder="Nombre de quien recibe (troquel / mesa)"
              onChange={(e) => setReceivedBy(e.target.value)}
            />
            <label className="lrq-lbl" htmlFor="lrq-notes">Notas</label>
            <input
              id="lrq-notes"
              className="lrq-input lrq-full"
              value={observations}
              placeholder="Opcional"
              onChange={(e) => setObservations(e.target.value)}
            />
            <div className="lrq-confirm">
              {selectionSummary.length === 0 && <div className="lrq-sub">No sale cuero del kardex (productos sin cuero o ya cubiertos por OP).</div>}
              {selectionSummary.map((s) => (
                <div key={s.materialId} className="lrq-confirm-row">
                  <span>{s.name}</span>
                  <b>{fmt(s.ft2)} ft²</b>
                  <span className="lrq-sub">stock {fmt(s.available)}</span>
                </div>
              ))}
            </div>
            <div className="lrq-sub">
              {selectedEntries.length} producto(s) de {taskCount} tarea(s). Se descuenta del kardex de cuero y los productos quedan listos para troquel.
            </div>
          </div>
        </ModalBody>
        <ModalFooter>
          <button type="button" className="lrq-btn ghost" onClick={() => setConfirmOpen(false)} disabled={saving}>Cancelar</button>
          <button type="button" className="lrq-btn go" onClick={submit} disabled={saving || !receivedBy.trim()}>
            {saving ? <Spinner size="sm" /> : "Entregar e imprimir"}
          </button>
        </ModalFooter>
      </Modal>
    </div>
  );
};

export default LeatherRequisitionTab;
