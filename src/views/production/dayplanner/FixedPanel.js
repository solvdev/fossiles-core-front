import React, { useState } from "react";
import { Button } from "reactstrap";
import { assignedQuantity, isFixedTask, isRecentOrder } from "utils/dayPlanHelper";
import { formatDateGt } from "utils/dateTimeHelper";
import { concordar, contar } from "utils/textHelper";
import FamilyBadge from "../dayboard/FamilyBadge";

const fmt = (n) => (Math.round((n || 0) * 10) / 10).toFixed(1);

function FixedRow({ order, excluded, tasks, onToggle }) {
  const [open, setOpen] = useState(false);
  const items = order.items || [];
  const units = items.reduce((s, i) => s + (i.remainingQuantity || 0), 0);
  const hours = items.reduce((s, i) => s + (i.remainingQuantity || 0) * (i.prdTimePerUnit || 0.1), 0);
  return (
    <div className={`dp-orow is-opl${excluded ? " is-out" : ""}`}>
      <div className="dp-omain">
        <div className="dp-otop">
          <span><FamilyBadge family={order.family} /></span>
          <strong>{order.code}</strong>
          {order.kioskClient && isRecentOrder(order) && (
            <span className="dp-chip near" title="OPCK metida en las últimas 48 horas">Nueva</span>
          )}
          {excluded && <span className="dp-chip over">No va hoy</span>}
          {order.customerName && <span className="dp-muted">{order.customerName}</span>}
        </div>
        <div className="dp-ometa">
          {contar(items.length, "producto")} · {units} u · {fmt(hours)} h
          {order.onlineSale ? " (no cuentan)" : ""}
          {order.deliveryDate ? ` · entrega ${formatDateGt(order.deliveryDate)}` : ""}
        </div>
        {order.observations && (
          <div className="dp-ometa" style={{ color: "#7a5a00" }}>Obs.: {order.observations}</div>
        )}
      </div>
      <button type="button" className="dp-link" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Productos {open ? "▾" : "▸"}
      </button>
      <Button className="dp-sm" onClick={() => onToggle(order.id)}>
        {excluded ? "Devolver a hoy" : "No va hoy"}
      </Button>
      {open && (
        <div className="dp-detail">
          {items.map((i) => {
            const placed = assignedQuantity(tasks, i.productionOrderItemId);
            return (
              <div key={i.productionOrderItemId}>
                <span>{i.productCode} {i.productName}{i.colorName ? ` · ${i.colorName}` : ""}</span>
                <span>
                  <strong>{placed}</strong> de {i.remainingQuantity} u
                  {placed < i.remainingQuantity && !excluded ? <span className="dp-chip near" style={{ marginLeft: 8, fontSize: 12 }}>faltan {i.remainingQuantity - placed}</span> : null}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * «Fijo de hoy»: las ventas en línea (OPL) y los pedidos de cliente kiosko (OPCK) van sí o sí,
 * con todo lo que tienen pendiente. Ya vienen armados en tareas; aquí solo se ve el resumen y,
 * si de verdad hace falta, se saca una orden con un clic.
 */
export default function FixedPanel({ planner }) {
  const { priorityOrders, excludedFixed, toggleFixed, tasks, hours, fixedLeftovers, restoreFixed } = planner;
  const [open, setOpen] = useState(false);
  if (priorityOrders.length === 0) {
    return (
      <section className="dp-card">
        <div className="dp-card-h fixed">
          <span className="dp-tag">FIJO DE HOY</span>
          <span className="dp-card-sum">No hay ventas en línea ni pedidos de cliente kiosko pendientes.</span>
        </div>
      </section>
    );
  }
  const going = priorityOrders.filter((o) => !excludedFixed.includes(o.id));
  const fixedTasks = tasks.filter(isFixedTask);
  const out = priorityOrders.length - going.length;
  const leftUnits = fixedLeftovers.reduce((s, l) => s + l.quantity, 0);
  return (
    <section className="dp-card" aria-label="Fijo de hoy">
      <div className="dp-card-h fixed">
        <span className="dp-tag">FIJO DE HOY</span>
        <span className="dp-card-sum">
          <strong>{contar(going.length, "orden", "órdenes")}</strong> · {contar(fixedTasks.length, "tarea")} ·{" "}
          {fmt(hours.fixed)} h{hours.online > 0 ? ` + ${fmt(hours.online)} h de venta en línea (no cuentan)` : ""}
          {out > 0 ? ` · ${out} ${concordar(out, "sacada", "sacadas")}` : ""}
        </span>
        <span className="dp-sp" />
        <button type="button" className="dp-link dp-on-dark" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? "Ocultar ▾" : "Ver órdenes ▸"}
        </button>
      </div>
      <div className="dp-card-b">
        <p className="dp-small" style={{ margin: "8px 0 0" }}>
          Ventas en línea (OPL) y cliente kiosko (OPCK): entran completas y van hoy aunque el día se pase del cupo.
        </p>
        {leftUnits > 0 && (
          <div className="dp-note warn" role="alert">
            <div className="dp-x">
              <strong>{contar(leftUnits, "unidad")} de lo fijo {concordar(leftUnits, "quedó", "quedaron")} sin tarea</strong>{" "}
              ({contar(fixedLeftovers.length, "producto")}). Se quitaron a mano de las tareas.
            </div>
            <Button className="dp-sm" onClick={restoreFixed}>Devolver todo</Button>
          </div>
        )}
        {open && priorityOrders.map((o) => (
          <FixedRow key={o.id} order={o} excluded={excludedFixed.includes(o.id)} tasks={tasks} onToggle={toggleFixed} />
        ))}
      </div>
    </section>
  );
}
