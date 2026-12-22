import React from "react";
import { Link } from "react-router-dom";
import { getSalesStore } from "services/salesDashboardService";
import { fmtMoney } from "utils/financeFormat";
import { BlockSkeleton } from "views/kiosks/finance/reports/common";
import BreakdownList from "./BreakdownList";
import SalesAsyncBoundary from "./SalesAsyncBoundary";
import SourceKpiRow from "./SourceKpiRow";
import useSalesQuery from "./useSalesQuery";
import { describePeriod, fmtCount } from "./salesDashboardHelpers";

const COLOR = "#1f6f54";
const TONE = {
  good: { icon: "▲", label: "Va bien" },
  bad: { icon: "▼", label: "Atención" },
  warn: { icon: "●", label: "Revisar" },
  info: { icon: "•", label: "Dato" },
};

/** Variación contra el periodo anterior como decimal (0.12), o null si no hay con qué comparar. */
const growth = (now, before) => (Number(before) > 0 ? (Number(now) - Number(before)) / Number(before) : null);
const pct = (part, total) => (Number(total) > 0 ? `${((Number(part) * 100) / Number(total)).toFixed(1).replace(/\.0$/, "")}%` : "—");

function Card({ title, subtitle, className = "sdash-c3", children }) {
  return (
    <section className={`kfin-card ${className}`} aria-label={title}>
      <header className="kfin-card-head">
        <div>
          <h5 className="kfin-card-title">{title}</h5>
          {subtitle ? <div className="kfin-card-sub">{subtitle}</div> : null}
        </div>
      </header>
      {children}
    </section>
  );
}

