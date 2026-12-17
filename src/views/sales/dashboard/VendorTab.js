import React, { useMemo } from "react";
import { getSalesVendor } from "services/salesDashboardService";
import { fmtMoney } from "utils/financeFormat";
import SalesAsyncBoundary from "./SalesAsyncBoundary";
import SourceKpiRow from "./SourceKpiRow";
import CompositionBar from "./CompositionBar";
import BreakdownList from "./BreakdownList";
import ProductRankingCard from "./ProductRankingCard";
import RecentSalesTable from "./RecentSalesTable";
import VendorCustomersTable from "./VendorCustomersTable";
import { WeeklyBarsChart } from "./SalesCharts";
import useSalesQuery from "./useSalesQuery";
import {
  KPI_CONFIG,
  ORDER_TYPE_PALETTE,
  SOURCE_META,
  barPct,
  buildCompositionSegments,
  buildKpiItems,
  buildWeeklyBars,
  describePeriod,
  fmtCount,
  orderTypeStyle,
  segmentsFromBreakdown,
  statusColor,
  totalSalesLink,
} from "./salesDashboardHelpers";

const META = SOURCE_META.VENDOR;
const RECEIVABLES_LINK = "/admin/customer-accounts";
const RECENT_COLUMNS = [
  { key: "saleDate", label: "Despacho" },
  { key: "reference", label: "Documento" },
  { key: "productLabel", label: "Orden · productos" },
  { key: "party", label: "Cliente" },
  { key: "kind", label: "Cartera" },
  { key: "status", label: "Estado" },
  { key: "quantity", label: "Unidades" },
  { key: "totalAmount", label: "Total" },
  { key: "pendingAmount", label: "Pendiente" },
];
const AGING_COLORS = { "0-30": "#2e8b57", "31-60": "#b9801b", "61-90": "#d9692b", "90+": "#c4472a" };

const kindRow = (byOrderType, kind) => (byOrderType || []).find((r) => String(r.key).toUpperCase() === kind);

