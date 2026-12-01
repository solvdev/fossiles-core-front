import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert, Badge, Button, Card, CardBody, CardHeader, Col, Input, Modal, ModalBody,
  ModalFooter, ModalHeader, Row, Spinner, Table,
} from "reactstrap";
import {
  createLeatherRequisition,
  getLeatherRequisitionQueue,
  getLeatherRequisitions,
} from "../../services/leatherInventoryService";
import { openLeatherRequisitionPrint } from "../../utils/leatherRequisitionPrint";

/**
 * «Cuero por entregar»: Materiales entrega a producción los pies² exactos que pide cada tarea.
 *
 * Se marcan productos (o tareas completas), arriba se ve cuánto sale de cada cuero contra el stock
 * del kardex, y al confirmar se registra un vale (REQC-…) que se imprime para firmar.
 */

const RECEIVER_KEY = "fossiles.leatherRequisition.receivedBy";

const STATUS_BADGE = {
  PENDIENTE: { color: "warning", label: "Pendiente" },
  ENTREGADO: { color: "success", label: "Entregado" },
  SIN_RECETA: { color: "danger", label: "Sin receta" },
  NO_LLEVA: { color: "secondary", label: "No lleva cuero" },
  CUBIERTO_OP: { color: "info", label: "Cubierto por OP" },
};

const ORDER_TYPE_LABELS = {
  NORMAL: "Kiosko",
  DISTRIBUTION: "Distribución",
  VENTA_EN_LINEA: "Venta en línea",
  CLIENTE_KIOSKO: "Cliente kiosko",
  MARCAS: "Marcas",
  INTERNA: "Interna (OPI)",
};

const SCOPES = [
  { key: "URGENT", label: "Para hoy y atrasadas" },
  { key: "ALL", label: "Todas" },
];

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
  if (!iso) return "—";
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
  if (item.leatherStatus === "PENDIENTE" && typed !== null
      && Math.abs(typed - (Number(item.ft2Total) || 0)) > 0.0005 && !reason) {
    return "Distinto a la receta: escriba el motivo";
  }
  return null;
};

