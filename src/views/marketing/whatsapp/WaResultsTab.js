import React, { useCallback, useEffect, useRef, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { formatWaDate, formatWaPhone, getWaResults } from "services/whatsappService";
import { showError } from "utils/notificationHelper";

const num = (v) => Number(v || 0).toLocaleString("es-GT");
const q = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usd = (v) => (v === null || v === undefined ? "—" : `US$ ${Number(v).toFixed(Number(v) < 1 ? 4 : 2)}`);
const pct = (part, whole) => (Number(whole) > 0 ? `${Math.round((Number(part) * 100) / Number(whole))} %` : "—");
/** Parte de un total, de 0 a 100, para el ancho de las barras. */
const share = (part, whole) => (Number(whole) > 0 ? Math.max(0, Math.min(100, (Number(part || 0) * 100) / Number(whole))) : 0);

const iso = (d) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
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

/** Qué es cada tipo de mensaje en el embudo. */
const PURPOSE = {
  FACTURA: { label: "Factura + garantía", hint: "Compró en kiosco y recibió su factura: ¿volvió a comprar?" },
  REMARKETING: { label: "Oferta «combina con»", hint: "Oferta automática días después de la compra." },
  CAMPANA: { label: "Campañas", hint: "Mensajes masivos por etiquetas." },
  CHATBOT: { label: "Chatbot", hint: "El bot le contestó." },
  MANUAL: { label: "Asesores (sistema)", hint: "Un asesor le escribió desde esta pantalla." },
  ASESORA_APP: { label: "Asesores (app)", hint: "Un asesor le escribió desde la app de WhatsApp Business." },
};
const ORDER = ["FACTURA", "REMARKETING", "CAMPANA", "CHATBOT", "MANUAL", "ASESORA_APP"];
const CODE_SOURCE = { REMARKETING: "Oferta «combina con»", CAMPANA: "Campaña", FACTURA: "Solo la factura" };
const AI_PURPOSE = { BOT: "Respuestas a clientes", PRUEBA: "Probador y pruebas", JUEZ: "Revisión de pruebas", CORRECCION: "Corrección de precios" };
const AI_VIEWS = [
  { key: "model", label: "Por modelo" },
  { key: "month", label: "Por mes" },
  { key: "day", label: "Por día" },
];

/** Una etapa del embudo: cuántos, qué parte de los que recibieron y la barra. */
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
function Amount({ value, max, sub }) {
  return (
    <div className="wa-res-rate">
      <div className="top end"><b>{q(value)}</b></div>
      <div className="wa-res-bar"><span className="ok" style={{ width: `${share(value, max)}%` }} /></div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

/** Lista corta con barras (códigos por origen y por kiosco). */
function BarList({ title, rows, labelOf }) {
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
          <div className="sub">{num(r.used)} usos · descuento {q(r.discount_amount)}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * Resultados: cuánto vende lo que sale por WhatsApp (embudo enviados → leídos → respondieron → compraron) y cuánto
 * cuesta la IA. Una venta cuenta si el mismo celular compró dentro de N días después del mensaje.
 */
function WaResultsTab() {
  const [filters, setFilters] = useState({ ...rangeFor("30"), days: "", includeTest: false });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [aiView, setAiView] = useState("model");

  const load = useCallback(async (f) => {
    setLoading(true);
    try {
      setData(await getWaResults({ ...f, includeTest: f.includeTest ? "true" : undefined }));
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Solo al abrir carga sola (con los filtros iniciales); después, con «Ver» o con un rango rápido.
  const initialFilters = useRef(filters);
  useEffect(() => {
    load(initialFilters.current);
  }, [load]);

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const applyPreset = (key) => {
    const next = { ...filters, ...rangeFor(key) };
    setFilters(next);
    load(next);
  };
  const activePreset = PRESETS.find((p) => {
    const r = rangeFor(p.key);
    return r.from === filters.from && r.to === filters.to;
  })?.key;

  if (data && data.tablesReady === false) {
    return <div className="wa-banner warn">Falta correr el script 01 de WhatsApp en la base de datos.</div>;
  }

  const t = data?.totals || {};
  const funnel = ORDER.map((p) => (data?.funnel || []).find((r) => r.purpose === p)).filter(Boolean);
  const funnelMax = Math.max(0, ...funnel.map((r) => Number(r.amount || 0)));
  const campaigns = data?.campaigns || [];
  const campaignMax = Math.max(0, ...campaigns.map((c) => Number(c.amount || 0)));
  const recentSales = data?.recentSales || [];
  const bot = data?.botOrders || {};
  const ai = data?.ai || {};
  const codes = data?.codes || {};
  const ct = codes.totals || {};
  const aiT = ai.totals || {};
  const perConversation = aiT.bot_cost_usd !== null && aiT.bot_cost_usd !== undefined && Number(aiT.conversations) > 0
    ? Number(aiT.bot_cost_usd) / Number(aiT.conversations)
    : null;
  const hasSales = Number(t.sales) > 0;
  const ticket = hasSales ? Number(t.amount || 0) / Number(t.sales) : null;
  const splitTotal = Number(t.kiosk_amount || 0) + Number(t.online_amount || 0);
  const codeUsed = Number(ct.used) > 0;
  const aiRows = aiView === "model" ? ai.byModel || [] : aiView === "month" ? ai.byMonth || [] : ai.byDay || [];
  const aiMax = Math.max(0, ...aiRows.map((r) => Number(r.cost_usd || 0)));

  return (
    <div className="wa-res">
      <div className="wa-card wa-res-toolbar">
        <div>
          <div className="wa-label">Periodo</div>
          <div className="wa-chips" role="group" aria-label="Rangos rápidos">
            {PRESETS.map((p) => (
              <button key={p.key} type="button" className={`wa-chip round ${activePreset === p.key ? "is-on" : ""}`}
                onClick={() => applyPreset(p.key)} disabled={loading} aria-pressed={activePreset === p.key}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="wa-row">
          <div>
            <label htmlFor="wa-r-from" className="wa-label d-block">Desde</label>
            <Input id="wa-r-from" type="date" value={filters.from} onChange={set("from")} />
          </div>
          <div>
            <label htmlFor="wa-r-to" className="wa-label d-block">Hasta</label>
            <Input id="wa-r-to" type="date" value={filters.to} onChange={set("to")} />
          </div>
          <div>
            <label htmlFor="wa-r-days" className="wa-label d-block">Días para contar la venta</label>
            <Input id="wa-r-days" type="number" min={1} max={90} value={filters.days} onChange={set("days")}
              placeholder={data?.days ? String(data.days) : "14"} style={{ width: 120 }} />
          </div>
          <label className="wa-res-check">
            <input type="checkbox" checked={filters.includeTest} onChange={set("includeTest")} />
            <span>Incluir pruebas</span>
          </label>
          <button type="button" className="wa-btn primary" onClick={() => load(filters)} disabled={loading}>
            {loading ? <Spinner size="sm" /> : "Ver"}
          </button>
        </div>
      </div>

      {!data ? (
        <div className="wa-empty"><Spinner size="sm" /></div>
      ) : (
        <div className={loading ? "wa-res-body is-loading" : "wa-res-body"}>
          <div className="wa-res-top">
            <div className="wa-res-hero">
              <div className="k">Ventas generadas por WhatsApp</div>
              <div className="v">{q(t.amount)}</div>
              <div className="s">
                {hasSales
                  ? `${num(t.sales)} ventas · ${num(t.buyers)} clientes · ticket promedio ${q(ticket)}`
                  : "Todavía no hay ventas ligadas a un mensaje en estas fechas."}
              </div>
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
                    <div className="d">{num(t.kiosk_sales)} ventas · {pct(t.kiosk_amount, splitTotal)}</div>
                  </div>
                </div>
                <div>
                  <span className="dot online" />
                  <div>
                    <div className="t">Venta en línea</div>
                    <div className="n">{q(t.online_amount)}</div>
                    <div className="d">{num(t.online_sales)} ventas · {pct(t.online_amount, splitTotal)}</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="wa-res-tiles">
              <div className="wa-kpi">
                <div className="k">Clientes que recibieron mensajes</div>
                <div className="v">{num(t.reached)}</div>
                <div className="s">en el periodo elegido</div>
              </div>
              <div className="wa-kpi">
                <div className="k">Volvieron a comprar</div>
                <div className="v">{pct(t.buyers, t.reached)}</div>
                <div className="wa-res-bar"><span className="ok" style={{ width: `${share(t.buyers, t.reached)}%` }} /></div>
                <div className="s">{num(t.buyers)} de {num(t.reached)} · dentro de {data.days} días</div>
              </div>
              <div className="wa-kpi">
                <div className="k">Pedidos del bot hechos venta</div>
                <div className="v">{num(bot.created)}</div>
                <div className="s">{q(bot.created_amount)} · {num(bot.pending)} por confirmar</div>
              </div>
              <div className="wa-kpi">
                <div className="k">Costo de la IA</div>
                <div className="v">{ai.ready === false ? "—" : usd(aiT.cost_usd)}</div>
                <div className="s">
                  {perConversation !== null ? `${usd(perConversation)} por conversación` : ai.pricesSet ? "Sin conversaciones" : "Falta el precio en Configuración"}
                </div>
              </div>
            </div>
          </div>

          <div className="wa-card flush">
            <div className="wa-card-head">
              <div>
                <div className="wa-card-title">Embudo por tipo de mensaje</div>
                <div className="wa-hint">
                  Una venta cuenta si el mismo celular compró (kiosco o en línea) dentro de {data.days} días después del primer
                  mensaje de ese tipo. Una venta puede contar en dos tipos; los totales de arriba no la repiten.
                </div>
              </div>
              <div className="wa-res-keys" aria-hidden="true">
                <span><i className="read" />Leyeron</span>
                <span><i className="replied" />Respondieron</span>
                <span><i className="ok" />Compraron</span>
              </div>
            </div>
            <div className="wa-table-wrap">
              <table className="wa-table wa-res-table">
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th className="num">Recibieron</th>
                    <th>Leyeron</th>
                    <th>Respondieron</th>
                    <th>Compraron</th>
                    <th className="num">Ventas</th>
                    <th className="num">Monto</th>
                  </tr>
                </thead>
                <tbody>
                  {funnel.length === 0 && (
                    <tr><td colSpan={7} className="empty">No salieron mensajes en estas fechas.</td></tr>
                  )}
                  {funnel.map((r) => (
                    <tr key={r.purpose}>
                      <td>
                        <b>{PURPOSE[r.purpose]?.label || r.purpose}</b>
                        <div className="sub">{PURPOSE[r.purpose]?.hint}</div>
                      </td>
                      <td className="num big">{num(r.reached)}</td>
                      <td><Rate value={r.read} whole={r.reached} tone="read" /></td>
                      <td><Rate value={r.replied} whole={r.reached} tone="replied" /></td>
                      <td><Rate value={r.buyers} whole={r.reached} tone="ok" /></td>
                      <td className="num">{num(r.sales)}</td>
                      <td className="amount"><Amount value={r.amount} max={funnelMax} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
                      <th className="num">Ventas</th>
                      <th className="num">Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaigns.map((c) => (
                      <tr key={c.campaign_id}>
                        <td><b>{c.name}</b>{c.launched_at && <div className="sub">{formatWaDate(c.launched_at)}</div>}</td>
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

          {codes.ready !== false && (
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
              {!codeUsed ? (
                <div className="wa-res-note">Nadie ha usado un código en estas fechas.</div>
              ) : (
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
              )}
            </div>
          )}

          <div className="wa-card flush">
            <div className="wa-card-head">
              <div>
                <div className="wa-card-title">Ventas generadas</div>
                <div className="wa-hint">Las últimas 60, para revisar una por una.</div>
              </div>
              {recentSales.length > 0 && <span className="wa-pill ok">{num(recentSales.length)} en la lista</span>}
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
                  {recentSales.length === 0 && (
                    <tr><td colSpan={6} className="empty">Todavía no hay ventas ligadas a un mensaje.</td></tr>
                  )}
                  {recentSales.map((s) => (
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

          <div className="wa-card flush">
            <div className="wa-card-head">
              <div>
                <div className="wa-card-title">Costo de la IA</div>
                <div className="wa-hint">
                  {ai.ready === false
                    ? "Falta crear la tabla wa_ai_usage (script 01)."
                    : ai.pricesSet
                      ? "Estimado con los precios por millón de tokens de Configuración > Asistente con IA."
                      : "Sin precios en Configuración > Asistente con IA: solo se ven los tokens."}
                  {Number(aiT.without_price) > 0 && ai.pricesSet ? ` ${num(aiT.without_price)} llamadas sin precio (anteriores a configurarlo).` : ""}
                </div>
              </div>
              {ai.ready !== false && (
                <div className="wa-seg sm" role="group" aria-label="Cómo ver el costo">
                  {AI_VIEWS.map((v) => (
                    <button key={v.key} type="button" className={aiView === v.key ? "is-on" : ""} aria-pressed={aiView === v.key}
                      onClick={() => setAiView(v.key)}>
                      {v.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {ai.ready !== false && (
              <div className="wa-table-wrap">
                <table className="wa-table wa-res-table">
                  <thead>
                    {aiView === "model" ? (
                      <tr>
                        <th>Modelo</th>
                        <th>Uso</th>
                        <th className="num">Llamadas</th>
                        <th className="num">Tokens entrada</th>
                        <th className="num">Tokens salida</th>
                        <th className="num">Costo</th>
                      </tr>
                    ) : (
                      <tr>
                        <th>{aiView === "month" ? "Mes" : "Día"}</th>
                        <th className="num">Conversaciones</th>
                        <th className="num">Respuestas del bot</th>
                        <th className="num">Tokens</th>
                        <th className="num">Costo</th>
                      </tr>
                    )}
                  </thead>
                  <tbody>
                    {aiRows.length === 0 && (
                      <tr><td colSpan={6} className="empty">Sin llamadas a la IA en estas fechas.</td></tr>
                    )}
                    {aiView === "model" && aiRows.map((m) => (
                      <tr key={`${m.model}-${m.purpose}`}>
                        <td><b>{m.model}</b></td>
                        <td>
                          {AI_PURPOSE[m.purpose] || m.purpose}
                          {Number(m.failed) > 0 && <div className="sub">{num(m.failed)} fallaron</div>}
                        </td>
                        <td className="num">{num(m.calls)}</td>
                        <td className="num">{num(m.input_tokens)}</td>
                        <td className="num">{num(m.output_tokens)}</td>
                        <td className="amount">
                          <div className="wa-res-rate">
                            <div className="top end"><b>{usd(m.cost_usd)}</b></div>
                            <div className="wa-res-bar"><span className="replied" style={{ width: `${share(m.cost_usd, aiMax)}%` }} /></div>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {aiView !== "model" && aiRows.map((r) => {
                      const label = aiView === "month" ? r.month : String(r.day).slice(0, 10);
                      return (
                        <tr key={label}>
                          <td><b>{label}</b></td>
                          <td className="num">{num(r.conversations)}</td>
                          <td className="num">{num(r.replies)}</td>
                          <td className="num">{num(Number(r.input_tokens || 0) + Number(r.output_tokens || 0))}</td>
                          <td className="amount">
                            <div className="wa-res-rate">
                              <div className="top end"><b>{usd(r.cost_usd)}</b></div>
                              <div className="wa-res-bar"><span className="replied" style={{ width: `${share(r.cost_usd, aiMax)}%` }} /></div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default WaResultsTab;