/** Las conclusiones en palabras: lo primero que debe leer gerencia. */
function Conclusions({ lines }) {
  if (!lines?.length) return null;
  return (
    <Card title="Qué está pasando en la página" subtitle="Lo importante, en pocas palabras" className="sdash-c2">
      <ul className="sdash-ins-list">
        {lines.map((l, i) => {
          const tone = TONE[l.tone] || TONE.info;
          return (
            <li className={`sdash-ins sdash-ins--${l.tone || "info"}`} key={i}>
              <span className="sdash-ins-icon" title={tone.label} aria-label={tone.label}>{tone.icon}</span>
              <div>
                <div className="sdash-ins-text">{l.text}</div>
                {l.action ? <div className="sdash-ins-action">Qué hacer: {l.action}</div> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** El camino de la visita a la compra. Los pedidos son los de Core, que es el dato exacto. */
function Funnel({ ga, orders }) {
  const steps = [
    ["Personas que entraron", ga.totalUsers],
    ["Agregaron algo al carrito", ga.addToCarts],
    ["Llegaron a la pantalla de pago", ga.checkouts],
    ["Hicieron el pedido", orders],
  ];
  const max = Math.max(1, ...steps.map(([, v]) => Number(v) || 0));
  return (
    <Card title="De la visita a la compra" subtitle="Dónde se va quedando la gente" className="sdash-c1">
      <ul className="sdash-fun">
        {steps.map(([label, value], i) => (
          <li key={label}>
            <div className="sdash-fun-top">
              <span>{label}</span>
              <strong>{fmtCount(value)}</strong>
            </div>
            <div className="sdash-fun-track" aria-hidden="true">
              <span style={{ width: `${Math.max(2, ((Number(value) || 0) * 100) / max)}%`, background: COLOR, opacity: 1 - i * 0.18 }} />
            </div>
            {i > 0 ? <div className="sdash-fun-note">{pct(value, steps[0][1])} de los que entraron</div> : null}
          </li>
        ))}
      </ul>
      <div className="kfin-card-foot">
        Visitas y carrito vienen de Google Analytics; los pedidos, de Core. Analytics no ve a quien usa bloqueadores.
      </div>
    </Card>
  );
}

/** Qué falta para ver las visitas, dicho en pasos. */
function AnalyticsSetup({ ga }) {
  return (
    <Card title="Visitas de la página" subtitle="Todavía no está conectado Google Analytics" className="sdash-c1">
      <div className="sdash-ins-text">{ga.detail}</div>
      <ol className="sdash-setup">
        <li>
          Pon el <strong>ID de la propiedad</strong> (solo números) en{" "}
          <Link to="/admin/tienda-en-linea">Tienda en línea &gt; Ajustes y descuentos</Link>.
        </li>
        <li>
          En Google Analytics, entra a Administrar &gt; Gestión de accesos a la propiedad y agrega como <strong>Lector</strong> este
          correo: <code>{ga.serviceEmail || "(falta la llave de Google en Core)"}</code>
        </li>
        <li>En Google Cloud, enciende la «Google Analytics Data API» en el proyecto de esa llave.</li>
      </ol>
      <div className="kfin-card-foot">Mientras tanto, las ventas de la página sí salen: vienen de Core.</div>
    </Card>
  );
}

function Content({ data }) {
  const { sales, pipeline, analytics: ga } = data;
  const hasVisits = ga?.status === "OK";
  const compareNote = `vs ${describePeriod(data.previousStartDate, data.previousEndDate) || "periodo anterior"}`;
  const items = [
    { key: "revenue", label: "Vendido en la página", value: fmtMoney(sales.revenue, { decimals: 0 }), growth: growth(sales.revenue, sales.previousRevenue), note: compareNote },
    { key: "orders", label: "Pedidos", value: fmtCount(sales.orders), growth: growth(sales.orders, sales.previousOrders) },
    { key: "ticket", label: "Compra promedio", value: sales.orders > 0 ? fmtMoney(sales.avgTicket, { decimals: 0 }) : "—", growth: growth(sales.avgTicket, sales.previousAvgTicket) },
    hasVisits
      ? { key: "users", label: "Personas que entraron", value: fmtCount(ga.totalUsers), growth: growth(ga.totalUsers, ga.previousUsers) }
      : { key: "users", label: "Personas que entraron", value: "—", note: "Falta conectar Analytics" },
    hasVisits
      ? { key: "rate", label: "Compran de cada 100", value: Number(ga.totalUsers) > 0 ? ((sales.orders * 100) / ga.totalUsers).toFixed(1) : "—", note: "pedidos ÷ personas" }
      : { key: "unpaid", label: "No terminaron de pagar", value: fmtCount(pipeline.unpaid), note: fmtMoney(pipeline.unpaidAmount, { decimals: 0 }) },
  ];
  const lost = [
    { label: "Llegaron a pagar y no terminaron", count: pipeline.unpaid, amount: pipeline.unpaidAmount },
    { label: "Esperando confirmación (hoy)", count: pipeline.pending, amount: pipeline.pendingAmount },
    { label: "Descartados al confirmar", count: pipeline.discarded, amount: 0 },
    { label: "Cancelados o anulados", count: sales.cancelled, amount: 0 },
  ];
  const customers = [
    { label: "Clientes nuevos", count: sales.newCustomers },
    { label: "Ya habían comprado en línea", count: sales.returningCustomers },
  ];

  return (
    <>
      <SourceKpiRow items={items} accent={COLOR} />
      <div className="sdash-row">
        <Conclusions lines={data.insights} />
        {hasVisits ? <Funnel ga={ga} orders={sales.orders} /> : <AnalyticsSetup ga={ga || {}} />}
      </div>
      <div className="sdash-row">
        <Card title="Lo que se quedó en el camino" subtitle="Ventas que no entraron o están por entrar">
          <BreakdownList rows={lost} color="#b45309" metric="count" />
          {pipeline.unpaidNotContacted > 0 ? (
            <div className="kfin-card-foot">
              Falta escribirle a {fmtCount(pipeline.unpaidNotContacted)}. <Link to="/admin/tienda-en-linea">Abrir Sin terminar</Link>
            </div>
          ) : null}
        </Card>
        <Card title="Lo más vendido en la página" subtitle="Por unidades">
          <BreakdownList rows={data.topProducts} color={COLOR} metric="count" />
        </Card>
        <Card title="Cómo pagan" subtitle="Pedidos de la página">
          <BreakdownList rows={data.payment} color={COLOR} metric="share" />
        </Card>
        <Card title="Clientes" subtitle="Nuevos contra los que vuelven">
          <BreakdownList rows={customers} color={COLOR} metric="count" />
        </Card>
      </div>
      {hasVisits ? (
        <div className="sdash-row">
          <Card title="De dónde llega la gente" subtitle="Visitas por origen">
            <BreakdownList rows={ga.channels} color={COLOR} metric="share" />
          </Card>
          <Card title="Desde qué entran" subtitle="Teléfono o computadora">
            <BreakdownList rows={ga.devices} color={COLOR} metric="share" />
          </Card>
          <Card title="Lo más visto" subtitle="Páginas con más vistas" className="sdash-c1">
            <BreakdownList rows={ga.pages} color={COLOR} metric="count" />
          </Card>
        </div>
      ) : null}
    </>
  );
}

/**
 * Análisis de la página web (fossilescorp.com) dentro de la pestaña Online: ventas de Core, visitas de Google
 * Analytics y conclusiones en palabras simples. Consulta su propio endpoint, así que no depende del resto de la pestaña.
 */
export default function StoreInsightsSection({ startDate, endDate, refreshToken }) {
  const query = useSalesQuery(getSalesStore, { startDate, endDate, refreshToken });
  return (
    <section className="sdash-store" aria-label="Página web">
      <h4 className="sdash-store-title">Página web · fossilescorp.com</h4>
      <div className="sdash-store-sub">
        Solo los pedidos que entraron por la página. {describePeriod(startDate, endDate)}
      </div>
      <SalesAsyncBoundary query={query} skeleton={<BlockSkeleton height={260} />}>
        {(data) => (
          <div className={query.loading ? "kfin-refetching" : ""} aria-busy={query.loading}>
            <Content data={data} />
          </div>
        )}
      </SalesAsyncBoundary>
    </section>
  );
}