const LeatherRequisitionTab = ({ initialSearch = "" }) => {
  const [queue, setQueue] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [scope, setScope] = useState(initialSearch ? "ALL" : "URGENT");
  const [search, setSearch] = useState(initialSearch);
  const [onlyStock, setOnlyStock] = useState("");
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

  const visibleTasks = useMemo(() => {
    const today = todayIso();
    const q = search.trim().toLowerCase();
    const materialFilter = num(onlyStock);
    return (queue?.tasks || []).filter((t) => {
      if (scope === "URGENT") {
        const when = [t.dieCutPlannedDate, t.scheduledDate].filter(Boolean).sort()[0];
        if (when && when > today) return false;
      }
      if (materialFilter && !(t.items || []).some((i) => i.materialId === materialFilter && selectable(i))) {
        return false;
      }
      if (!q) return true;
      const hay = [t.taskCode, t.productionOrderCode, t.customerName,
        ...(t.items || []).flatMap((i) => [i.productCode, i.productName, i.colorName, i.materialName])]
        .filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [queue, scope, search, onlyStock]);

  const itemIndex = useMemo(() => {
    const map = {};
    (queue?.tasks || []).forEach((t) => (t.items || []).forEach((i) => {
      map[i.taskItemId] = { task: t, item: i };
    }));
    return map;
  }, [queue]);

  const selectedEntries = useMemo(
    () => Object.entries(selected)
      .map(([id, draft]) => ({ ...itemIndex[id], draft }))
      .filter((e) => e.item),
    [selected, itemIndex]
  );

  /** Total por cuero de lo marcado, contra el stock del kardex. */
  const summary = useMemo(() => {
    const byMaterial = {};
    selectedEntries.forEach(({ item, draft }) => {
      const materialId = lineMaterial(item, draft);
      const ft2 = lineFt2(item, draft);
      if (!materialId || ft2 <= 0 || item.leatherStatus === "CUBIERTO_OP" || item.leatherStatus === "NO_LLEVA") return;
      byMaterial[materialId] = (byMaterial[materialId] || 0) + ft2;
    });
    return Object.entries(byMaterial)
      .map(([materialId, ft2]) => {
        const stock = stockById[materialId];
        const available = Number(stock?.availableFt2) || 0;
        return {
          materialId: Number(materialId),
          name: stock?.materialName || `Material ${materialId}`,
          ft2,
          available,
          short: ft2 > available + 0.0005,
        };
      })
      .sort((a, b) => b.ft2 - a.ft2);
  }, [selectedEntries, stockById]);

  const problems = selectedEntries
    .map((e) => ({ ...e, problem: lineProblem(e.item, e.draft) }))
    .filter((e) => e.problem);
  const anyShort = summary.some((s) => s.short);
  const taskCount = new Set(selectedEntries.map((e) => e.task?.taskId)).size;

  const toggleItem = (task, item) => {
    if (!canDeliver || !selectable(item)) return;
    setSelected((prev) => {
      const next = { ...prev };
      if (next[item.taskItemId]) delete next[item.taskItemId];
      else next[item.taskItemId] = { taskId: task.taskId, actualFt2: "", reason: "", manualMaterialId: "" };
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
        else if (!next[i.taskItemId]) {
          next[i.taskItemId] = { taskId: task.taskId, actualFt2: "", reason: "", manualMaterialId: "" };
        }
      });
      return next;
    });
  };

  const selectAllVisible = () => {
    if (!canDeliver) return;
    setSelected((prev) => {
      const next = { ...prev };
      visibleTasks.forEach((t) => (t.items || []).filter(selectable).forEach((i) => {
        if (!next[i.taskItemId]) {
          next[i.taskItemId] = { taskId: t.taskId, actualFt2: "", reason: "", manualMaterialId: "" };
        }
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

  const renderItemRow = (task, item) => {
    const draft = selected[item.taskItemId];
    const badge = STATUS_BADGE[item.leatherStatus] || { color: "light", label: item.leatherStatus };
    const problem = draft ? lineProblem(item, draft) : null;
    const typed = num(draft?.actualFt2);
    const differs = item.leatherStatus === "PENDIENTE" && typed !== null
      && Math.abs(typed - (Number(item.ft2Total) || 0)) > 0.0005;
    const needsReason = item.leatherStatus === "SIN_RECETA" || differs;
    const stock = item.materialId ? stockById[item.materialId] : null;
    return (
      <tr key={item.taskItemId} className={draft ? "table-active" : ""}>
        <td style={{ width: 32 }}>
          {selectable(item) && canDeliver && (
            <Input
              type="checkbox"
              className="position-static m-0"
              checked={Boolean(draft)}
              onChange={() => toggleItem(task, item)}
            />
          )}
        </td>
        <td>
          <strong>{item.productCode}</strong> {item.colorName}
          <div className="text-muted small">{item.productName}</div>
        </td>
        <td className="text-right">{item.quantity}</td>
        <td>
          {item.leatherStatus === "SIN_RECETA" && draft ? (
            <Input
              type="select"
              bsSize="sm"
              value={draft.manualMaterialId}
              onChange={(e) => updateDraft(item.taskItemId, "manualMaterialId", e.target.value)}
            >
              <option value="">Elija el cuero…</option>
              {(queue?.stock || []).map((s) => (
                <option key={s.materialId} value={s.materialId}>
                  {s.materialName} ({fmt(s.availableFt2)} ft²)
                </option>
              ))}
            </Input>
          ) : (
            <>
              {item.materialName || "—"}
              {stock && item.leatherStatus === "PENDIENTE" && (
                <div className="small text-muted">Stock {fmt(stock.availableFt2)} ft²</div>
              )}
            </>
          )}
        </td>
        <td className="text-right">{item.ft2PerUnit != null ? fmt(item.ft2PerUnit) : "—"}</td>
        <td className="text-right font-weight-bold">{item.ft2Total != null ? fmt(item.ft2Total) : "—"}</td>
        <td style={{ minWidth: 190 }}>
          {item.leatherStatus === "ENTREGADO" ? (
            <span>
              {item.deliveredFt2 != null ? `${fmt(item.deliveredFt2)} ft²` : "Entregado"}
              {item.requisitionCode && <div className="small text-muted">{item.requisitionCode}</div>}
            </span>
          ) : draft && (item.leatherStatus === "PENDIENTE" || item.leatherStatus === "SIN_RECETA") ? (
            <>
              <Input
                bsSize="sm"
                inputMode="decimal"
                placeholder={item.ft2Total != null ? `${fmt(item.ft2Total)} (exacto)` : "ft² entregados"}
                value={draft.actualFt2}
                onChange={(e) => updateDraft(item.taskItemId, "actualFt2", e.target.value)}
              />
              {needsReason && (
                <Input
                  bsSize="sm"
                  className="mt-1"
                  placeholder="Motivo (merma, pieza mala…)"
                  value={draft.reason}
                  onChange={(e) => updateDraft(item.taskItemId, "reason", e.target.value)}
                />
              )}
              {problem && <div className="small text-danger mt-1">{problem}</div>}
            </>
          ) : (
            <span className="text-muted small">{item.note || ""}</span>
          )}
        </td>
        <td>
          <Badge color={badge.color}>{badge.label}</Badge>
          {item.dieCutReady && <div className="small text-muted">Ya troquelado</div>}
        </td>
      </tr>
    );
  };

  const renderTask = (task) => {
    const pending = (task.items || []).filter(selectable);
    const allOn = pending.length > 0 && pending.every((i) => selected[i.taskItemId]);
    const ft2 = pending.reduce((sum, i) => sum + (i.leatherStatus === "PENDIENTE" ? Number(i.ft2Total) || 0 : 0), 0);
    const blocked = pending.filter((i) => i.leatherStatus === "SIN_RECETA").length;
    const isCollapsed = collapsed[task.taskId];
    const when = task.dieCutPlannedDate || task.scheduledDate;
    const late = when && when < todayIso();
    return (
      <Card key={task.taskId} className="mb-2" style={{ borderLeft: `4px solid ${allOn ? "#28a745" : late ? "#dc3545" : "#8d6e63"}` }}>
        <CardHeader className="py-2" style={{ cursor: "pointer" }}
          onClick={() => setCollapsed((p) => ({ ...p, [task.taskId]: !p[task.taskId] }))}>
          <Row className="align-items-center">
            <Col md="7">
              {canDeliver && pending.length > 0 && (
                <Input
                  type="checkbox"
                  className="position-static mr-2"
                  checked={allOn}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => toggleTask(task)}
                  title="Marcar toda la tarea"
                />
              )}
              <strong>{task.taskCode}</strong>
              <span className="text-muted"> · {task.productionOrderCode}</span>
              {task.orderType && (
                <Badge color="light" className="ml-2">{ORDER_TYPE_LABELS[task.orderType] || task.orderType}</Badge>
              )}
              {task.customerName && <span className="text-muted small ml-2">{task.customerName}</span>}
            </Col>
            <Col md="5" className="text-md-right small">
              {task.desk ? <Badge color="dark" className="mr-2">Mesa {task.desk}</Badge> : null}
              <span className={late ? "text-danger font-weight-bold mr-2" : "mr-2"}>
                Troquel: {fmtDate(when)}
              </span>
              <strong>{fmt(ft2)} ft²</strong>
              {blocked > 0 && <Badge color="danger" className="ml-2">{blocked} sin receta</Badge>}
              <i className={`nc-icon ${isCollapsed ? "nc-minimal-down" : "nc-minimal-up"} ml-2`} />
            </Col>
          </Row>
        </CardHeader>
        {!isCollapsed && (
          <CardBody className="p-0">
            <Table size="sm" responsive className="mb-0">
              <thead>
                <tr>
                  <th />
                  <th>Producto</th>
                  <th className="text-right">Cant.</th>
                  <th>Cuero</th>
                  <th className="text-right">ft²/u</th>
                  <th className="text-right">Receta ft²</th>
                  <th>Entregar</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>{(task.items || []).map((i) => renderItemRow(task, i))}</tbody>
            </Table>
          </CardBody>
        )}
      </Card>
    );
  };

  const materialsInQueue = useMemo(() => {
    const ids = new Set();
    (queue?.tasks || []).forEach((t) => (t.items || []).forEach((i) => {
      if (i.materialId && selectable(i)) ids.add(i.materialId);
    }));
    return (queue?.stock || []).filter((s) => ids.has(s.materialId));
  }, [queue]);

  return (
    <div>
      {error && <Alert color="danger" toggle={() => setError(null)}>{error}</Alert>}
      {notice && <Alert color="success" toggle={() => setNotice(null)}>{notice}</Alert>}
      {queue && !queue.materialsOwnsLeather && (
        <Alert color="info" className="py-2">
          La entrega por requisición todavía no es la única vía: producción aún puede marcar cuero desde Armar el día.
        </Alert>
      )}
      {queue && !canDeliver && (
        <Alert color="warning" className="py-2">
          Solo consulta: su usuario no tiene el permiso para entregar cuero.
        </Alert>
      )}

      <Row className="mb-2 align-items-center">
        <Col md="3" className="mb-1">
          <Input type="select" bsSize="sm" value={scope} onChange={(e) => setScope(e.target.value)}>
            {SCOPES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </Input>
        </Col>
        <Col md="3" className="mb-1">
          <Input type="select" bsSize="sm" value={onlyStock} onChange={(e) => setOnlyStock(e.target.value)}>
            <option value="">Todos los cueros</option>
            {materialsInQueue.map((s) => <option key={s.materialId} value={s.materialId}>{s.materialName}</option>)}
          </Input>
        </Col>
        <Col md="3" className="mb-1">
          <Input bsSize="sm" placeholder="Buscar tarea, OP, producto…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </Col>
        <Col md="3" className="text-right mb-1">
          <Button size="sm" color="primary" onClick={load} disabled={loading}>
            {loading ? <Spinner size="sm" /> : "Actualizar"}
          </Button>
          <Button size="sm" color="secondary" outline onClick={() => setShowHistory((v) => !v)}>
            {showHistory ? "Ocultar vales" : "Vales entregados"}
          </Button>
        </Col>
      </Row>

      {showHistory && (
        <Card className="mb-3">
          <CardHeader className="py-2">
            <Row className="align-items-center">
              <Col md="4"><strong>Vales de cuero entregados</strong></Col>
              <Col md="3"><Input type="date" bsSize="sm" value={historyFrom} onChange={(e) => setHistoryFrom(e.target.value)} /></Col>
              <Col md="3"><Input type="date" bsSize="sm" value={historyTo} onChange={(e) => setHistoryTo(e.target.value)} /></Col>
              <Col md="2" className="text-right">
                {loadingHistory && <Spinner size="sm" />}
              </Col>
            </Row>
          </CardHeader>
          <CardBody className="p-0">
            <Table size="sm" responsive className="mb-0">
              <thead>
                <tr><th>Vale</th><th>Fecha</th><th>Recibe</th><th>Entrega</th><th>Productos</th><th className="text-right">ft²</th><th /></tr>
              </thead>
              <tbody>
                {history.length === 0 && (
                  <tr><td colSpan={7} className="text-muted text-center">Sin vales en esas fechas.</td></tr>
                )}
                {history.map((v) => {
                  const total = (v.totals || []).reduce((s, t) => s + (Number(t.ft2) || 0), 0);
                  const voided = (v.lines || []).filter((l) => l.status === "ANULADA").length;
                  return (
                    <tr key={v.id}>
                      <td><strong>{v.code}</strong></td>
                      <td>{v.createdAt ? new Date(v.createdAt).toLocaleString("es-GT", { dateStyle: "short", timeStyle: "short" }) : ""}</td>
                      <td>{v.receivedBy}</td>
                      <td>{v.deliveredBy}</td>
                      <td>
                        {(v.lines || []).length}
                        {voided > 0 && <Badge color="secondary" className="ml-1">{voided} anulada(s)</Badge>}
                      </td>
                      <td className="text-right">{fmt(total)}</td>
                      <td className="text-right">
                        <Button size="sm" color="link" className="p-0" onClick={() => openLeatherRequisitionPrint(v)}>Reimprimir</Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </CardBody>
        </Card>
      )}

      {canDeliver && (
        <Card className="mb-3" style={{ position: "sticky", top: 70, zIndex: 5 }}>
          <CardBody className="py-2">
            <Row className="align-items-center">
              <Col md="8">
                {selectedEntries.length === 0 ? (
                  <span className="text-muted">
                    Marque productos o tareas completas. Se entrega lo exacto de la receta; si entrega otra cantidad, escríbala con su motivo.
                  </span>
                ) : (
                  <>
                    <strong>{selectedEntries.length} producto(s) de {taskCount} tarea(s)</strong>
                    <div className="d-flex flex-wrap mt-1">
                      {summary.map((s) => (
                        <Badge key={s.materialId} color={s.short ? "danger" : "light"} className="mr-1 mb-1 p-2" style={{ fontSize: "0.8em" }}>
                          {s.name}: {fmt(s.ft2)} ft² {s.short ? `· solo hay ${fmt(s.available)}` : `· stock ${fmt(s.available)}`}
                        </Badge>
                      ))}
                    </div>
                  </>
                )}
              </Col>
              <Col md="4" className="text-right">
                <Button size="sm" color="light" onClick={selectAllVisible} disabled={visibleTasks.length === 0}>
                  Marcar lo visible
                </Button>
                {selectedEntries.length > 0 && (
                  <Button size="sm" color="secondary" outline onClick={() => setSelected({})}>Limpiar</Button>
                )}
                <Button
                  size="sm"
                  color="success"
                  disabled={selectedEntries.length === 0 || problems.length > 0 || anyShort}
                  onClick={() => setConfirmOpen(true)}
                  title={problems.length > 0 ? problems[0].problem : anyShort ? "Hay cuero sin stock suficiente" : ""}
                >
                  Entregar e imprimir vale
                </Button>
              </Col>
            </Row>
          </CardBody>
        </Card>
      )}

      {loading && !queue ? (
        <div className="text-center py-4"><Spinner /></div>
      ) : visibleTasks.length === 0 ? (
        <Alert color="light" className="text-center">
          {scope === "URGENT" ? "No hay cuero pendiente para hoy. Cambie a «Todas» para ver lo que viene." : "No hay cuero pendiente de entregar."}
        </Alert>
      ) : (
        <>
          <div className="text-muted small mb-2">{visibleTasks.length} tarea(s) con cuero pendiente</div>
          {visibleTasks.map(renderTask)}
        </>
      )}

      <Modal isOpen={confirmOpen} toggle={() => !saving && setConfirmOpen(false)} size="lg">
        <ModalHeader toggle={() => !saving && setConfirmOpen(false)}>Requisición de cuero</ModalHeader>
        <ModalBody>
          <Row>
            <Col md="6">
              <label className="small font-weight-bold">Recibe *</label>
              <Input
                autoFocus
                value={receivedBy}
                placeholder="Nombre de quien recibe (troquel / mesa)"
                onChange={(e) => setReceivedBy(e.target.value)}
              />
            </Col>
            <Col md="6">
              <label className="small font-weight-bold">Notas</label>
              <Input value={observations} onChange={(e) => setObservations(e.target.value)} placeholder="Opcional" />
            </Col>
          </Row>
          <Table size="sm" className="mt-3">
            <thead><tr><th>Cuero</th><th className="text-right">ft² a entregar</th><th className="text-right">Stock</th></tr></thead>
            <tbody>
              {summary.length === 0 && (
                <tr><td colSpan={3} className="text-muted">No sale cuero del kardex (productos sin cuero o ya cubiertos por OP).</td></tr>
              )}
              {summary.map((s) => (
                <tr key={s.materialId}>
                  <td>{s.name}</td>
                  <td className="text-right font-weight-bold">{fmt(s.ft2)}</td>
                  <td className="text-right">{fmt(s.available)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="small text-muted">
            {selectedEntries.length} producto(s) de {taskCount} tarea(s). Se descuenta del kardex de cuero y los productos quedan listos para troquel.
          </div>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" onClick={() => setConfirmOpen(false)} disabled={saving}>Cancelar</Button>
          <Button color="success" onClick={submit} disabled={saving || !receivedBy.trim()}>
            {saving ? <Spinner size="sm" /> : "Entregar e imprimir"}
          </Button>
        </ModalFooter>
      </Modal>
    </div>
  );
};

export default LeatherRequisitionTab;
