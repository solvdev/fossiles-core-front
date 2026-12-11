import React, { useMemo, useState } from "react";
import { Button } from "reactstrap";
import { assignedQuantity } from "utils/dayPlanHelper";
import { formatDateGt } from "utils/dateTimeHelper";
import { contar } from "utils/textHelper";
import FamilyBadge from "../dayboard/FamilyBadge";
import QtyField from "./QtyField";
import { LF_FILTER } from "./useDayPlanner";
import { buildOrderRows, filterItems, searchOrderItems } from "./orderRows";

const fmt = (n) => (Math.round((n || 0) * 10) / 10).toFixed(1);
const ITEMS_PAGE = 20;
const ORDERS_PAGE = 30;
const MATCH_LIMIT = 40;
/** Tipos de OP que siempre aparecen en el filtro. */
const BASE_FAMILIES = ["OPK", "OPV", "OPI", "OPD"];

/** Un producto con su campo «van hoy». El valor es lo que ya está puesto en las tareas. */
function ItemLine({ item, orderCode, tasks, setPlannedQty }) {
  const id = item.productionOrderItemId;
  const placed = assignedQuantity(tasks, id);
  return (
    <div className={`dp-pline${placed > 0 ? " is-set" : ""}`}>
      <span className="dp-pname">
        {orderCode && <span className="dp-chip lf dp-opchip">{orderCode}</span>}
        <b>{item.productCode}</b> {item.productName}{item.colorName ? ` · ${item.colorName}` : ""}
        <small className="dp-muted"> · quedan {item.remainingQuantity} u · {fmt(item.prdTimePerUnit || 0.1)} h/u</small>
      </span>
      <span className="dp-pick">
        <QtyField
          value={placed} max={item.remainingQuantity}
          label={`Unidades de hoy de ${item.productCode} ${item.colorName || ""}`}
          onCommit={(n) => setPlannedQty(id, n)}
        />
        <Button
          className="dp-sm" disabled={placed >= item.remainingQuantity}
          onClick={() => setPlannedQty(id, item.remainingQuantity)}
          title="Poner todo lo que queda de este producto"
        >
          Todo
        </Button>
      </span>
    </div>
  );
}

