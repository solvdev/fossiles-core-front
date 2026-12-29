import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, CardBody, CardHeader, Col, Input, Row, Spinner, Table } from "reactstrap";
import { getOrderProgress } from "services/productionProgressService";
import OrderHistoryModal from "components/orderHistory/OrderHistoryModal";
import {
  LINE_STAGE_FILTERS,
  LOCATIONS,
  ORDER_STATUS_LABELS,
  ORDER_TYPE_LABELS,
  STAGES,
  TASK_STATUS,
  WORKFLOW_LABELS,
  buildProgressView,
  deliveryLabel,
  elapsedLabel,
  exportOrderProgressExcel,
  fmtDate,
  filterOrderLines,
  fmtHours,
  fmtInt,
  flowSteps,
  groupLinesByCode,
  hasRepeatedCodes,
  lineColorsIn,
  lineMissingHours,
  linesByProduct,
  locationUnits,
  locationsText,
  mainLocation,
  missingUnits,
  orderMissingHours,
  orderTypesIn,
  pctOf,
  sumMissingHours,
  taskProductsText,
  timeLabel,
  usesDefaultHours,
} from "utils/orderProgressReport";
import { formatDateTimeGt } from "utils/dateTimeHelper";

const CARD = { borderRadius: 12, marginBottom: 18 };
const MUTED = "#6b7280";
const HEAD_ROW = { fontSize: 11, textTransform: "uppercase", color: MUTED };

function Kpi({ label, value, unit, hint, tone = "#111827", bg = "#fff", swatch }) {
  return (
    <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: "12px 14px", background: bg, height: "100%" }}>
      <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", color: MUTED }}>
        {swatch && <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: swatch, marginRight: 5 }} />}
        {label}
      </div>
      <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.15, color: tone }}>
        {value}{unit && <span style={{ fontSize: 13, fontWeight: 600, marginLeft: 4 }}>{unit}</span>}
      </div>
      {hint && <div style={{ fontSize: 12, color: MUTED }}>{hint}</div>}
    </div>
  );
}

function Chip({ children, color = "#374151", bg = "#fff", border = "#e5e7eb", title, strong }) {
  return (
    <span
      title={title}
      style={{
        display: "inline-flex", alignItems: "center", border: `1px solid ${border}`, borderRadius: 999,
        padding: "1px 8px", fontSize: 12, background: bg, color, whiteSpace: "nowrap", fontWeight: strong ? 700 : 500,
      }}
    >
      {children}
    </span>
  );
}

/** Barra apilada por etapa con el número de piezas dentro de cada tramo. */
function StageBar({ stages, height = 18, showNumbers = true }) {
  const total = Number(stages?.units || 0);
  if (total <= 0) return <div style={{ height, borderRadius: 6, background: "#f3f4f6" }} />;
  return (
    <div style={{ display: "flex", height, borderRadius: 6, overflow: "hidden", background: "#f3f4f6" }}>
      {STAGES.map((st) => {
        const n = Number(stages[st.key] || 0);
        if (n <= 0) return null;
        const pct = (n * 100) / total;
        return (
          <div
            key={st.key}
            title={`${st.label}: ${fmtInt(n)} pzas (${pct.toFixed(0)}%)`}
            style={{
              width: `${pct}%`, background: st.color, color: st.key === "noTask" || st.key === "pending" ? "#111827" : "#fff",
              fontSize: 11, fontWeight: 700, lineHeight: `${height}px`, textAlign: "center", overflow: "hidden", whiteSpace: "nowrap",
            }}
          >
            {showNumbers && pct >= 7 ? fmtInt(n) : ""}
          </div>
        );
      })}
    </div>
  );
}

/** «20 terminadas · 10 en bodega/QA · …» como chips de color, sin las etapas en cero. */
function StageChips({ stages }) {
  return (
    <div className="d-flex flex-wrap" style={{ gap: 4 }}>
      {STAGES.filter((st) => Number(stages?.[st.key] || 0) > 0).map((st) => (
        <span key={st.key} style={{ fontSize: 12, color: st.text, whiteSpace: "nowrap" }}>
          <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: st.color, marginRight: 4 }} />
          <strong>{fmtInt(stages[st.key])}</strong> {st.short}
        </span>
      ))}
    </div>
  );
}

/** Dónde está la orden: mayor parte de lo que falta. */
function WhereChip({ stages }) {
  const loc = mainLocation(stages);
  if (!Number(stages?.units)) return null;
  const text = loc.key === "done" ? "Terminado"
    : loc.all ? loc.label
      : `Mayor parte: ${loc.label.toLowerCase()} (${fmtInt(loc.units)})`;
  return <Chip color={loc.text} bg={loc.bg} border={loc.bg} strong title={locationsText(stages)}>{text}</Chip>;
}