/** OPV y OPC lado a lado: lo despachado y cobrado en el periodo, y lo que deben hoy. */
function KindSummaryCard({ data }) {
  const rec = data.receivables || {};
  const byType = data.breakdowns?.byOrderType;
  const kinds = [
    { key: "OPV", label: "OPV Fossiles", sold: kindRow(byType, "OPV"), collected: rec.collectedOpv, due: rec.balanceDueOpv },
    { key: "OPC", label: "OPC marcas y cinchos", sold: kindRow(byType, "OPC"), collected: rec.collectedOpc, due: rec.balanceDueOpc },
  ];
  const dueByKind = (Number(rec.balanceDueOpv) || 0) + (Number(rec.balanceDueOpc) || 0);
  // Los documentos pendientes suman más que el saldo cuando hay abonos o notas que no se aplicaron a ellos.
  const unapplied = dueByKind - (Number(rec.balanceDue) || 0);
  return (
    <section className="kfin-card sdash-c2" aria-label="OPV y OPC">
      <header className="kfin-card-head">
        <div>
          <h5 className="kfin-card-title">OPV y OPC</h5>
          <div className="kfin-card-sub">Despachado y cobrado en el periodo; saldo a hoy</div>
        </div>
      </header>
      <div className="kfin-scroll">
        <table className="kfin-table kfin-table--simple">
          <caption className="sr-only">Ventas, cobros y saldo por cartera</caption>
          <thead>
            <tr>
              <th scope="col">Cartera</th>
              <th scope="col" className="is-num">
                Despachado
              </th>
              <th scope="col" className="is-num">
                Despachos
              </th>
              <th scope="col" className="is-num">
                Cobrado
              </th>
              <th scope="col" className="is-num">
                Deben hoy
              </th>
            </tr>
          </thead>
          <tbody>
            {kinds.map((k) => (
              <tr key={k.key}>
                <th scope="row">
                  <span
                    className="sdash-dot"
                    aria-hidden="true"
                    style={{ background: ORDER_TYPE_PALETTE[k.key].color, display: "inline-block", width: 10, height: 10, borderRadius: 3 }}
                  />{" "}
                  {k.label}
                </th>
                <td className="is-num kfin-strongnum">{fmtMoney(k.sold?.amount || 0)}</td>
                <td className="is-num">{fmtCount(k.sold?.count || 0)}</td>
                <td className="is-num">{fmtMoney(k.collected || 0)}</td>
                <td className="is-num kfin-strongnum">{fmtMoney(k.due || 0)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="is-num kfin-strongnum">{fmtMoney(data.kpis?.totalAmount || 0)}</td>
              <td className="is-num">{fmtCount(data.kpis?.salesCount || 0)}</td>
              <td className="is-num">{fmtMoney(rec.collectedAmount || 0)}</td>
              <td className="is-num kfin-strongnum">{fmtMoney(dueByKind)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {unapplied > 0.01 ? (
        <div className="kfin-card-foot">
          <strong>¿Por qué no es igual a «Nos deben hoy»?</strong> Aquí se suman los documentos pendientes (
          {fmtMoney(dueByKind)}). De eso, {fmtMoney(unapplied)} ya están cubiertos con abonos o notas de crédito que
          todavía no se aplican a esos documentos. El saldo real es {fmtMoney(rec.balanceDue)}.
        </div>
      ) : null}
      <div className="kfin-card-foot">
        {Number(rec.returnsAmount) > 0 ? `Devoluciones del periodo: ${fmtMoney(rec.returnsAmount)}. ` : ""}
        {Number(rec.creditNotesAmount) > 0 ? `Notas de crédito: ${fmtMoney(rec.creditNotesAmount)}. ` : ""}
        {Number(rec.creditBalance) > 0 ? `Saldo a favor de clientes: ${fmtMoney(rec.creditBalance)}.` : ""}
      </div>
    </section>
  );
}

/** Antigüedad de lo pendiente, por fecha del despacho. */
function AgingCard({ receivables }) {
  const buckets = receivables?.aging || [];
  const max = Math.max(0, ...buckets.map((b) => Number(b.amount) || 0));
  return (
    <section className="kfin-card sdash-c1" aria-label="Antigüedad de la deuda">
      <header className="kfin-card-head">
        <div>
          <h5 className="kfin-card-title">¿Desde cuándo nos deben?</h5>
          <div className="kfin-card-sub">
            {fmtCount(receivables?.pendingDocuments || 0)} documentos pendientes · {fmtCount(receivables?.customersWithBalance || 0)}{" "}
            clientes
          </div>
        </div>
      </header>
      <ul className="sdash-pr-list">
        {buckets.map((b) => (
          <li className="sdash-pr" key={b.key}>
            <div className="sdash-pr-name">
              <span>
                {b.label}
                {b.count ? <span className="sdash-pr-sub"> · {fmtCount(b.count)} doc.</span> : null}
              </span>
              <span
                className="sdash-pr-bar"
                aria-hidden="true"
                style={{ width: `${barPct(Number(b.amount) || 0, max)}%`, background: AGING_COLORS[b.key] || META.color }}
              />
            </div>
            <span className="sdash-pr-val">{fmtMoney(b.amount, { decimals: 0 })}</span>
          </li>
        ))}
      </ul>
      <div className="kfin-card-foot">Días desde el despacho de cada documento que aún tiene saldo.</div>
    </section>
  );
}

function VendorBody({ data, startDate, endDate }) {
  const compareNote = `vs ${describePeriod(data.previousStartDate, data.previousEndDate) || "periodo anterior"}`;
  const rec = data.receivables || {};
  const items = useMemo(() => {
    const base = buildKpiItems(data.kpis, KPI_CONFIG.VENDOR, { compareNote }).filter((i) => i.key !== "today");
    return [
      ...base,
      {
        key: "due",
        label: "Nos deben hoy",
        value: fmtMoney(rec.balanceDue),
        note: `OPV ${fmtMoney(rec.balanceDueOpv, { decimals: 0 })} · OPC ${fmtMoney(rec.balanceDueOpc, { decimals: 0 })}`,
      },
      {
        key: "collected",
        label: "Cobrado",
        value: fmtMoney(rec.collectedAmount),
        note: `${fmtCount(rec.paymentsCount || 0)} pagos en el periodo`,
      },
    ];
  }, [data.kpis, compareNote, rec]);
  const composition = useMemo(() => buildCompositionSegments(data.kpis), [data.kpis]);
  const orderTypes = useMemo(
    () => segmentsFromBreakdown(data.breakdowns?.byOrderType, orderTypeStyle),
    [data.breakdowns]
  );
  const weeks = useMemo(() => buildWeeklyBars(data.dailySeries), [data.dailySeries]);
  const period = describePeriod(data.startDate, data.endDate);
  const b = data.breakdowns || {};
  const byKind = data.topProductsByKind || {};

  return (
    <>
      <div className="sdash-def" role="note">
        Lo despachado a clientes de Luis Felipe: cada envío que salió (OPV, OPC y envíos directos) cuenta el día del
        despacho, por lo que se le cargó en Cuentas por cobrar. «Nos deben hoy» es el saldo de la cartera a hoy.
      </div>

      <SourceKpiRow items={items} accent={META.color} />

      <div className="sdash-row">
        <KindSummaryCard data={data} />
        <AgingCard receivables={rec} />
      </div>

      <div className="sdash-row">
        <div className="sdash-c2">
          <WeeklyBarsChart weeks={weeks} color={META.color} subtitle={`${period}, por fecha de despacho`} />
        </div>
        <section className="kfin-card sdash-c1" aria-label="Composición del dinero">
          <header className="kfin-card-head">
            <div>
              <h5 className="kfin-card-title">Composición del dinero</h5>
              <div className="kfin-card-sub">Lo cargado en los despachos del periodo</div>
            </div>
          </header>
          <CompositionBar segments={composition} column />
          <h6 className="sdash-subhead">Cartera</h6>
          <CompositionBar segments={orderTypes} column />
          <h6 className="sdash-subhead">Estado de pago</h6>
          <BreakdownList rows={b.byStatus} metric="amount" countLabel="doc." colorFor={(r) => statusColor(r.label)} />
        </section>
      </div>

      <div className="sdash-row">
        <ProductRankingCard
          className="sdash-c3"
          title="Más vendidos OPV"
          rows={byKind.OPV}
          showCode
          color={ORDER_TYPE_PALETTE.OPV.color}
          footnote="Unidades despachadas en OPV y envíos directos OPV."
        />
        <ProductRankingCard
          className="sdash-c3"
          title="Más vendidos OPC"
          rows={byKind.OPC}
          showCode
          color={ORDER_TYPE_PALETTE.OPC.color}
          footnote="Unidades despachadas en OPC (marcas y cinchos)."
        />
        <section className="kfin-card sdash-c3" aria-label="Clientes que más compran">
          <header className="kfin-card-head">
            <div>
              <h5 className="kfin-card-title">Clientes que más compran</h5>
              <div className="kfin-card-sub">Despachado en el periodo</div>
            </div>
          </header>
          <BreakdownList rows={b.byCustomer} color={META.color} metric="amount" countLabel="despachos" />
        </section>
      </div>

      <VendorCustomersTable rows={data.customers} />

      <RecentSalesTable
        title="Últimos despachos"
        subtitle="Los más recientes del periodo, con lo que falta cobrar de cada uno"
        columns={RECENT_COLUMNS}
        keyPrefix="vendedor"
        rows={data.recentSales}
        headerLink={{ to: totalSalesLink(META.totalSalesChannel, startDate, endDate), label: "Ver todos los despachos" }}
        link={{ to: RECEIVABLES_LINK, label: "Abrir Cuentas por cobrar LF" }}
      />
    </>
  );
}

const isEmptyVendor = (d) =>
  !(Number(d?.kpis?.salesCount) > 0) && !(Number(d?.kpis?.totalAmount) > 0) && !(Number(d?.receivables?.balanceDue) > 0);

export default function VendorTab({ startDate, endDate, refreshToken }) {
  const query = useSalesQuery(getSalesVendor, { startDate, endDate, refreshToken });
  return (
    <SalesAsyncBoundary
      query={query}
      isEmpty={isEmptyVendor}
      emptyText="No hay despachos ni saldos de Luis Felipe en este periodo. Prueba con otro rango de fechas."
    >
      {(data) => <VendorBody data={data} startDate={startDate} endDate={endDate} />}
    </SalesAsyncBoundary>
  );
}
