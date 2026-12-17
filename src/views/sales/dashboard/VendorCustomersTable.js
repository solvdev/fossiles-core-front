import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { KButton, KSeg } from "views/kiosks/finance/reports/common";
import { fmtMoney } from "utils/financeFormat";
import { fmtCount, fmtDmy, fmtQty } from "./salesDashboardHelpers";

const VIEWS = [
  { id: "buy", label: "Más compran" },
  { id: "owe", label: "Más deben" },
  { id: "late", label: "Deuda más vieja" },
];

const ymd = (value) => String(value || "").slice(0, 10);

const sorters = {
  buy: (a, b) => Number(b.purchasedAmount) - Number(a.purchasedAmount) || Number(b.balanceDue) - Number(a.balanceDue),
  owe: (a, b) => Number(b.balanceDue) - Number(a.balanceDue) || Number(b.purchasedAmount) - Number(a.purchasedAmount),
  late: (a, b) => ymd(a.oldestPendingDate).localeCompare(ymd(b.oldestPendingDate)),
};

const filters = {
  buy: (r) => Number(r.purchasedAmount) > 0,
  owe: (r) => Number(r.balanceDue) > 0,
  late: (r) => Number(r.balanceDue) > 0 && Boolean(r.oldestPendingDate),
};

/** Monto con el desglose OPV / OPC debajo (solo las partes que tienen algo). */
function SplitMoney({ total, opv, opc }) {
  const parts = [];
  if (Number(opv) > 0) parts.push(`OPV ${fmtMoney(opv, { decimals: 0 })}`);
  if (Number(opc) > 0) parts.push(`OPC ${fmtMoney(opc, { decimals: 0 })}`);
  return (
    <>
      <span className="kfin-strongnum">{Number(total) > 0 ? fmtMoney(total) : "—"}</span>
      {parts.length > 1 ? <span className="sdash-pr-sub sdash-pr-sub--block">{parts.join(" · ")}</span> : null}
      {parts.length === 1 ? <span className="sdash-pr-sub sdash-pr-sub--block">{parts[0].split(" ")[0]}</span> : null}
    </>
  );
}

/**
 * Clientes de Luis Felipe: lo que compraron en el periodo (despachado), lo que pagaron y lo que deben hoy, con el
 * desglose OPV / OPC. Cada cliente abre su estado de cuenta.
 */
export default function VendorCustomersTable({ rows, limit = 25 }) {
  const [view, setView] = useState("buy");
  const list = useMemo(
    () => (rows || []).filter(filters[view]).sort(sorters[view]).slice(0, limit),
    [rows, view, limit]
  );
  const totalCount = (rows || []).filter(filters[view]).length;

  return (
    <section className="kfin-card" aria-label="Clientes de Luis Felipe">
      <header className="kfin-card-head">
        <div>
          <h5 className="kfin-card-title">Clientes</h5>
          <div className="kfin-card-sub">
            Compra del periodo y saldo a hoy · {fmtCount(totalCount)} clientes
            {totalCount > list.length ? ` (se muestran ${fmtCount(list.length)})` : ""}
          </div>
        </div>
        <KSeg aria-label="Ordenar clientes">
          {VIEWS.map((v) => (
            <KButton key={v.id} active={view === v.id} aria-pressed={view === v.id} onClick={() => setView(v.id)}>
              {v.label}
            </KButton>
          ))}
        </KSeg>
      </header>
      <div className="kfin-scroll sdash-scroll">
        <table className="kfin-table kfin-table--simple sdash-recent">
          <caption className="sr-only">Clientes de Luis Felipe</caption>
          <thead>
            <tr>
              <th scope="col">Cliente</th>
              <th scope="col" className="is-num">
                Compró
              </th>
              <th scope="col" className="is-num">
                Despachos
              </th>
              <th scope="col" className="is-num">
                Unidades
              </th>
              <th scope="col" className="is-num">
                Pagó
              </th>
              <th scope="col" className="is-num">
                Debe hoy
              </th>
              <th scope="col">Pendiente desde</th>
              <th scope="col">Último pago</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.customerId}>
                <th scope="row">
                  <Link className="sdash-link" to={`/admin/customer-accounts/${r.customerId}`}>
                    {r.customerName || "Sin nombre"}
                  </Link>
                  {r.routeLabel ? <span className="sdash-pr-sub sdash-pr-sub--block">{r.routeLabel}</span> : null}
                </th>
                <td className="is-num">
                  <SplitMoney total={r.purchasedAmount} opv={r.purchasedOpv} opc={r.purchasedOpc} />
                </td>
                <td className="is-num">{r.documents ? fmtCount(r.documents) : "—"}</td>
                <td className="is-num">{Number(r.units) > 0 ? fmtQty(r.units) : "—"}</td>
                <td className="is-num">{Number(r.collectedAmount) > 0 ? fmtMoney(r.collectedAmount) : "—"}</td>
                <td className="is-num">
                  <SplitMoney total={r.balanceDue} opv={r.balanceDueOpv} opc={r.balanceDueOpc} />
                </td>
                <td>{r.oldestPendingDate ? fmtDmy(ymd(r.oldestPendingDate)) : "—"}</td>
                <td>{r.lastPaymentDate ? fmtDmy(ymd(r.lastPaymentDate)) : "—"}</td>
              </tr>
            ))}
            {!list.length ? (
              <tr>
                <td colSpan={8} className="kfin-muted text-center py-4">
                  {view === "buy" ? "Ningún cliente compró en el periodo." : "Ningún cliente tiene saldo pendiente."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <div className="kfin-card-foot">
        «Compró» es lo despachado en el periodo (productos, empaque y envío). «Debe hoy» es el saldo de su cuenta, igual
        que en Cuentas por cobrar LF, sin importar el periodo.
      </div>
    </section>
  );
}