function OrderRow({ row, tasks, planner }) {
  const { order, members } = row;
  const { setPlannedQty, addWholeOrder, addWhatFits, removeOrder, capacity } = planner;
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(ITEMS_PAGE);
  const [query, setQuery] = useState("");
  const items = order.items || [];
  const memberIds = members.map((m) => m.id);
  const placedUnits = items.reduce((s, i) => s + assignedQuantity(tasks, i.productionOrderItemId), 0);
  const totalUnits = items.reduce((s, i) => s + (i.remainingQuantity || 0), 0);
  const hours = items.reduce((s, i) => s + (i.remainingQuantity || 0) * (i.prdTimePerUnit || 0.1), 0);
  const visible = filterItems(items, query);
  return (
    <div className={`dp-orow${placedUnits > 0 ? " is-sel" : ""}`}>
      <div className="dp-omain">
        <div className="dp-otop">
          <span><FamilyBadge family={order.family} /></span>
          <strong>{order.code}</strong>
          {order.groupCode ? (
            <span className="dp-chip lf" title="OP consolidada: sus órdenes se reparten juntas">Consolidada</span>
          ) : order.luisFelipe && <span className="dp-chip lf">Luis Felipe</span>}
          {placedUnits > 0 && <span className="dp-chip ok">Hoy: {placedUnits} u</span>}
          {order.customerName && <span className="dp-muted">{order.customerName}</span>}
        </div>
        <div className="dp-ometa">
          {order.memberCodes ? `${order.memberCodes.join(", ")} · ` : ""}
          {contar(items.length, "producto")} · quedan {totalUnits} u · {fmt(hours)} h
          {order.deliveryDate ? ` · entrega ${formatDateGt(order.deliveryDate)}` : ""}
        </div>
        {order.observations && (
          <div className="dp-ometa" style={{ color: "#7a5a00" }}>Obs.: {order.observations}</div>
        )}
      </div>
      <button type="button" className="dp-link" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Productos {open ? "▾" : "▸"}
      </button>
      {capacity && capacity.hardHours > 0 && (
        <Button className="dp-sm" disabled={placedUnits >= totalUnits} onClick={() => addWhatFits(memberIds)}
          title="Agrega de esta OP solo lo que todavía cabe en las mesas de hoy">
          Lo que quepa
        </Button>
      )}
      <Button className="dp-sm" color="primary" disabled={placedUnits >= totalUnits} onClick={() => addWholeOrder(memberIds)}
        title="Agrega todo lo que queda de esta OP">
        ＋ Toda
      </Button>
      {placedUnits > 0 && (
        <button type="button" className="dp-icon" title="Quitar esta OP de hoy" aria-label={`Quitar ${order.code} de hoy`}
          onClick={() => removeOrder(memberIds)}>✕</button>
      )}
      {open && (
        <div className="dp-plist">
          {items.length > ITEMS_PAGE && (
            <div className="dp-item-filter">
              <input
                type="search" placeholder="Filtrar productos: código, nombre o color"
                aria-label={`Filtrar productos de ${order.code}`}
                value={query} onChange={(e) => { setQuery(e.target.value); setShown(ITEMS_PAGE); }}
              />
              <span className="dp-small dp-muted">{visible.length} de {items.length}</span>
            </div>
          )}
          {visible.slice(0, shown).map((i) => (
            <ItemLine key={i.productionOrderItemId} item={i} orderCode={i.orderCode} tasks={tasks} setPlannedQty={setPlannedQty} />
          ))}
          {visible.length === 0 && <div className="dp-small" style={{ padding: 8 }}>Ningún producto coincide.</div>}
          {shown < visible.length && (
            <div className="dp-more">
              <Button className="dp-sm" onClick={() => setShown((v) => v + ITEMS_PAGE)}>
                Ver más productos ({visible.length - shown})
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * «Agregar de otras órdenes»: un buscador que mira los productos de todas las OPs a la vez. Se
 * escribe el producto, se pone la cantidad y Enter: la tarea se arma sola. Sin texto, la lista de
 * OPs para agregar una entera o lo que quepa.
 */
export default function AddPanel({ planner }) {
  const { otherOrders, orders, tasks, hours, setPlannedQty, hasMoreOrders, addedIds } = planner;
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState("ALL");
  const [onlyToday, setOnlyToday] = useState(false);
  const [shownOrders, setShownOrders] = useState(ORDERS_PAGE);

  const families = useMemo(() => [
    "ALL",
    ...Array.from(new Set([...BASE_FAMILIES, ...otherOrders.map((o) => o.family).filter(Boolean)])),
    ...(otherOrders.some((o) => o.luisFelipe) ? [LF_FILTER] : []),
  ], [otherOrders]);
  const byFamily = useMemo(() => otherOrders
    .filter((o) => family === "ALL" || (family === LF_FILTER ? o.luisFelipe : o.family === family))
    .filter((o) => !onlyToday || addedIds.includes(o.id)),
  [otherOrders, family, onlyToday, addedIds]);
  const searching = query.trim() !== "";
  const { matches, total } = useMemo(
    () => (searching ? searchOrderItems(byFamily, query, MATCH_LIMIT) : { matches: [], total: 0 }),
    [searching, byFamily, query]
  );
  const rows = useMemo(() => (searching ? [] : buildOrderRows(byFamily, orders)), [searching, byFamily, orders]);
  const familyCount = (f) => (f === "ALL" ? otherOrders.length
    : f === LF_FILTER ? otherOrders.filter((o) => o.luisFelipe).length
      : otherOrders.filter((o) => o.family === f).length);
  const addedCount = addedIds.filter((id) => tasks.some((t) => t.orderId === id || t.lines.some((l) => l.orderId === id))).length;

  return (
    <section className="dp-card" aria-label="Agregar de otras órdenes">
      <div className="dp-card-h others">
        <span className="dp-card-t">Agregar de otras órdenes</span>
        <span className="dp-card-sum">
          {addedCount > 0
            ? <><strong>{contar(addedCount, "orden", "órdenes")}</strong> · {fmt(hours.added)} h agregadas</>
            : "Nada agregado todavía"}
        </span>
      </div>
      <div className="dp-card-b">
        <div className="dp-tools">
          <input
            type="search" id="dp-search" autoFocus
            placeholder="Busque un producto: «bil negro», «cartera opk-29», un cliente…"
            aria-label="Buscar producto, color, OP o cliente"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setShownOrders(ORDERS_PAGE); }}
          />
          <label className="dp-small" style={{ margin: 0 }}>
            <input type="checkbox" checked={onlyToday} onChange={(e) => setOnlyToday(e.target.checked)} />
            {" "}Solo lo que ya agregué
          </label>
        </div>
        <div className="dp-chips">
          {families.map((f) => (
            <button key={f} type="button" aria-pressed={family === f} onClick={() => { setFamily(f); setShownOrders(ORDERS_PAGE); }}>
              {f === "ALL" ? "Todas" : f === LF_FILTER ? "Luis Felipe" : f}{` (${familyCount(f)})`}
            </button>
          ))}
        </div>
        {hasMoreOrders && (
          <div className="dp-note warn">
            <div className="dp-x">Hay más de 200 OPs activas y aquí se cargan 200. Si falta alguna, avise a sistemas.</div>
          </div>
        )}

        {searching ? (
          <div className="dp-plist flat">
            <div className="dp-small dp-muted" style={{ padding: "4px 2px" }}>
              {total === 0 ? "Ningún producto coincide con la búsqueda."
                : total > matches.length ? `Primeros ${matches.length} de ${total} productos. Escriba más para afinar.`
                  : contar(total, "producto")}
              {total > 0 ? " Escriba las unidades y Enter." : ""}
            </div>
            {matches.map(({ order, item }) => (
              <ItemLine key={item.productionOrderItemId} item={item} orderCode={order.code} tasks={tasks} setPlannedQty={setPlannedQty} />
            ))}
          </div>
        ) : (
          <>
            {rows.length === 0 && (
              <p className="dp-small" style={{ padding: "12px 4px" }}>
                {otherOrders.length === 0 ? "No hay otras OPs con pendiente." : "Ninguna OP con ese filtro."}
              </p>
            )}
            {rows.slice(0, shownOrders).map((r) => <OrderRow key={r.key} row={r} tasks={tasks} planner={planner} />)}
            {shownOrders < rows.length && (
              <div className="dp-more">
                <Button onClick={() => setShownOrders((v) => v + ORDERS_PAGE)}>Mostrar más OPs ({rows.length - shownOrders})</Button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
