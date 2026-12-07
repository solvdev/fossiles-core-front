import React, { useCallback, useEffect, useRef, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { formatWaDate, formatWaPhone, getWaResults } from "services/whatsappService";
import { showError } from "utils/notificationHelper";

const num = (v) => Number(v || 0).toLocaleString("es-GT");
const q = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usd = (v) => (v === null || v === undefined ? "—" : `US$ ${Number(v).toFixed(Number(v) < 1 ? 4 : 2)}`);
const pct = (part, whole) => (Number(whole) > 0 ? `${Math.round((Number(part) * 100) / Number(whole))} %` : "—");

const iso = (d) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};

/** Qué es cada tipo de mensaje en el embudo. */
const PURPOSE = {
  FACTURA: { label: "Factura + garantía", hint: "Compró en kiosco y recibió su factura: ¿volvió a comprar?" },
  REMARKETING: { label: "Oferta «combina con»", hint: "Oferta automática días después de la compra." },
  CAMPANA: { label: "Campañas", hint: "Mensajes masivos por etiquetas." },
  CHATBOT: { label: "Chatbot", hint: "El bot le contestó." },
  MANUAL: { label: "Asesoras (sistema)", hint: "Una asesora le escribió desde esta pantalla." },
  ASESORA_APP: { label: "Asesoras (app)", hint: "Una asesora le escribió desde la app de WhatsApp Business." },
};
const ORDER = ["FACTURA", "REMARKETING", "CAMPANA", "CHATBOT", "MANUAL", "ASESORA_APP"];

/**
 * Resultados: cuánto vende lo que sale por WhatsApp (embudo enviados → leídos → respondieron → compraron) y cuánto
 * cuesta la IA. Una venta cuenta si el mismo celular compró dentro de N días después del mensaje.
 */
