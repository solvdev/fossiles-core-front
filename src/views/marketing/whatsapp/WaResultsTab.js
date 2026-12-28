import React, { useCallback, useEffect, useRef, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { formatWaDate, formatWaPhone, getWaResults } from "services/whatsappService";
import { showError } from "utils/notificationHelper";
import WaBuyersProfile from "./WaBuyersProfile";

const num = (v) => Number(v || 0).toLocaleString("es-GT");
const q = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usd = (v) => (v === null || v === undefined ? "—" : `US$ ${Number(v).toFixed(Number(v) < 1 ? 4 : 2)}`);
const ratio = (part, whole) => (Number(whole) > 0 ? (Number(part || 0) * 100) / Number(whole) : null);
/** Porcentaje para leer: con un decimal cuando es menor que 10, para que 0.7 % no se vea como 1 %. */
const pct = (part, whole) => {
  const r = ratio(part, whole);
  if (r === null) return "—";
  return `${r > 0 && r < 10 ? r.toFixed(1) : Math.round(r)} %`;
};
/** Parte de un total, de 0 a 100, para el ancho de las barras. */
const share = (part, whole) => Math.max(0, Math.min(100, ratio(part, whole) || 0));
/** Con menos de 30 personas un porcentaje se mueve mucho con una sola compra. */
const SMALL = 30;
const isSmall = (n) => Number(n || 0) > 0 && Number(n) < SMALL;

const iso = (d) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
const dayLabel = (v) => {
  const [, m, d] = String(v).slice(0, 10).split("-");
  return `${d}/${m}`;
};

/** Rangos rápidos de fechas. */
const PRESETS = [
  { key: "7", label: "7 días" },
  { key: "30", label: "30 días" },
  { key: "month", label: "Este mes" },
  { key: "90", label: "90 días" },
];
const rangeFor = (key) => {
  const now = new Date();
  const back = (n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n);
  const from = key === "month" ? new Date(now.getFullYear(), now.getMonth(), 1) : back(Number(key) - 1);
  return { from: iso(from), to: iso(now) };
};

/** Qué es cada tipo de mensaje. */
const PURPOSE = {
  FACTURA: { label: "Factura + garantía", hint: "Compró en kiosco y recibió su factura: ¿volvió a comprar otro día?" },
  REMARKETING: { label: "Oferta «combina con»", hint: "Oferta automática días después de la compra." },
  CAMPANA: { label: "Campañas", hint: "Mensajes masivos por etiquetas." },
  CHATBOT: { label: "Chatbot", hint: "El bot le contestó." },
  MANUAL: { label: "Asesores (sistema)", hint: "Un asesor le escribió desde esta pantalla." },
  ASESORA_APP: { label: "Asesores (app)", hint: "Un asesor le escribió desde la app de WhatsApp Business." },
};
const ORDER = ["FACTURA", "REMARKETING", "CAMPANA", "CHATBOT", "MANUAL", "ASESORA_APP"];
const CODE_SOURCE = { REMARKETING: "Oferta «combina con»", CAMPANA: "Campaña", FACTURA: "Solo la factura" };
const CHAT_ORIGIN = {
  REMARKETING: "Contestó a una oferta", CAMPANA: "Contestó a una campaña", CUMPLE: "Contestó a su felicitación de cumpleaños",
  NINGUNO: "Escribió por su cuenta",
};
const AI_PURPOSE = { BOT: "Respuestas a clientes", PRUEBA: "Probador y pruebas", JUEZ: "Revisión de pruebas", CORRECCION: "Corrección de precios" };

/** Cuántos, qué parte del total y la barra. */
function Rate({ value, whole, tone }) {
  return (
    <div className="wa-res-rate">
      <div className="top">
        <b>{num(value)}</b>
        <span>{pct(value, whole)}</span>
      </div>
      <div className="wa-res-bar"><span className={tone} style={{ width: `${share(value, whole)}%` }} /></div>
    </div>
  );
}

/** Monto con una barra comparada contra el mayor de la tabla. */
function Amount({ value, max }) {
  return (
    <div className="wa-res-rate">
      <div className="top end"><b>{q(value)}</b></div>
      <div className="wa-res-bar"><span className="ok" style={{ width: `${share(value, max)}%` }} /></div>
    </div>
  );
}

/** Las ventas del chat con los nombres de campo que dibuja BarList. */
const chatRows = (rows) => (rows || []).map((r) => ({ ...r, sales_amount: r.amount, used: r.sales, discount_amount: r.discount }));

/** Lista corta con barras (códigos por origen y por kiosco, ventas del chat). */
function BarList({ title, rows, labelOf, unit = "usos" }) {
  const max = Math.max(0, ...rows.map((r) => Number(r.sales_amount || 0)));
  return (
    <div className="wa-res-list">
      <div className="wa-res-list-title">{title}</div>
      {rows.map((r) => (
        <div className="wa-res-list-row" key={labelOf(r)}>
          <div className="top">
            <span>{labelOf(r)}</span>
            <b>{q(r.sales_amount)}</b>
          </div>
          <div className="wa-res-bar"><span className="ok" style={{ width: `${share(r.sales_amount, max)}%` }} /></div>
          <div className="sub">{num(r.used)} {unit} · descuento {q(r.discount_amount)}</div>
        </div>
      ))}
    </div>
  );
}

/** Barras por día. El detalle de cada día va en el título de la barra y en el resumen para lector de pantalla. */
function DayBars({ title, rows, valueOf, format, tone, summary }) {
  const max = Math.max(0, ...rows.map((r) => Number(valueOf(r) || 0)));
  return (
    <div className="wa-res-chart">
      <div className="head">
        <span className="t">{title}</span>
        <span className="s">{summary}</span>
      </div>
      <div className="bars" role="img" aria-label={`${title}: ${summary}`}>
        {rows.map((r) => (
          <span key={String(r.day)} className="col" title={`${dayLabel(r.day)}: ${format(valueOf(r))}`}>
            <i className={tone} style={{ height: `${max > 0 ? Math.max(Number(valueOf(r)) > 0 ? 4 : 0, share(valueOf(r), max)) : 0}%` }} />
          </span>
        ))}
      </div>
      {rows.length > 0 && (
        <div className="axis"><span>{dayLabel(rows[0].day)}</span><span>{dayLabel(rows[rows.length - 1].day)}</span></div>
      )}
    </div>
  );
}

/** Título de cada bloque: la pregunta que responde. */
function Section({ n, title, hint }) {
  return (
    <div className="wa-res-section">
      <span className="n">{n}</span>
      <div>
        <h2>{title}</h2>
        <div className="wa-hint">{hint}</div>
      </div>
    </div>
  );
}

/**
 * Resultados, en tres preguntas: ¿está saliendo bien el envío?, ¿está trayendo ventas? y ¿qué funciona mejor?
 * Más una cuarta, aparte, sobre quién compra en los kioscos (WaBuyersProfile).
 * Una compra cuenta si el mismo celular compró dentro de N días después del mensaje (la que sigue a una factura, desde
 * el día siguiente). El porcentaje de recompra se mide solo sobre mensajes que ya cumplieron esos N días.
 */
function WaResultsTab() {
  const [filters, setFilters] = useState({ ...rangeFor("30"), days: "", includeTest: false });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState(null);
  const [salesFilter, setSalesFilter] = useState("ALL");

  const lastDays = useRef("");
  const load = useCallback(async (f) => {
    lastDays.current = String(f.days || "");
    setLoading(true);
    try {
      setData(await getWaResults({ ...f, includeTest: f.includeTest ? "true" : undefined }));
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const initialFilters = useRef(filters);
  useEffect(() => {
    load(initialFilters.current);
  }, [load]);

  /** Todos los filtros aplican al cambiar, igual que los rangos rápidos. */
  const apply = (patch) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    if (next.from && next.to) load(next);
  };
  /** Los días se aplican al salir del campo o con Enter, y solo si cambiaron. */
  const applyDays = () => {
    if (String(filters.days || "") !== lastDays.current) load(filters);
  };
  const activePreset = PRESETS.find((p) => {
    const r = rangeFor(p.key);
    return r.from === filters.from && r.to === filters.to;
  })?.key;

  if (data && data.tablesReady === false) {
    return <div className="wa-banner warn">Falta correr el script 01 de WhatsApp en la base de datos.</div>;
  }

  const t = data?.totals || {};
  const prev = data?.previous || null;
  const base = data?.baseline || null;
  const health = data?.health || null;
  const coverage = data?.coverage || null;
  const daily = data?.daily || [];
  const days = data?.days;

  const funnel = ORDER.map((p) => (data?.funnel || []).find((r) => r.purpose === p)).filter(Boolean);
  const funnelMax = Math.max(0, ...funnel.map((r) => Number(r.amount || 0)));
  const current = funnel.find((r) => r.purpose === sel) || funnel[0] || null;
  const campaigns = data?.campaigns || [];
  const campaignMax = Math.max(0, ...campaigns.map((c) => Number(c.amount || 0)));
  const allSales = data?.recentSales || [];
  const sales = salesFilter === "ALL" ? allSales : allSales.filter((s) => String(s.purposes || "").split(",").includes(salesFilter));
  const pickType = (purpose) => {
    setSel(purpose);
    setSalesFilter(purpose);
  };

  const bot = data?.botOrders || {};
  const ai = data?.ai || {};
  const aiT = ai.totals || {};
  const codes = data?.codes || {};
  const ct = codes.totals || {};
  const chat = data?.chatSales || {};
  const chatT = chat.totals || {};
  const showBot = ai.ready !== false && (Number(aiT.calls) > 0 || Number(bot.created) > 0 || Number(bot.pending) > 0);
  const showCodes = codes.ready !== false && (Number(ct.issued) > 0 || Number(ct.used) > 0);

  // Bloque 1: cobertura y salud
  const kiosks = coverage?.byKiosk || [];
  const cashiers = coverage?.byCashier || [];
  const covSales = kiosks.reduce((a, k) => a + Number(k.sales || 0), 0);
  const covPhone = kiosks.reduce((a, k) => a + Number(k.with_phone || 0), 0);
  const covRate = ratio(covPhone, covSales);

  // Bloque 2: recompra sobre mensajes ya madurados, contra «antes de WhatsApp»
  const hasMatured = Number(t.matured_reached) > 0;
  const hasSales = Number(t.sales) > 0;
  const ticket = hasSales ? Number(t.amount || 0) / Number(t.sales) : null;
  const splitTotal = Number(t.kiosk_amount || 0) + Number(t.online_amount || 0);
  const baseRate = base ? ratio(base.repeat_buyers, base.customers) : null;
  const nowRate = ratio(t.matured_buyers, t.matured_reached);
  const prevAmount = prev ? Number(prev.amount || 0) : null;
  const delta = prevAmount !== null && prevAmount > 0 ? ((Number(t.amount || 0) - prevAmount) * 100) / prevAmount : null;
  const cost = health && health.pricesSet ? Number(health.cost_usd || 0) : null;
  const perUsd = cost !== null && cost > 0 ? Number(t.amount || 0) / cost : null;

  let verdict = null;
  if (data) {
    if (Number(t.reached) === 0) {
      verdict = { tone: "", text: "No salieron mensajes en estas fechas." };
    } else if (!hasMatured && data.totals && "matured_reached" in data.totals) {
      verdict = {
        tone: "warn",
        text: `Todavía es pronto para medir ventas: ningún mensaje de este periodo ha cumplido ${days} días. Por ahora revisa que el envío esté saliendo bien.`,
      };
    } else if (hasMatured) {
      verdict = {
        tone: "ok",
        text: `${pct(t.matured_buyers, t.matured_reached)} de los clientes con mensaje volvió a comprar dentro de ${days} días`
          + (baseRate !== null ? `; antes de WhatsApp era ${pct(base.repeat_buyers, base.customers)}.` : "."),
      };
    }
  }

  const steps = current ? [
    { key: "reached", label: "Recibieron", note: "clientes con mensaje enviado", value: current.reached, tone: "s1" },
    ...(current.delivered !== undefined ? [{ key: "delivered", label: "Entregados", note: "llegó al teléfono", value: current.delivered, tone: "s2" }] : []),
    { key: "read", label: "Leyeron", note: "abrieron el mensaje", value: current.read, tone: "s3" },
    { key: "buyers", label: "Compraron", note: `dentro de ${days} días`, value: current.buyers, tone: "s4" },
  ] : [];

  return (
    <div className="wa-res">
      <div className="wa-card wa-res-toolbar">
        <div>
          <div className="wa-label">Periodo</div>
          <div className="wa-chips" role="group" aria-label="Rangos rápidos">
            {PRESETS.map((p) => (
              <button key={p.key} type="button" className={`wa-chip round ${activePreset === p.key ? "is-on" : ""}`}
                onClick={() => apply(rangeFor(p.key))} disabled={loading} aria-pressed={activePreset === p.key}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="wa-row">
          <div>
            <label htmlFor="wa-r-from" className="wa-label d-block">Desde</label>
            <Input id="wa-r-from" type="date" value={filters.from} max={filters.to} onChange={(e) => apply({ from: e.target.value })} />
          </div>
          <div>
            <label htmlFor="wa-r-to" className="wa-label d-block">Hasta</label>
            <Input id="wa-r-to" type="date" value={filters.to} min={filters.from} onChange={(e) => apply({ to: e.target.value })} />
          </div>
          {loading && <span className="wa-res-check"><Spinner size="sm" /></span>}
        </div>
        <details className="wa-res-adv">
          <summary>Ajustes del cálculo</summary>
          <div className="wa-row">
            <div>
              <label htmlFor="wa-r-days" className="wa-label d-block">Días para contar la compra</label>
              <Input id="wa-r-days" type="number" min={1} max={90} value={filters.days} style={{ width: 120 }}
                placeholder={days ? String(days) : "14"}
                onChange={(e) => setFilters((f) => ({ ...f, days: e.target.value }))}
                onBlur={applyDays}
                onKeyDown={(e) => { if (e.key === "Enter") applyDays(); }} />
            </div>
            <label className="wa-res-check">
              <input type="checkbox" checked={filters.includeTest} onChange={(e) => apply({ includeTest: e.target.checked })} />
              <span>Incluir pruebas</span>
            </label>
          </div>
        </details>
      </div>

      {!data ? (
        <div className="wa-empty"><Spinner size="sm" /></div>
      ) : (
        <div className={loading ? "wa-res-body is-loading" : "wa-res-body"}>
          {verdict && <div className={`wa-banner wa-res-verdict ${verdict.tone}`}>{verdict.text}</div>}

          {(health || coverage) && (
            <>
              <Section n="1" title="¿Está saliendo bien el envío?"
                hint="Sin celular en la venta no sale ningún mensaje: es lo primero que hay que cuidar en caja." />
              <div className="wa-kpis">
                {coverage && (
                  <div className="wa-kpi">
                    <div className="k">Ventas de kiosco con celular</div>
                    <div className={`v ${covRate !== null && covRate < 70 ? "bad" : ""}`}>{pct(covPhone, covSales)}</div>
                    <div className="wa-res-bar"><span className="ok" style={{ width: `${share(covPhone, covSales)}%` }} /></div>
                    <div className="s">{num(covPhone)} de {num(covSales)} ventas · {num(covSales - covPhone)} sin mensaje posible</div>
                  </div>
                )}
                {health && (
                  <>
                    <div className="wa-kpi">
                      <div className="k">Mensajes enviados</div>
                      <div className="v">{num(health.sent)}</div>
                      <div className="s">{Number(health.queued) > 0 ? `${num(health.queued)} más en cola` : "factura, ofertas y campañas"}</div>
                    </div>
                    <div className="wa-kpi">
                      <div className="k">Entregados</div>
                      <div className="v">{pct(health.delivered, health.sent)}</div>
                      <div className="s">{num(health.delivered)} de {num(health.sent)}</div>
                    </div>
                    <div className="wa-kpi">
                      <div className="k">Leídos</div>
                      <div className="v">{pct(health.read, health.sent)}</div>
                      <div className="s">{num(health.read)} de {num(health.sent)}</div>
                    </div>
                    <div className="wa-kpi">
                      <div className="k">Fallidos</div>
                      <div className={`v ${Number(health.failed) > 0 ? "bad" : ""}`}>{num(health.failed)}</div>
                      <div className="s">{(health.errors || [])[0] ? (health.errors || [])[0].error : "ninguno en el periodo"}</div>
                    </div>
                    <div className="wa-kpi">
                      <div className="k">Bajas y bloqueos</div>
                      <div className={`v ${Number(health.opt_outs) > 0 ? "bad" : ""}`}>{num(Number(health.opt_outs || 0) + Number(health.blocked || 0))}</div>
                      <div className="s">{num(health.opt_outs)} pidieron no recibir · {num(health.blocked)} bloqueados</div>
                    </div>
                  </>
                )}
              </div>

              {coverage && kiosks.length > 0 && (
                <div className="wa-split">
                  <div className="half">
                    <div className="wa-card flush">
                      <div className="wa-card-head">
                        <div>
                          <div className="wa-card-title">Celular por kiosco</div>
                          <div className="wa-hint">
                            Ventas desde el {dayLabel(coverage.from)}{coverage.allKiosks ? "" : " · solo kioscos habilitados"}.
                          </div>
                        </div>
                      </div>
                      <div className="wa-table-wrap">
                        <table className="wa-table wa-res-table">
                          <thead>
                            <tr>
                              <th>Kiosco</th>
                              <th className="num">Ventas</th>
                              <th>Con celular</th>
                              <th className="num">Facturas enviadas</th>
                            </tr>
                          </thead>
                          <tbody>
                            {kiosks.map((k) => (
                              <tr key={k.kiosk_id}>
                                <td><b>{k.kiosk}</b></td>
                                <td className="num big">{num(k.sales)}</td>
                                <td><Rate value={k.with_phone} whole={k.sales} tone="ok" /></td>
                                <td className="num">{num(k.invoices_sent)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                  <div className="half">
                    <div className="wa-card flush">
                      <div className="wa-card-head">
                        <div>
                          <div className="wa-card-title">Celular por quien cobra</div>
                          <div className="wa-hint">Para saber a quién recordarle que lo pida.</div>
                        </div>
                      </div>
                      <div className="wa-table-wrap">
                        <table className="wa-table wa-res-table">
                          <thead>
                            <tr>
                              <th>Quien cobró</th>
                              <th className="num">Ventas</th>
                              <th>Con celular</th>
                            </tr>
                          </thead>
                          <tbody>
                            {cashiers.map((c) => (
                              <tr key={`${c.cashier}-${c.kiosk}`}>
                                <td><b>{c.cashier}</b><div className="sub">{c.kiosk}</div></td>
                                <td className="num big">{num(c.sales)}</td>
                                <td><Rate value={c.with_phone} whole={c.sales} tone="ok" /></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          <Section n="2" title="¿Está trayendo ventas?"
            hint={`Compras del mismo celular dentro de ${days} días después de un mensaje. No prueba que el mensaje causó la compra: por eso se compara con lo que pasaba antes de WhatsApp.`} />
          <div className="wa-res-top">
            <div className="wa-res-hero">
              <div className="k">Compras después de un mensaje</div>
              <div className="v">{q(t.amount)}</div>
              <div className="s">
                {hasSales
                  ? `${num(t.sales)} compras · ${num(t.buyers)} clientes · ticket promedio ${q(ticket)}`
                  : "Todavía no hay compras ligadas a un mensaje en estas fechas."}
              </div>
              {prev && (
                <div className="wa-res-delta">
                  {delta !== null
                    ? `${delta >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(delta))} % contra el periodo anterior (${q(prev.amount)})`
                    : `Periodo anterior (${dayLabel(prev.from)} – ${dayLabel(prev.to)}): ${q(prev.amount)}`}
                </div>
              )}
              <div className="wa-res-split" aria-hidden="true">
                <span className="kiosk" style={{ width: `${share(t.kiosk_amount, splitTotal)}%` }} />
                <span className="online" style={{ width: `${share(t.online_amount, splitTotal)}%` }} />
              </div>
              <div className="wa-res-legend">
                <div>
                  <span className="dot kiosk" />
                  <div>
                    <div className="t">Kioscos</div>
                    <div className="n">{q(t.kiosk_amount)}</div>
                    <div className="d">{num(t.kiosk_sales)} compras · {pct(t.kiosk_amount, splitTotal)}</div>
                  </div>
                </div>
                <div>
                  <span className="dot online" />
                  <div>
                    <div className="t">Venta en línea</div>
                    <div className="n">{q(t.online_amount)}</div>
                    <div className="d">{num(t.online_sales)} compras · {pct(t.online_amount, splitTotal)}</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="wa-res-tiles">
              <div className="wa-kpi">
                <div className="k">Volvieron a comprar</div>
                <div className="v">{hasMatured ? pct(t.matured_buyers, t.matured_reached) : "—"}</div>
                <div className="wa-res-bar"><span className="ok" style={{ width: `${Math.min(100, (nowRate || 0) * 5)}%` }} /></div>
                <div className="s">
                  {hasMatured
                    ? `${num(t.matured_buyers)} de ${num(t.matured_reached)} clientes cuyo mensaje ya cumplió ${days} días`
                    : `Ningún mensaje ha cumplido ${days} días todavía`}
                  {isSmall(t.matured_reached) && <span className="wa-pill warn wa-res-small">muestra pequeña</span>}
                </div>
              </div>
              <div className="wa-kpi">
                <div className="k">Antes de WhatsApp</div>
                <div className="v">{base ? pct(base.repeat_buyers, base.customers) : "—"}</div>
                <div className="wa-res-bar"><span style={{ width: `${Math.min(100, (baseRate || 0) * 5)}%` }} /></div>
                <div className="s">
                  {base && Number(base.customers) > 0
                    ? `${num(base.repeat_buyers)} de ${num(base.customers)} clientes con celular volvían en ${days} días (6 meses antes del primer envío)`
                    : "Sin ventas con celular antes del primer envío"}
                </div>
              </div>
              <div className="wa-kpi">
                <div className="k">Clientes con mensaje</div>
                <div className="v">{num(t.reached)}</div>
                <div className="s">
                  {prev ? `${num(prev.reached)} en el periodo anterior` : "en el periodo elegido"}
                </div>
              </div>
              <div className="wa-kpi">
                <div className="k">Costo de los mensajes</div>
                <div className="v">{cost !== null ? usd(cost) : "—"}</div>
                <div className="s">
                  {cost === null
                    ? "Falta el precio por mensaje en Configuración"
                    : perUsd !== null ? `${q(perUsd)} en compras por cada US$ 1` : "Estimado de lo que cobra Meta"}
                </div>
              </div>
            </div>
          </div>

          {daily.length > 1 && (
            <div className="wa-card wa-res-charts">
              <DayBars title="Mensajes enviados por día" rows={daily} valueOf={(r) => r.messages} format={num} tone="read"
                summary={`${num(daily.reduce((a, r) => a + Number(r.messages || 0), 0))} en el periodo`} />
              <DayBars title="Compras ligadas por día" rows={daily} valueOf={(r) => r.amount} format={q} tone="ok"
                summary={q(daily.reduce((a, r) => a + Number(r.amount || 0), 0))} />
            </div>
          )}

          <Section n="3" title="¿Qué funciona mejor?"
            hint="Elige un tipo de mensaje para ver su embudo y sus compras. Una compra puede contar en dos tipos; el total de arriba no la repite." />
          <div className="wa-split">
            <div className="main">
              <div className="wa-card">
                <div className="wa-card-head">
                  <div>
                    <div className="wa-card-title">Embudo</div>
                    <div className="wa-hint">{current ? PURPOSE[current.purpose]?.hint : "No salieron mensajes en estas fechas."}</div>
                  </div>
                  <div className="wa-chips" role="group" aria-label="Tipo de mensaje">
                    {funnel.map((r) => (
                      <button key={r.purpose} type="button" aria-pressed={current?.purpose === r.purpose}
                        className={`wa-chip round accent ${current?.purpose === r.purpose ? "is-on" : ""}`}
                        onClick={() => pickType(r.purpose)}>
                        {PURPOSE[r.purpose]?.label || r.purpose}
                      </button>
                    ))}
                  </div>
                </div>
                {current && (
                  <>
                    <div className="wa-res-funnel">
                      {steps.map((s) => (
                        <div className="step" key={s.key}>
                          <div className="lbl"><b>{s.label}</b><span>{s.note}</span></div>
                          <div className="track"><span className={s.tone} style={{ width: `${Math.max(Number(s.value) > 0 ? 2 : 0, share(s.value, current.reached))}%` }} /></div>
                          <div className="val"><b>{num(s.value)}</b><span>{pct(s.value, current.reached)}</span></div>
                        </div>
                      ))}
                    </div>
                    <div className="wa-res-funnel-foot">
                      <div><div className="k">Compras ligadas</div><div className="v">{num(current.sales)}</div></div>
                      <div><div className="k">Monto</div><div className="v ok">{q(current.amount)}</div></div>
                      <div><div className="k">Respondieron el mensaje</div><div className="v">{num(current.replied)} <small>{pct(current.replied, current.reached)}</small></div></div>
                      {isSmall(current.reached) && <span className="wa-pill warn">muestra pequeña: menos de {SMALL} clientes</span>}
                    </div>
                  </>
                )}
              </div>
            </div>
            <div className="side">
              <div className="wa-card">
                <div className="wa-card-head"><div className="wa-card-title">Qué trae más compras</div></div>
                {funnel.length === 0 && <div className="wa-help">Sin mensajes en estas fechas.</div>}
                {funnel.map((r) => (
                  <button type="button" key={r.purpose} className={`wa-res-rank ${current?.purpose === r.purpose ? "is-on" : ""}`}
                    onClick={() => pickType(r.purpose)}>
                    <span className="top"><span>{PURPOSE[r.purpose]?.label || r.purpose}</span><b>{q(r.amount)}</b></span>
                    <span className="wa-res-bar"><span className="ok" style={{ width: `${share(r.amount, funnelMax)}%` }} /></span>
                    <span className="sub">
                      {num(r.sales)} compras · {pct(r.buyers, r.reached)} compró{isSmall(r.reached) ? ` · solo ${num(r.reached)} clientes` : ""}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {campaigns.length > 0 && (
            <div className="wa-card flush">
              <div className="wa-card-head"><div className="wa-card-title">Campañas</div></div>
              <div className="wa-table-wrap">
                <table className="wa-table wa-res-table">
                  <thead>
                    <tr>
                      <th>Campaña</th>
                      <th className="num">Recibieron</th>
                      <th>Leyeron</th>
                      <th>Compraron</th>
                      <th className="num">Compras</th>
                      <th className="num">Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaigns.map((c) => (
                      <tr key={c.campaign_id}>
                        <td>
                          <b>{c.name}</b>
                          {c.launched_at && <div className="sub">{formatWaDate(c.launched_at)}</div>}
                          {isSmall(c.reached) && <div><span className="wa-pill warn">muestra pequeña</span></div>}
                        </td>
                        <td className="num big">{num(c.reached)}</td>
                        <td><Rate value={c.read} whole={c.reached} tone="read" /></td>
                        <td><Rate value={c.buyers} whole={c.reached} tone="ok" /></td>
                        <td className="num">{num(c.sales)}</td>
                        <td className="amount"><Amount value={c.amount} max={campaignMax} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="wa-card flush">
            <div className="wa-card-head">
              <div>
                <div className="wa-card-title">Compras ligadas a un mensaje</div>
                <div className="wa-hint">Las últimas 60, para revisar una por una.</div>
              </div>
              <div className="wa-chips" role="group" aria-label="Filtrar compras por tipo de mensaje">
                <button type="button" className={`wa-chip round ${salesFilter === "ALL" ? "is-on" : ""}`}
                  aria-pressed={salesFilter === "ALL"} onClick={() => setSalesFilter("ALL")}>
                  Todas<span className="n">{num(allSales.length)}</span>
                </button>
                {funnel.filter((r) => Number(r.sales) > 0).map((r) => (
                  <button key={r.purpose} type="button" className={`wa-chip round ${salesFilter === r.purpose ? "is-on" : ""}`}
                    aria-pressed={salesFilter === r.purpose} onClick={() => setSalesFilter(r.purpose)}>
                    {PURPOSE[r.purpose]?.label || r.purpose}
                  </button>
                ))}
              </div>
            </div>
            <div className="wa-table-wrap">
              <table className="wa-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Cliente</th>
                    <th>Venta</th>
                    <th>Después de</th>
                    <th className="num">Días</th>
                    <th className="num">Monto</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.length === 0 && (
                    <tr>
                      <td colSpan={6} className="empty">
                        {allSales.length === 0 ? "Todavía no hay compras ligadas a un mensaje." : "Ninguna de las últimas compras viene de este tipo de mensaje."}
                      </td>
                    </tr>
                  )}
                  {sales.map((s) => (
                    <tr key={`${s.channel}-${s.sale_id}`}>
                      <td>{formatWaDate(s.at)}</td>
                      <td>{s.name || "Sin nombre"}<div className="sub">{formatWaPhone(s.phone)}</div></td>
                      <td>
                        <span className={`wa-pill ${s.channel === "KIOSCO" ? "ok" : "info"}`}>{s.channel === "KIOSCO" ? "Kiosco" : "En línea"}</span>
                        <div className="sub">#{s.sale_ref}</div>
                      </td>
                      <td>
                        <div className="wa-tags">
                          {String(s.purposes || "").split(",").filter(Boolean).map((p) => (
                            <span className="wa-tag" key={p}>{PURPOSE[p]?.label || p}</span>
                          ))}
                        </div>
                      </td>
                      <td className="num">{Number(s.days_after || 0).toFixed(1)}</td>
                      <td className="num"><b>{q(s.amount)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {Number(chatT.sales) > 0 && (
            <div className="wa-card flush">
              <div className="wa-card-head">
                <div>
                  <div className="wa-card-title">Ventas cerradas desde el chat</div>
                  <div className="wa-hint">Las que registró un asesor en Conversaciones, según el mensaje que el cliente estaba contestando.</div>
                </div>
              </div>
              <div className="wa-res-stats">
                <div><div className="k">Ventas</div><div className="v">{num(chatT.sales)}</div></div>
                <div><div className="k">Vendido</div><div className="v">{q(chatT.amount)}</div></div>
                <div>
                  <div className="k">Con código de cliente</div>
                  <div className="v">{num(chatT.with_code)}</div>
                  <div className="s">{pct(chatT.with_code, chatT.sales)} de las ventas</div>
                </div>
                <div><div className="k">Descuento por código</div><div className="v">{q(chatT.discount)}</div></div>
              </div>
              <div className="wa-res-lists">
                <BarList title="Qué lo trajo" rows={chatRows(chat.byOrigin)} labelOf={(r) => CHAT_ORIGIN[r.origin] || r.origin} unit="ventas" />
                <BarList title="Quién la cerró" rows={chatRows(chat.byAdvisor)} labelOf={(r) => r.advisor} unit="ventas" />
              </div>
            </div>
          )}

          {showCodes && (
            <div className="wa-card flush">
              <div className="wa-card-head">
                <div>
                  <div className="wa-card-title">Códigos de cliente</div>
                  <div className="wa-hint">El código que llega con la factura: sirve para la garantía y, si está activo, como descuento.</div>
                </div>
              </div>
              <div className="wa-res-stats">
                <div><div className="k">Emitidos</div><div className="v">{num(ct.issued)}</div></div>
                <div>
                  <div className="k">Usados</div>
                  <div className="v">{num(ct.used)}</div>
                  <div className="s">{pct(ct.used, ct.issued)} de los emitidos{Number(ct.reverted) > 0 ? ` · ${num(ct.reverted)} anulados` : ""}</div>
                </div>
                <div><div className="k">Ventas con código</div><div className="v">{q(ct.sales_amount)}</div></div>
                <div><div className="k">Descuento dado</div><div className="v">{q(ct.discount_amount)}</div></div>
              </div>
              {Number(ct.used) > 0 ? (
                <>
                  <div className="wa-res-lists">
                    {(codes.bySource || []).length > 0 && (
                      <BarList title="Qué lo trajo" rows={codes.bySource} labelOf={(r) => CODE_SOURCE[r.src] || r.src} />
                    )}
                    {(codes.byKiosk || []).length > 0 && (
                      <BarList title="Dónde se usó" rows={codes.byKiosk} labelOf={(r) => r.kiosk} />
                    )}
                  </div>
                  {(codes.recent || []).length > 0 && (
                    <div className="wa-table-wrap">
                      <table className="wa-table">
                        <thead>
                          <tr>
                            <th>Fecha</th>
                            <th>Código</th>
                            <th>Cliente</th>
                            <th>Venta</th>
                            <th className="num">Total</th>
                            <th className="num">Descuento</th>
                          </tr>
                        </thead>
                        <tbody>
                          {codes.recent.map((r) => (
                            <tr key={`${r.code}-${r.sale_number}-${r.created_at}`}>
                              <td>{formatWaDate(r.created_at)}{r.reverted_at && <div><span className="wa-pill bad">Anulada</span></div>}</td>
                              <td><span className="wa-res-code">{r.code}</span></td>
                              <td>{r.customer_name || "—"}<div className="sub">primera compra {r.original_sale}</div></td>
                              <td>{r.sale_number}</td>
                              <td className="num">{q(r.sale_total)}</td>
                              <td className="num">{q(r.discount_amount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <div className="wa-res-note">Nadie ha usado un código en estas fechas.</div>
              )}
            </div>
          )}

          <Section n="4" title="¿Quién compra en los kioscos?"
            hint="Sexo y edad de quien pagó, según lo que se anota en caja. Son todas las ventas de kiosco, hayan recibido mensaje o no." />
          <WaBuyersProfile from={filters.from} to={filters.to} includeTest={filters.includeTest} />

          {showBot && (
            <details className="wa-card flush wa-res-more">
              <summary>
                <span className="wa-card-title">Chatbot e IA</span>
                <span className="wa-hint">
                  {num(bot.created)} pedidos hechos venta ({q(bot.created_amount)}) · {num(bot.pending)} por confirmar · costo de la IA {usd(aiT.cost_usd)}
                </span>
              </summary>
              <div className="wa-table-wrap">
                <table className="wa-table">
                  <thead>
                    <tr>
                      <th>Modelo</th>
                      <th>Uso</th>
                      <th className="num">Llamadas</th>
                      <th className="num">Tokens entrada</th>
                      <th className="num">Tokens salida</th>
                      <th className="num">Costo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(ai.byModel || []).map((m) => (
                      <tr key={`${m.model}-${m.purpose}`}>
                        <td><b>{m.model}</b></td>
                        <td>
                          {AI_PURPOSE[m.purpose] || m.purpose}
                          {Number(m.failed) > 0 && <div className="sub">{num(m.failed)} fallaron</div>}
                        </td>
                        <td className="num">{num(m.calls)}</td>
                        <td className="num">{num(m.input_tokens)}</td>
                        <td className="num">{num(m.output_tokens)}</td>
                        <td className="num">{usd(m.cost_usd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {(ai.byMonth || []).length > 0 && (
                <div className="wa-table-wrap">
                  <table className="wa-table">
                    <thead>
                      <tr>
                        <th>Mes</th>
                        <th className="num">Conversaciones</th>
                        <th className="num">Respuestas del bot</th>
                        <th className="num">Tokens</th>
                        <th className="num">Costo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ai.byMonth.map((m) => (
                        <tr key={m.month}>
                          <td><b>{m.month}</b></td>
                          <td className="num">{num(m.conversations)}</td>
                          <td className="num">{num(m.replies)}</td>
                          <td className="num">{num(Number(m.input_tokens || 0) + Number(m.output_tokens || 0))}</td>
                          <td className="num">{usd(m.cost_usd)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="wa-res-note">
                {ai.pricesSet
                  ? "Costo estimado con el precio de lista del modelo (o el que pongas en Configuración > Asistente con IA). No descuenta la caché, así que la factura real suele salir un poco más baja."
                  : "Este modelo no tiene precio de lista cargado: pon los precios en Configuración > Asistente con IA para ver el costo."}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

export default WaResultsTab;
