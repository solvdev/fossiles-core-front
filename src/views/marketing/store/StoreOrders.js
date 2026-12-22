import React, { useCallback, useEffect, useRef, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { PAYMENT_METHODS, SALE_STATUSES } from "services/onlineSaleService";
import { getStoreOrders, importLegacyOrders } from "services/storeOrderService";
import { showError, showSuccess } from "utils/notificationHelper";
import { readLegacyOrders } from "./legacyOrders";
import { count, money } from "./storeHelpers";

const PILLS = { PENDIENTE: "warn", EN_PRODUCCION: "info", PRODUCIDO: "info", ENVIADO: "info", ENTREGADO: "ok", CANCELADO: "bad", DEVOLUCION: "bad", ANULADA: "bad" };
const labelOf = (list, value) => list.find((i) => i.value === value)?.label || value || "";
const BATCH = 200;
const saleLabel = (o) => `Venta ${o.saleNumber}${o.shipmentNumber ? ` · ${o.shipmentNumber}` : ""}`;

const when = (iso) => {
  if (!iso) return ["Sin fecha", ""];
  const [d, t] = iso.split("T");
  return [d.split("-").reverse().join("/"), t === "00:00" ? "" : t];
};

function OrderDetail({ order, legacy }) {
  const facts = [
    ["Teléfono", order.phone],
    ["Correo", order.email],
    ["NIT", order.nit],
    ["Entrega", order.address],
    ["Autorización", order.authorization],
    ["Transacción", order.transactionId],
    ["Promoción", order.promotionName],
    ["Notas", order.notes],
  ].filter(([, v]) => v);
  return (
    <div className="st-order">
      <div>
        {order.items.length === 0 && <div className="sub">Sin productos guardados.</div>}
        {order.items.map((i, n) => (
          <div className="st-order-line" key={n}>
            <span>
              {i.quantity} × {i.name}
              <span className="sub"> {[i.color, i.size && !/^[uú]nica$/i.test(i.size) ? `talla ${i.size}` : ""].filter(Boolean).join(" · ")}</span>
            </span>
            <span>{money(i.quantity * Number(i.unitPrice || 0))}</span>
          </div>
        ))}
        <div className="st-order-line sub"><span>Envío</span><span>{money(order.shipping)}</span></div>
        {legacy && Number(order.discount) > 0 && <div className="st-order-line sub"><span>Descuento</span><span>− {money(order.discount)}</span></div>}
        <div className="st-order-line"><strong>Total</strong><strong>{money(order.total)}</strong></div>
      </div>
      <dl>{facts.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>
    </div>
  );
}

/** Pedidos hechos en la página: los de la nueva (ya son ventas en línea) y los importados de la anterior, solo para consulta. */
function StoreOrders() {
  const [legacy, setLegacy] = useState(false);
  const [filters, setFilters] = useState({ search: "", from: "", to: "" });
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);
  const [pending, setPending] = useState(null);
  const [progress, setProgress] = useState(null);
  const file = useRef(null);
  const last = useRef(0);

  const load = useCallback(async () => {
    last.current += 1;
    const turn = last.current;
    setLoading(true);
    try {
      const result = await getStoreOrders({ legacy, ...filters, search: filters.search.trim(), page });
      if (turn === last.current) setData(result);
    } catch (e) {
      if (turn === last.current) { setData(null); showError(e.message); }
    } finally {
      if (turn === last.current) setLoading(false);
    }
  }, [legacy, filters, page]);

  useEffect(() => {
    const timer = setTimeout(load, 300);
    return () => clearTimeout(timer);
  }, [load]);

  const change = (key) => (e) => { setFilters({ ...filters, [key]: e.target.value }); setPage(0); };
  const choose = (value) => { setLegacy(value); setPage(0); setOpenId(null); setData(null); setPending(null); };

  const pick = async (e) => {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    if (!chosen) return;
    try {
      const orders = readLegacyOrders(await chosen.text());
      const dates = orders.map((o) => o.date).filter(Boolean).sort();
      setPending({ orders, name: chosen.name, from: dates[0], to: dates[dates.length - 1], total: orders.reduce((s, o) => s + o.total, 0) });
    } catch (err) {
      setPending(null);
      showError(err.message);
    }
  };

  const runImport = async () => {
    const { orders } = pending;
    let imported = 0;
    let existing = 0;
    try {
      for (let i = 0; i < orders.length; i += BATCH) {
        setProgress(i);
        const r = await importLegacyOrders(orders.slice(i, i + BATCH));
        imported += r.imported;
        existing += r.existing;
      }
      setPending(null);
      showSuccess(`${count(imported, "pedido importado", "pedidos importados")}.${existing ? ` ${count(existing, "ya estaba", "ya estaban")}.` : ""}`);
      load();
    } catch (e) {
      showError(`${e.message} Se guardaron ${imported}; puedes volver a subir el archivo, no se repiten.`);
    } finally {
      setProgress(null);
    }
  };

  const rows = data?.rows || [];
  const pages = data ? Math.ceil(data.total / data.pageSize) : 0;
  const filtered = Boolean(filters.search || filters.from || filters.to);

  return (
    <>
      <div className="st-list-head">
        <div className="wa-chips">
          <button type="button" className={`wa-chip round ${legacy ? "" : "is-on"}`} aria-pressed={!legacy} onClick={() => choose(false)}>Página nueva</button>
          <button type="button" className={`wa-chip round ${legacy ? "is-on" : ""}`} aria-pressed={legacy} onClick={() => choose(true)}>Página anterior</button>
        </div>
        {legacy && (
          <>
            <button type="button" className="wa-btn" disabled={progress !== null} onClick={() => file.current?.click()}>Subir pedidos (CSV)</button>
            <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={pick} />
          </>
        )}
      </div>

      {pending && (
        <div className="wa-card mb-3">
          <strong>{count(pending.orders.length, "pedido pagado", "pedidos pagados")} en {pending.name}</strong>
          <div className="wa-hint">
            {pending.from && `Del ${when(pending.from)[0]} al ${when(pending.to)[0]}. `}Suman {money(pending.total)}.
            Se guardan solo para consulta: no crean ventas ni mueven inventario.
          </div>
          <div className="st-actions mt-3">
            <button type="button" className="wa-btn primary" disabled={progress !== null} onClick={runImport}>Importar</button>
            <button type="button" className="wa-btn" disabled={progress !== null} onClick={() => setPending(null)}>Cancelar</button>
            {progress !== null && <span className="wa-hint"><Spinner size="sm" /> {progress} de {pending.orders.length}</span>}
          </div>
        </div>
      )}

      <div className="wa-card">
        <div className="st-tools mb-3">
          <Input value={filters.search} onChange={change("search")} placeholder="Buscar por pedido, cliente, teléfono o correo" aria-label="Buscar pedidos" />
          <label className="st-date">Desde <Input type="date" value={filters.from} max={filters.to || undefined} onChange={change("from")} /></label>
          <label className="st-date">Hasta <Input type="date" value={filters.to} min={filters.from || undefined} onChange={change("to")} /></label>
          {loading && <Spinner size="sm" />}
          {data && !loading && <span className="wa-hint">{count(data.total, "pedido", "pedidos")} · {money(data.amount)}</span>}
        </div>

        {data && rows.length === 0 && (
          <div className="wa-empty">
            {filtered ? "Ningún pedido con esos filtros." : legacy ? "Todavía no se han subido los pedidos de la página anterior." : "Todavía no hay pedidos de la página."}
          </div>
        )}

        {rows.length > 0 && (
          <div className="wa-table-wrap">
            <table className="wa-table">
              <thead>
                <tr><th>Fecha</th><th>Pedido</th><th>Cliente</th><th>Pago</th><th>{legacy ? "¿Ya estaba en Core?" : "Estado"}</th><th className="num">Total</th></tr>
              </thead>
              <tbody>
                {rows.map((o) => {
                  const [day, time] = when(o.date);
                  const open = openId === o.orderNumber;
                  return (
                    <React.Fragment key={o.orderNumber}>
                      <tr>
                        <td>{day}<div className="sub">{time}</div></td>
                        <td>
                          <button type="button" className="wa-link" aria-expanded={open} onClick={() => setOpenId(open ? null : o.orderNumber)}>
                            {o.orderNumber}
                          </button>
                          {!legacy && <div className="sub">{saleLabel(o)}</div>}
                        </td>
                        <td>{o.customerName}<div className="sub">{o.phone}</div></td>
                        <td>{labelOf(PAYMENT_METHODS, o.paymentMethod)}{o.cardLast4 && <div className="sub">Terminada en {o.cardLast4}</div>}</td>
                        <td>
                          {legacy && (o.saleNumber ? <>{saleLabel(o)}<div className="sub">Parecida: mismo teléfono y fecha cercana</div></> : <span className="sub">No se encontró</span>)}
                          {!legacy && <span className={`wa-pill ${PILLS[o.status] || ""}`}>{labelOf(SALE_STATUSES, o.status)}</span>}
                        </td>
                        <td className="num">{money(o.total)}</td>
                      </tr>
                      {open && <tr><td colSpan={6}><OrderDetail order={o} legacy={legacy} /></td></tr>}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 && (
          <div className="st-nav mt-3 mb-0">
            <button type="button" className="wa-btn sm" disabled={loading || page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
            <small>Página {page + 1} de {pages}</small>
            <button type="button" className="wa-btn sm" disabled={loading || page + 1 >= pages} onClick={() => setPage(page + 1)}>Siguiente</button>
          </div>
        )}
      </div>
    </>
  );
}

export default StoreOrders;