function WaResultsTab() {
  const today = new Date();
  const [filters, setFilters] = useState({
    from: iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29)),
    to: iso(today),
    days: "",
    includeTest: false,
  });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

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

  // Solo al abrir carga sola (con los filtros iniciales); después, con el botón «Ver».
  const initialFilters = useRef(filters);
  useEffect(() => {
    load(initialFilters.current);
  }, [load]);

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  if (data && data.tablesReady === false) {
    return <div className="wa-banner warn">Falta correr el script 01 de WhatsApp en la base de datos.</div>;
  }

  const t = data?.totals || {};
  const funnel = ORDER.map((p) => (data?.funnel || []).find((r) => r.purpose === p)).filter(Boolean);
  const bot = data?.botOrders || {};
  const ai = data?.ai || {};
  const codes = data?.codes || {};
  const ct = codes.totals || {};
  const aiT = ai.totals || {};
  const perConversation = aiT.bot_cost_usd !== null && aiT.bot_cost_usd !== undefined && Number(aiT.conversations) > 0
    ? Number(aiT.bot_cost_usd) / Number(aiT.conversations)
    : null;

  return (
    <div>
      <div className="wa-card wa-card-head" style={{ alignItems: "flex-end" }}>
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
          <label className="d-flex align-items-center" style={{ gap: 6, margin: 0 }}>
            <input type="checkbox" checked={filters.includeTest} onChange={set("includeTest")} />
            <span>Incluir pruebas</span>
          </label>
          <button type="button" className="wa-btn primary" onClick={() => load(filters)} disabled={loading}>
            {loading ? <Spinner size="sm" /> : "Ver"}
          </button>
        </div>
      </div>

      {!data ? (
        <Spinner size="sm" />
      ) : (
        <>
          <div className="wa-kpis">
            <div className="wa-kpi">
              <div className="k">Ventas generadas</div>
              <div className="v">{q(t.amount)}</div>
              <div className="s">{num(t.sales)} ventas · {num(t.buyers)} clientes</div>
            </div>
            <div className="wa-kpi">
              <div className="k">Clientes que recibieron mensajes</div>
              <div className="v">{num(t.reached)}</div>
              <div className="s">{pct(t.buyers, t.reached)} compró dentro de {data.days} días</div>
            </div>
            <div className="wa-kpi">
              <div className="k">Kioscos / en línea</div>
              <div className="v" style={{ fontSize: 20 }}>{q(t.kiosk_amount)} / {q(t.online_amount)}</div>
              <div className="s">{num(t.kiosk_sales)} en kiosco · {num(t.online_sales)} en línea</div>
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

          <div className="wa-card flush">
            <div className="wa-card-head">
              <div>
                <div className="wa-card-title">Embudo por tipo de mensaje</div>
                <div className="wa-hint">
                  Una venta cuenta si el mismo celular compró (kiosco o en línea) dentro de {data.days} días después del primer
                  mensaje de ese tipo. Una venta puede contar en dos tipos; los totales de arriba no la repiten.
                </div>
              </div>
            </div>
            <div className="wa-table-wrap">
              <table className="wa-table">
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th className="num">Recibieron</th>
                    <th className="num">Leyeron</th>
                    <th className="num">Respondieron</th>
                    <th className="num">Compraron</th>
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
                        {PURPOSE[r.purpose]?.label || r.purpose}
                        <div className="sub">{PURPOSE[r.purpose]?.hint}</div>
                      </td>
                      <td className="num">{num(r.reached)}</td>
                      <td className="num">{num(r.read)}<div className="sub">{pct(r.read, r.reached)}</div></td>
                      <td className="num">{num(r.replied)}<div className="sub">{pct(r.replied, r.reached)}</div></td>
                      <td className="num">{num(r.buyers)}<div className="sub">{pct(r.buyers, r.reached)}</div></td>
                      <td className="num">{num(r.sales)}</td>
                      <td className="num">{q(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {codes.ready !== false && (
            <div className="wa-card flush">
              <div className="wa-card-head">
                <div>
                  <div className="wa-card-title">Códigos de cliente</div>
                  <div className="wa-hint">
                    {num(ct.issued)} emitidos · {num(ct.used)} usados ({pct(ct.used, ct.issued)}) · ventas {q(ct.sales_amount)} ·
                    descuento {q(ct.discount_amount)}{Number(ct.reverted) > 0 ? ` · ${num(ct.reverted)} anulados` : ""}
                  </div>
                </div>
              </div>
              <div className="wa-table-wrap">
                <table className="wa-table">
                  <thead>
                    <tr>
                      <th>Qué lo trajo</th>
                      <th className="num">Usos</th>
                      <th className="num">Ventas</th>
                      <th className="num">Descuento</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(codes.bySource || []).length === 0 && (
                      <tr><td colSpan={4} className="empty">Nadie ha usado un código en estas fechas.</td></tr>
                    )}
                    {(codes.bySource || []).map((r) => (
                      <tr key={r.src}>
                        <td>
                          {{ REMARKETING: "Oferta «combina con»", CAMPANA: "Campaña", FACTURA: "Solo la factura" }[r.src] || r.src}
                        </td>
                        <td className="num">{num(r.used)}</td>
                        <td className="num">{q(r.sales_amount)}</td>
                        <td className="num">{q(r.discount_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {(codes.byKiosk || []).length > 0 && (
                <div className="wa-table-wrap">
                  <table className="wa-table">
                    <thead>
                      <tr>
                        <th>Kiosco</th>
                        <th className="num">Usos</th>
                        <th className="num">Ventas</th>
                        <th className="num">Descuento</th>
                      </tr>
                    </thead>
                    <tbody>
                      {codes.byKiosk.map((r) => (
                        <tr key={r.kiosk}>
                          <td>{r.kiosk}</td>
                          <td className="num">{num(r.used)}</td>
                          <td className="num">{q(r.sales_amount)}</td>
                          <td className="num">{q(r.discount_amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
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
                          <td>{formatWaDate(r.created_at)}{r.reverted_at && <div className="sub">Anulada</div>}</td>
                          <td>{r.code}</td>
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
            </div>
          )}

          {(data.campaigns || []).length > 0 && (
            <div className="wa-card flush">
              <div className="wa-card-head"><div className="wa-card-title">Campañas</div></div>
              <div className="wa-table-wrap">
                <table className="wa-table">
                  <thead>
                    <tr>
                      <th>Campaña</th>
                      <th className="num">Recibieron</th>
                      <th className="num">Leyeron</th>
                      <th className="num">Compraron</th>
                      <th className="num">Ventas</th>
                      <th className="num">Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.campaigns.map((c) => (
                      <tr key={c.campaign_id}>
                        <td>{c.name}{c.launched_at && <div className="sub">{formatWaDate(c.launched_at)}</div>}</td>
                        <td className="num">{num(c.reached)}</td>
                        <td className="num">{num(c.read)}<div className="sub">{pct(c.read, c.reached)}</div></td>
                        <td className="num">{num(c.buyers)}<div className="sub">{pct(c.buyers, c.reached)}</div></td>
                        <td className="num">{num(c.sales)}</td>
                        <td className="num">{q(c.amount)}</td>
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
                <div className="wa-card-title">Ventas generadas</div>
                <div className="wa-hint">Las últimas 60, para revisar una por una.</div>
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
                  {(data.recentSales || []).length === 0 && (
                    <tr><td colSpan={6} className="empty">Todavía no hay ventas ligadas a un mensaje.</td></tr>
                  )}
                  {(data.recentSales || []).map((s) => (
                    <tr key={`${s.channel}-${s.sale_id}`}>
                      <td>{formatWaDate(s.at)}</td>
                      <td>{s.name || "Sin nombre"}<div className="sub">{formatWaPhone(s.phone)}</div></td>
                      <td>{s.channel === "KIOSCO" ? "Kiosco" : "En línea"} <span className="sub">#{s.sale_ref}</span></td>
                      <td>{String(s.purposes || "").split(",").map((p) => PURPOSE[p]?.label || p).join(", ")}</td>
                      <td className="num">{Number(s.days_after || 0).toFixed(1)}</td>
                      <td className="num">{q(s.amount)}</td>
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
            </div>
            {ai.ready !== false && (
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
                    {(ai.byModel || []).length === 0 && (
                      <tr><td colSpan={6} className="empty">Sin llamadas a la IA en estas fechas.</td></tr>
                    )}
                    {(ai.byModel || []).map((m) => (
                      <tr key={`${m.model}-${m.purpose}`}>
                        <td>{m.model}</td>
                        <td>
                          {{ BOT: "Respuestas a clientes", PRUEBA: "Probador y pruebas", JUEZ: "Revisión de pruebas", CORRECCION: "Corrección de precios" }[m.purpose] || m.purpose}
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
            )}
          </div>

          {ai.ready !== false && (ai.byMonth || []).length > 0 && (
            <div className="wa-card flush">
              <div className="wa-card-head"><div className="wa-card-title">Costo de la IA por mes</div></div>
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
                        <td>{m.month}</td>
                        <td className="num">{num(m.conversations)}</td>
                        <td className="num">{num(m.replies)}</td>
                        <td className="num">{num(Number(m.input_tokens || 0) + Number(m.output_tokens || 0))}</td>
                        <td className="num">{usd(m.cost_usd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {ai.ready !== false && (ai.byDay || []).length > 0 && (
            <div className="wa-card flush">
              <div className="wa-card-head"><div className="wa-card-title">Costo de la IA por día</div></div>
              <div className="wa-table-wrap">
                <table className="wa-table">
                  <thead>
                    <tr>
                      <th>Día</th>
                      <th className="num">Conversaciones</th>
                      <th className="num">Respuestas del bot</th>
                      <th className="num">Tokens</th>
                      <th className="num">Costo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ai.byDay.map((d) => (
                      <tr key={String(d.day)}>
                        <td>{String(d.day).slice(0, 10)}</td>
                        <td className="num">{num(d.conversations)}</td>
                        <td className="num">{num(d.replies)}</td>
                        <td className="num">{num(Number(d.input_tokens || 0) + Number(d.output_tokens || 0))}</td>
                        <td className="num">{usd(d.cost_usd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default WaResultsTab;