/** Pasos del flujo de la orden, con cuántas piezas ya pasaron por cada uno. */
function OrderFlow({ stages }) {
  const steps = flowSteps(stages);
  if (!Number(stages?.units)) return null;
  return (
    <div className="d-flex flex-wrap" style={{ gap: 4, marginTop: 8 }}>
      {steps.map((st, i) => {
        const tone = st.complete ? "#047857" : st.units > 0 ? "#1d4ed8" : "#9ca3af";
        const fill = st.complete ? "#10b981" : "#3b82f6";
        return (
          <div
            key={st.key}
            title={`${st.label}: ${fmtInt(st.units)} de ${fmtInt(st.total)} pzas (${st.pct}%)`}
            style={{
              flex: "1 1 120px", minWidth: 110, border: `1px solid ${st.complete ? "#a7f3d0" : "#e5e7eb"}`,
              background: st.complete ? "#ecfdf5" : "#fff", borderRadius: 8, padding: "5px 8px",
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: tone, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              <span style={{
                display: "inline-block", width: 16, height: 16, lineHeight: "16px", textAlign: "center", borderRadius: 999,
                background: st.complete ? "#10b981" : st.units > 0 ? "#dbeafe" : "#f3f4f6",
                color: st.complete ? "#fff" : tone, fontSize: 10, marginRight: 5,
              }}>
                {st.complete ? "✓" : i + 1}
              </span>
              {st.label}
            </div>
            <div style={{ fontSize: 12, color: "#374151", margin: "2px 0 3px" }}>
              <strong style={{ fontSize: 14, color: tone }}>{fmtInt(st.units)}</strong>
              <span style={{ color: MUTED }}> / {fmtInt(st.total)} · {st.pct}%</span>
            </div>
            <div style={{ height: 4, borderRadius: 2, background: "#f3f4f6", overflow: "hidden" }}>
              <div style={{ width: `${Math.min(100, st.pct)}%`, height: "100%", background: fill }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Estatus por producto y color: cada color es un chip pintado según dónde está. */
function StatusBoard({ lines }) {
  const groups = useMemo(() => linesByProduct(lines), [lines]);
  if (!groups.length) return null;
  return (
    <div style={{ border: "1px solid #e5e7eb", borderRadius: 8, background: "#fff", maxHeight: 360, overflow: "auto" }}>
      {groups.map((g, gi) => (
        <div key={g.key} className="d-flex flex-wrap align-items-start" style={{ gap: "4px 10px", padding: "6px 10px", borderTop: gi ? "1px solid #f3f4f6" : "none" }}>
          <div style={{ flex: "0 0 230px", minWidth: 180, fontSize: 13 }}>
            <strong>{g.productCode || "—"}</strong> <span style={{ color: "#4b5563" }}>{g.productName}</span>
            <div style={{ fontSize: 11, color: MUTED }}>
              {g.brandName ? `Marca: ${g.brandName} · ` : ""}{fmtInt(g.stages.units)} pzas · {fmtInt(g.colors.length)} {g.colors.length === 1 ? "color" : "colores"}
            </div>
          </div>
          <div className="d-flex flex-wrap" style={{ gap: 4, flex: "1 1 300px" }}>
            {g.colors.map((l) => {
              const loc = mainLocation(l.stages);
              const u = locationUnits(l.stages);
              const mixed = !loc.all && loc.key !== "done";
              return (
                <span
                  key={l.itemId}
                  title={`${l.colorName || "Sin color"}: ${locationsText(l.stages) || "sin piezas"}`}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, borderRadius: 8, padding: "2px 8px",
                    background: loc.bg, color: loc.text, border: `1px solid ${loc.color}`, whiteSpace: "nowrap",
                  }}
                >
                  <strong>{l.colorName || "Sin color"}</strong>
                  <span>{fmtInt(l.stages?.units)}</span>
                  <span style={{ fontWeight: 700 }}>· {loc.label}{mixed ? ` (${fmtInt(loc.units)})` : ""}</span>
                  {mixed && u.done > 0 && <span style={{ color: "#047857" }}>· {fmtInt(u.done)} ✓</span>}
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function StatusPill({ status }) {
  const s = TASK_STATUS[status] || { label: status, color: "#374151", bg: "#f3f4f6" };
  return <Chip color={s.color} bg={s.bg} border={s.bg} strong>{s.label}</Chip>;
}

const Check = ({ ok, na }) =>
  na ? <span style={{ color: "#9ca3af" }} title="No lleva">—</span>
    : ok ? <span style={{ color: "#047857", fontWeight: 700 }} title="Sí">✓</span>
      : <span style={{ color: "#b91c1c", fontWeight: 700 }} title="No">✗</span>;

/** Tarea en mesa ahora, en una sola línea: mesa, tarea, productos, desde cuándo. */
function WorkingNow({ task, todayYmd, now }) {
  return (
    <div
      style={{
        display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 12,
        border: "1px solid #bfdbfe", background: task.paused ? "#f9fafb" : "#eff6ff", borderRadius: 8, padding: "4px 8px",
      }}
    >
      <strong style={{ color: "#1d4ed8" }}>{task.desk != null ? `Mesa ${task.desk}` : "Sin mesa"}</strong>
      <span>{task.code}</span>
      <span style={{ color: "#374151" }}>{taskProductsText(task)}</span>
      {task.baseOrderCode && <Chip color="#6d28d9" bg="#f5f3ff" border="#ddd6fe">Extra en {task.baseOrderCode}</Chip>}
      {task.startedAt && (
        <span style={{ color: MUTED }}>
          desde {timeLabel(task.startedAt, todayYmd)}{!task.paused && ` (${elapsedLabel(task.startedAt, now)})`}
        </span>
      )}
      {task.paused && <Chip color="#92400e" bg="#fef3c7" border="#fde68a" strong>Pausada {timeLabel(task.pausedAt, todayYmd)}</Chip>}
      {task.delayed && <Chip color="#b91c1c" bg="#fee2e2" border="#fecaca" strong>Atrasada</Chip>}
    </div>
  );
}

const STICKY_TH = { position: "sticky", top: 0, zIndex: 1, background: "#fff", boxShadow: "inset 0 -1px 0 #e5e7eb" };

const STICKY_TF = { position: "sticky", bottom: 0, zIndex: 1, background: "#f3f4f6", boxShadow: "inset 0 1px 0 #d1d5db" };

/** Productos de una OP. `totals` agrega al pie una fila con la suma de todo lo que se ve. */
function LinesTable({ lines, scroll = false, totals = null, totalLabel = "Total" }) {
  const totalLines = lines;
  const th = scroll ? STICKY_TH : undefined;
  const tf = { ...(scroll ? STICKY_TF : { background: "#f3f4f6" }), fontWeight: 700, borderTop: "2px solid #d1d5db" };
  const missingCell = (stages, bold) => {
    const n = missingUnits(stages);
    return (
      <td className="text-right" style={{ color: n > 0 ? "#b91c1c" : "#047857", fontWeight: bold ? 800 : 700 }}>
        {fmtInt(n)}
      </td>
    );
  };
  const hoursCell = (line, bold) => (
    <td className="text-right" style={{ color: "#92400e", fontWeight: bold ? 800 : 700, whiteSpace: "nowrap" }}
      title={line.prdTimeDefault ? "El producto no tiene tiempo de producción cargado: se usó el valor por defecto" : undefined}>
      {fmtHours(lineMissingHours(line))}{line.prdTimeDefault && missingUnits(line.stages) > 0 ? "*" : ""}
    </td>
  );
  const table = (
    <Table responsive={!scroll} size="sm" className="mb-0" style={{ background: "#fff" }}>
      <thead>
        <tr style={HEAD_ROW}>
          <th style={th}>Producto</th><th style={th}>Color</th>
          <th className="text-right" style={th}>Pedidas</th>
          {STAGES.map((st) => <th key={st.key} className="text-right" style={{ ...th, color: st.text }}>{st.label}</th>)}
          <th className="text-right" style={{ ...th, color: "#b91c1c" }} title="Pedidas − terminadas">Faltan</th>
          <th className="text-right" style={{ ...th, color: "#92400e" }} title="Piezas que faltan × horas de producción de cada producto">Horas que faltan</th>
          <th style={{ ...th, minWidth: 110 }}>Avance</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => (
          <tr key={l.itemId}>
            <td>
              <strong>{l.productCode || "—"}</strong> <span style={{ color: "#4b5563" }}>{l.productName}</span>
              {l.brandName && <div style={{ fontSize: 11, color: MUTED }}>Marca: {l.brandName}</div>}
              {l.extraUnits > 0 && <div style={{ fontSize: 11, color: "#6d28d9" }}>{fmtInt(l.extraUnits)} como extra OPL</div>}
              {l.overAssignedUnits > 0 && (
                <div style={{ fontSize: 11, color: "#b45309" }}>{fmtInt(l.overAssignedUnits)} pzas de más en tareas</div>
              )}
            </td>
            <td style={l.colors ? { fontSize: 12 } : { whiteSpace: "nowrap" }}>
              {l.colors
                ? (
                  <>
                    <strong>{l.colors.length > 1 ? `${l.colors.length} colores` : l.colors[0] || "—"}</strong>
                    {l.colors.length > 1 && <div style={{ fontSize: 11, color: MUTED }}>{l.colors.join(", ")}</div>}
                  </>
                )
                : (l.colorName || "—")}
            </td>
            <td className="text-right"><strong>{fmtInt(l.stages?.units)}</strong></td>
            {STAGES.map((st) => (
              <td key={st.key} className="text-right" style={{ color: l.stages?.[st.key] ? st.text : "#d1d5db" }}>
                {fmtInt(l.stages?.[st.key])}
              </td>
            ))}
            {missingCell(l.stages)}
            {hoursCell(l)}
            <td style={{ verticalAlign: "middle" }}>
              <StageBar stages={l.stages} height={10} showNumbers={false} />
              {l.receivedUnits > 0 && <div style={{ fontSize: 11, color: MUTED }}>{fmtInt(l.receivedUnits)} recibidas en bodega</div>}
            </td>
          </tr>
        ))}
      </tbody>
      {totals && (
        <tfoot>
          <tr>
            <td colSpan={2} style={tf}>{totalLabel}</td>
            <td className="text-right" style={tf}>{fmtInt(totals.units)}</td>
            {STAGES.map((st) => (
              <td key={st.key} className="text-right" style={{ ...tf, color: totals[st.key] ? st.text : "#9ca3af" }}>{fmtInt(totals[st.key])}</td>
            ))}
            <td className="text-right" style={{ ...tf, color: missingUnits(totals) > 0 ? "#b91c1c" : "#047857", fontSize: 14 }}>
              {fmtInt(missingUnits(totals))}
            </td>
            <td className="text-right" style={{ ...tf, color: "#92400e", fontSize: 14, whiteSpace: "nowrap" }}>
              {fmtHours(sumMissingHours(totalLines))}{usesDefaultHours(totalLines) ? "*" : ""}
            </td>
            <td style={tf}>
              <StageBar stages={totals} height={10} showNumbers={false} />
              <div style={{ fontSize: 11, color: MUTED, fontWeight: 500 }}>{pctOf(totals.done, totals.units)}% terminado</div>
            </td>
          </tr>
        </tfoot>
      )}
    </Table>
  );
  if (!scroll) return table;
  return (
    <div style={{ maxHeight: 440, overflow: "auto", border: "1px solid #e5e7eb", borderRadius: 8 }}>
      {table}
    </div>
  );
}

function TasksTable({ tasks, todayYmd }) {
  if (!tasks.length) {
    return <div style={{ fontSize: 13, color: MUTED, padding: "6px 0" }}>Esta orden todavía no tiene tareas.</div>;
  }
  return (
    <Table responsive size="sm" className="mb-0" style={{ background: "#fff" }}>
      <thead>
        <tr style={HEAD_ROW}>
          <th>Tarea</th><th>Estado</th><th>Flujo</th><th className="text-center">Mesa</th>
          <th className="text-right">Pzas</th><th>Productos</th><th>Programada</th><th>Inicio / fin</th>
          <th className="text-center">Cuero</th><th className="text-center">Materiales</th><th className="text-center">Troquel</th>
        </tr>
      </thead>
      <tbody>
        {tasks.map((t) => (
          <tr key={t.taskId} style={t.status === "IN_PROGRESS" ? { background: "#f8fbff" } : undefined}>
            <td style={{ whiteSpace: "nowrap" }}>
              <strong>{t.code}</strong>
              {t.baseOrderCode && <div style={{ fontSize: 11, color: "#6d28d9" }}>{t.extra ? "Extra en" : "Junto con"} {t.baseOrderCode}</div>}
              {t.materialsTask && <div style={{ fontSize: 11, color: MUTED }}>Materiales cincho</div>}
            </td>
            <td style={{ whiteSpace: "nowrap" }}>
              <StatusPill status={t.status} />
              {t.paused && <div style={{ fontSize: 11, color: "#92400e", fontWeight: 700 }}>Pausada</div>}
              {t.delayed && <div style={{ fontSize: 11, color: "#b91c1c", fontWeight: 700 }}>Atrasada</div>}
            </td>
            <td style={{ fontSize: 12 }}>{WORKFLOW_LABELS[t.workflowStatus] || t.workflowStatus || "—"}</td>
            <td className="text-center">
              {t.desk != null ? <strong>{t.desk}</strong>
                : t.workedDesk != null ? <span style={{ color: MUTED }} title="Mesa donde se trabajó">({t.workedDesk})</span> : "—"}
            </td>
            <td className="text-right">
              <strong>{fmtInt(t.units)}</strong>
              {t.taskUnits > t.units && <div style={{ fontSize: 11, color: MUTED }} title="Piezas de toda la tarea">de {fmtInt(t.taskUnits)}</div>}
            </td>
            <td style={{ fontSize: 12, minWidth: 160 }}>{taskProductsText(t)}</td>
            <td style={{ whiteSpace: "nowrap" }}>{fmtDate(t.scheduledDate)}</td>
            <td style={{ fontSize: 12, whiteSpace: "nowrap" }}>
              {t.startedAt ? timeLabel(t.startedAt, todayYmd) : "—"}
              {t.completedAt && <div style={{ color: MUTED }}>fin {timeLabel(t.completedAt, todayYmd)}</div>}
            </td>
            <td className="text-center"><Check ok={t.leatherDelivered} /></td>
            <td className="text-center"><Check ok={t.materialsDelivered} na={!t.requiresMaterials} /></td>
            <td className="text-center"><Check ok={t.dieCutReady} /></td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function OrderRow({ order, open, onToggle, onHistory, todayYmd, now }) {
  const s = order.stages || {};
  const due = deliveryLabel(order);
  const working = (order.tasks || []).filter((t) => t.status === "IN_PROGRESS");
  const donePct = pctOf(s.done, s.units);
  const missingH = orderMissingHours(order);
  return (
    <div style={{ borderTop: "1px solid #e5e7eb", background: open ? "#f9fafb" : "#fff" }}>
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } }}
        style={{ padding: "10px 12px", cursor: "pointer" }}
      >
        <div className="d-flex flex-wrap align-items-center" style={{ gap: "4px 10px" }}>
          <span style={{ color: MUTED, width: 12 }}>{open ? "▾" : "▸"}</span>
          <strong style={{ fontSize: 15 }}>{order.code}</strong>
          <span style={{ fontSize: 12, color: MUTED }}>
            {ORDER_TYPE_LABELS[order.orderType] || order.orderType} · {ORDER_STATUS_LABELS[order.status] || order.status}
          </span>
          <span style={{ fontSize: 13, color: "#374151", minWidth: 0, maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {order.customerName || "—"}
          </span>
          <span className="ml-auto d-flex align-items-center" style={{ gap: 6 }}>
            {order.deliveryDate && <span style={{ fontSize: 12, color: MUTED }}>Entrega {fmtDate(order.deliveryDate)}</span>}
            <Chip color={due.tone} bg={due.bg} border={due.bg} strong>{due.text}</Chip>
            <button
              type="button"
              className="btn btn-sm btn-outline-info my-0"
              style={{ padding: "1px 8px", fontSize: 12 }}
              title="Quién hizo qué y qué falta"
              onClick={(e) => { e.stopPropagation(); onHistory(order.orderId); }}
              onKeyDown={(e) => e.stopPropagation()}
            >
              Historial
            </button>
          </span>
        </div>

        <div className="d-flex flex-wrap align-items-center" style={{ gap: 6, marginTop: 6 }}>
          <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: MUTED }}>Dónde está</span>
          <WhereChip stages={s} />
        </div>
        <OrderFlow stages={s} />

        <div className="d-flex flex-wrap align-items-center" style={{ gap: "4px 12px", marginTop: 8 }}>
          <div style={{ flex: "1 1 260px", minWidth: 200 }}>
            <StageBar stages={s} />
          </div>
          <div style={{ whiteSpace: "nowrap", fontSize: 13 }}>
            <strong style={{ fontSize: 16 }}>{fmtInt(s.done)}</strong>
            <span style={{ color: MUTED }}> de {fmtInt(s.units)} pzas terminadas ({donePct}%)</span>
          </div>
          {missingUnits(s) > 0 && (
            <div
              style={{ whiteSpace: "nowrap", fontSize: 13, color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "1px 8px" }}
              title="Piezas que faltan × horas de producción de cada producto"
            >
              faltan <strong>{fmtInt(missingUnits(s))}</strong> pzas · <strong style={{ fontSize: 15 }}>{fmtHours(missingH)}</strong>
              {usesDefaultHours(order.lines) ? "*" : ""}
            </div>
          )}
        </div>
        <div style={{ marginTop: 4 }}>
          <StageChips stages={s} />
        </div>

        {working.length > 0 && (
          <div className="d-flex flex-wrap align-items-center" style={{ gap: 6, marginTop: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "#1d4ed8" }}>En mesa ahora</span>
            {working.slice(0, open ? working.length : 3).map((t) => (
              <WorkingNow key={t.taskId} task={t} todayYmd={todayYmd} now={now} />
            ))}
            {!open && working.length > 3 && <span style={{ fontSize: 12, color: MUTED }}>+{working.length - 3} más</span>}
          </div>
        )}
      </div>

      {open && <OrderDetail order={order} todayYmd={todayYmd} />}
    </div>
  );
}

const SECTION_TITLE = { fontSize: 12, fontWeight: 700, textTransform: "uppercase", color: MUTED };
/** A partir de cuántas líneas la tabla de productos tiene su propio scroll con encabezado fijo. */
const SCROLL_FROM = 12;

/** Productos y tareas de una OP abierta, con filtro por producto, color y etapa. */
function OrderDetail({ order, todayYmd }) {
  const [search, setSearch] = useState("");
  const [color, setColor] = useState("ALL");
  const [stage, setStage] = useState("ALL");
  const colors = useMemo(() => lineColorsIn(order.lines), [order.lines]);
  const f = useMemo(() => filterOrderLines(order, { search, color, stage }), [order, search, color, stage]);
  const [byCode, setByCode] = useState(false);
  const canGroup = useMemo(() => hasRepeatedCodes(order.lines), [order.lines]);
  const grouped = byCode && canGroup;
  const rows = useMemo(() => (grouped ? groupLinesByCode(f.lines) : f.lines), [grouped, f.lines]);
  const showFilters = f.totalLines > 3 || f.totalTasks > 5;
  const clear = () => { setSearch(""); setColor("ALL"); setStage("ALL"); };

  return (
    <div style={{ padding: "0 12px 12px 24px" }}>
      <div className="d-flex flex-wrap align-items-center" style={{ gap: "4px 10px", margin: "4px 0 6px" }}>
        <span style={SECTION_TITLE}>
          Avance por producto · {f.active ? `${fmtInt(f.lines.length)} de ${fmtInt(f.totalLines)}` : fmtInt(f.totalLines)} líneas
          {grouped && ` → ${fmtInt(rows.length)} códigos`}
        </span>
        {order.receivedUnits > 0 && <span style={{ fontSize: 12, color: MUTED }}>{fmtInt(order.receivedUnits)} pzas recibidas en bodega</span>}
        {canGroup && (
          <Button
            size="sm" color={grouped ? "primary" : "secondary"} outline={!grouped} className="my-0 ml-auto"
            onClick={() => setByCode((v) => !v)} title="Suma las líneas del mismo código aunque sean de distinto color"
          >
            {grouped ? "✓ " : ""}Unir colores por código
          </Button>
        )}
      </div>

      {showFilters && (
        <div className="d-flex flex-wrap align-items-center" style={{ gap: 6, marginBottom: 8 }}>
          <Input
            bsSize="sm" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar producto, código, marca o tarea…" style={{ flex: "1 1 220px", maxWidth: 320 }}
          />
          {colors.length > 1 && (
            <Input bsSize="sm" type="select" value={color} onChange={(e) => setColor(e.target.value)} style={{ flex: "0 1 170px" }}>
              <option value="ALL">Todos los colores ({fmtInt(colors.length)})</option>
              {colors.map((c) => <option key={c} value={c}>{c}</option>)}
            </Input>
          )}
          <Input bsSize="sm" type="select" value={stage} onChange={(e) => setStage(e.target.value)} style={{ flex: "0 1 190px" }}>
            {LINE_STAGE_FILTERS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </Input>
          {f.active && (
            <Button size="sm" color="link" className="my-0 px-1" onClick={clear}>Quitar filtro</Button>
          )}
        </div>
      )}

      {f.lines.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div className="d-flex flex-wrap align-items-center" style={{ gap: "2px 10px", marginBottom: 4 }}>
            <span style={SECTION_TITLE}>Estatus por producto y color</span>
            {LOCATIONS.map((loc) => (
              <span key={loc.key} style={{ fontSize: 11, color: loc.text, whiteSpace: "nowrap" }}>
                <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: loc.color, marginRight: 3 }} />
                {loc.label}
              </span>
            ))}
          </div>
          <StatusBoard lines={f.lines} />
        </div>
      )}

      {f.active && f.lines.length > 0 && (
        <div className="d-flex flex-wrap align-items-center" style={{ gap: "4px 12px", marginBottom: 6, fontSize: 12 }}>
          <div style={{ flex: "1 1 200px", minWidth: 160, maxWidth: 360 }}><StageBar stages={f.stages} height={12} showNumbers={false} /></div>
          <span>
            <strong>{fmtInt(f.stages.done)}</strong> de {fmtInt(f.stages.units)} pzas terminadas ({pctOf(f.stages.done, f.stages.units)}%) ·{" "}
            <strong style={{ color: "#b91c1c" }}>faltan {fmtInt(missingUnits(f.stages))}</strong> en lo filtrado
            {" "}(<strong style={{ color: "#92400e" }}>{fmtHours(sumMissingHours(f.lines))}</strong>)
          </span>
        </div>
      )}

      {f.lines.length === 0 ? (
        <div style={{ fontSize: 13, color: MUTED, padding: "6px 0" }}>
          Ningún producto coincide con el filtro.{" "}
          <Button size="sm" color="link" className="my-0 p-0" onClick={clear}>Quitar filtro</Button>
        </div>
      ) : (
        <LinesTable
          lines={rows}
          scroll={rows.length > SCROLL_FROM}
          totals={rows.length > 1 ? f.stages : null}
          totalLabel={f.active ? `Total de lo filtrado (${fmtInt(f.lines.length)} líneas)` : `Total de la orden (${fmtInt(f.lines.length)} líneas)`}
        />
      )}

      {usesDefaultHours(f.lines) && (
        <div style={{ fontSize: 11, color: MUTED, marginTop: 4 }}>
          * Estos productos no tienen tiempo de producción cargado; se calculó con 0,1 h por pieza.
        </div>
      )}

      <div style={{ ...SECTION_TITLE, margin: "12px 0 4px" }}>
        Tareas · {f.tasks.length !== f.totalTasks ? `${fmtInt(f.tasks.length)} de ${fmtInt(f.totalTasks)} (con esos productos)` : fmtInt(order.taskCount)}
      </div>
      <TasksTable tasks={f.tasks} todayYmd={todayYmd} />
    </div>
  );
}

const PAGE = 60;

/** Avance de cada OP activa en piezas por etapa, qué se trabaja ahora y sus tareas. */
export default function OrderProgressPanel() {
  const [historyTarget, setHistoryTarget] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [orderType, setOrderType] = useState("ALL");
  const [search, setSearch] = useState("");
  const [onlyWorking, setOnlyWorking] = useState(false);
  const [onlyLate, setOnlyLate] = useState(false);
  const [openOrders, setOpenOrders] = useState(() => new Set());
  const [limit, setLimit] = useState(PAGE);
  const [now, setNow] = useState(() => new Date());

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await getOrderProgress());
      setNow(new Date());
    } catch (e) {
      setError(e.message || "No se pudo cargar el avance de las órdenes");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setLimit(PAGE); }, [orderType, search, onlyWorking, onlyLate]);

  const view = useMemo(
    () => buildProgressView(data, { orderType, search, onlyWorking, onlyLate }),
    [data, orderType, search, onlyWorking, onlyLate]
  );
  const types = useMemo(() => orderTypesIn(data), [data]);
  const todayYmd = data?.today ? String(data.today).slice(0, 10) : "";

  const filtersLabel = [
    orderType !== "ALL" ? `Tipo: ${ORDER_TYPE_LABELS[orderType] || orderType}` : null,
    search.trim() ? `Búsqueda: "${search.trim()}"` : null,
    onlyWorking ? "Solo con trabajo en mesa" : null,
    onlyLate ? "Solo atrasadas" : null,
  ].filter(Boolean).join(" · ");

  const toggleOrder = (id) => setOpenOrders((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const shown = view.orders.slice(0, limit);
  const allOpen = shown.length > 0 && shown.every((o) => openOrders.has(o.orderId));

  if (loading && !data) {
    return <div className="text-center py-5"><Spinner color="primary" /><div className="mt-2">Calculando avance de las órdenes…</div></div>;
  }
  if (error && !data) {
    return <Alert color="danger">{error} <Button size="sm" color="danger" outline className="ml-2" onClick={load}>Reintentar</Button></Alert>;
  }

  const t = view.totals;
  const st = t.stages;
  const toggleBtn = (active, onClick, label) => (
    <Button size="sm" color={active ? "primary" : "secondary"} outline={!active} onClick={onClick} className="my-0" style={{ flex: "1 1 auto" }}>
      {active ? "✓ " : ""}{label}
    </Button>
  );

  return (
    <div>
      {/* Filtros */}
      <Card style={CARD}>
        <CardBody style={{ paddingBottom: 8 }}>
          <Row className="align-items-end">
            <Col lg="3" md="4" className="mb-2">
              <small className="text-muted d-block mb-1">Tipo de orden</small>
              <Input type="select" value={orderType} onChange={(e) => setOrderType(e.target.value)}>
                <option value="ALL">Todas las órdenes activas</option>
                {types.map((tp) => <option key={tp} value={tp}>{ORDER_TYPE_LABELS[tp] || tp}</option>)}
              </Input>
            </Col>
            <Col lg="3" md="4" className="mb-2">
              <small className="text-muted d-block mb-1">Buscar</small>
              <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="OP, cliente, producto o tarea…" />
            </Col>
            <Col lg="3" md="4" className="mb-2">
              <small className="text-muted d-block mb-1">Mostrar solo</small>
              <div className="d-flex" style={{ gap: 6 }}>
                {toggleBtn(onlyWorking, () => setOnlyWorking((v) => !v), "En mesa ahora")}
                {toggleBtn(onlyLate, () => setOnlyLate((v) => !v), "Atrasadas")}
              </div>
            </Col>
            <Col lg="3" md="12" className="mb-2 text-lg-right">
              <Button color="success" className="mr-2 my-0" onClick={() => exportOrderProgressExcel(view, filtersLabel)} disabled={view.orders.length === 0}>
                <i className="fa fa-file-excel-o mr-1" /> Excel
              </Button>
              <Button color="secondary" outline className="my-0" onClick={load} disabled={loading} title="Volver a calcular">
                {loading ? <Spinner size="sm" /> : <i className="fa fa-refresh" />}
              </Button>
            </Col>
          </Row>
          <div className="d-flex flex-wrap align-items-center" style={{ gap: "2px 12px", fontSize: 12, color: MUTED }}>
            {STAGES.map((s) => (
              <span key={s.key} style={{ whiteSpace: "nowrap" }}>
                <span style={{ display: "inline-block", width: 10, height: 10, background: s.color, borderRadius: 2, marginRight: 4 }} />
                {s.label}
              </span>
            ))}
            {data?.generatedAt && <span>· Calculado {formatDateTimeGt(data.generatedAt)}</span>}
          </div>
          {error && <div style={{ fontSize: 12, color: "#b91c1c", marginTop: 4 }}>{error}</div>}
        </CardBody>
      </Card>

      {/* Totales en piezas */}
      <Row className="mb-2">
        <Col xl lg="3" sm="4" xs="6" className="mb-2">
          <Kpi label="Piezas pedidas" value={fmtInt(st.units)} hint={`${fmtInt(t.orders)} órdenes activas`} />
        </Col>
        <Col xl lg="3" sm="4" xs="6" className="mb-2">
          <Kpi label="Terminadas" swatch={STAGES[0].color} value={fmtInt(st.done)} tone="#047857" hint={`${pctOf(st.done, st.units)}% de lo pedido`} />
        </Col>
        <Col xl lg="3" sm="4" xs="6" className="mb-2">
          <Kpi label="En bodega/QA" swatch={STAGES[1].color} value={fmtInt(st.warehouse)} tone="#6d28d9" hint="terminadas en mesa, por recibir" />
        </Col>
        <Col xl lg="3" sm="4" xs="6" className="mb-2">
          <Kpi
            label="En mesa ahora"
            swatch={STAGES[2].color}
            value={fmtInt(st.inProgress)}
            tone="#1d4ed8"
            bg="#eff6ff"
            hint={`${fmtInt(t.tasksInProgress)} tareas · ${fmtInt(t.ordersWorkingNow)} OP`}
          />
        </Col>
        <Col xl lg="4" sm="4" xs="6" className="mb-2">
          <Kpi label="Por iniciar" swatch={STAGES[3].color} value={fmtInt(st.pending)} tone="#b45309" hint="con tarea, sin empezar" />
        </Col>
        <Col xl lg="4" sm="6" xs="6" className="mb-2">
          <Kpi label="Sin tarea" swatch={STAGES[4].color} value={fmtInt(st.noTask)} tone="#4b5563" hint="falta armar la tarea" />
        </Col>
        <Col xl lg="4" sm="6" xs="12" className="mb-2">
          <Kpi
            label="Horas que faltan"
            value={fmtHours(t.missingHours).replace(" h", "")}
            unit="h"
            tone="#92400e"
            bg="#fffbeb"
            hint={`${fmtInt(missingUnits(st))} pzas sin terminar${t.lateOrders > 0 ? ` · ${fmtHours(t.lateMissingHours)} en OP atrasadas` : ""}${t.defaultHours ? " · *con horas por defecto" : ""}`}
          />
        </Col>
        <Col xl lg="4" sm="6" xs="12" className="mb-2">
          <Kpi
            label="OP atrasadas"
            value={fmtInt(t.lateOrders)}
            tone={t.lateOrders > 0 ? "#b91c1c" : "#047857"}
            bg={t.lateOrders > 0 ? "#fef2f2" : "#fff"}
            hint={t.lateOrders > 0 ? `${fmtInt(t.lateUnits)} pzas sin terminar` : "ninguna vencida"}
          />
        </Col>
      </Row>

      {/* Avance general */}
      {st.units > 0 && (
        <Card style={CARD}>
          <CardBody>
            <div className="d-flex justify-content-between flex-wrap" style={{ gap: 6, marginBottom: 6 }}>
              <strong>Avance total en piezas</strong>
              <span style={{ fontSize: 13, color: MUTED }}>{fmtInt(st.done)} de {fmtInt(st.units)} terminadas ({pctOf(st.done, st.units)}%)</span>
            </div>
            <StageBar stages={st} height={24} />
            <div style={{ marginTop: 6 }}><StageChips stages={st} /></div>
          </CardBody>
        </Card>
      )}

      {/* Por orden */}
      <Card style={CARD}>
        <CardHeader className="d-flex justify-content-between align-items-center flex-wrap" style={{ gap: 8 }}>
          <div>
            <h5 className="mb-0">Avance por orden</h5>
            <small className="text-muted">
              {fmtInt(view.orders.length)} órdenes, de la entrega más próxima a la más lejana. Toca una para ver sus productos y tareas.
            </small>
          </div>
          {shown.length > 0 && (
            <Button size="sm" color="secondary" outline className="my-0"
              onClick={() => setOpenOrders(allOpen ? new Set() : new Set(shown.map((o) => o.orderId)))}>
              {allOpen ? "Cerrar todas" : "Abrir todas"}
            </Button>
          )}
        </CardHeader>
        <CardBody className="p-0">
          {view.orders.length === 0 ? (
            <Alert color="light" className="m-3">No hay órdenes con estos filtros.</Alert>
          ) : (
            <>
              {shown.map((o) => (
                <OrderRow
                  key={o.orderId}
                  order={o}
                  open={openOrders.has(o.orderId)}
                  onToggle={() => toggleOrder(o.orderId)}
                  onHistory={(orderId) => setHistoryTarget({ productionOrderId: orderId })}
                  todayYmd={todayYmd}
                  now={now}
                />
              ))}
              {view.orders.length > shown.length && (
                <div className="text-center" style={{ borderTop: "1px solid #e5e7eb", padding: 10 }}>
                  <Button size="sm" color="secondary" outline className="my-0" onClick={() => setLimit((n) => n + PAGE)}>
                    Ver {fmtInt(Math.min(PAGE, view.orders.length - shown.length))} más de {fmtInt(view.orders.length - shown.length)}
                  </Button>
                </div>
              )}
            </>
          )}
        </CardBody>
      </Card>
      <OrderHistoryModal target={historyTarget} onClose={() => setHistoryTarget(null)} />
    </div>
  );
}
