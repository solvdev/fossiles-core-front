import React, { useState } from "react";

const num = (v) => Number(v || 0).toLocaleString("es-GT");
const q = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ratio = (part, whole) => (Number(whole) > 0 ? (Number(part || 0) * 100) / Number(whole) : null);
const pct = (part, whole) => {
  const r = ratio(part, whole);
  if (r === null) return "—";
  return `${r > 0 && r < 10 ? r.toFixed(1) : Math.round(r)} %`;
};
const share = (part, whole) => Math.max(0, Math.min(100, ratio(part, whole) || 0));
/** Fecha y hora de la venta tal como viene (ya está en hora de Guatemala): no se convierte de zona. */
const saleDate = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(v || ""));
  if (!m) return "—";
  const h = Number(m[4]);
  return `${m[3]}/${m[2]}/${m[1].slice(2)}, ${String(h % 12 || 12).padStart(2, "0")}:${m[5]} ${h < 12 ? "a. m." : "p. m."}`;
};
const weekLabel = (v) => {
  const [, m, d] = String(v).slice(0, 10).split("-");
  return `${d}/${m}`;
};
/** Minutos en palabras. */
const wait = (m) => {
  if (m === null || m === undefined) return "—";
  const n = Number(m);
  if (n < 1) return "menos de 1 min";
  if (n < 60) return `${Math.round(n)} min`;
  if (n < 1440) return `${(n / 60).toFixed(1)} h`;
  return `${(n / 1440).toFixed(1)} días`;
};

/** Orígenes, en el orden en que se muestran. Los cuatro primeros son los que se atribuyen. */
const ORIGINS = [
  { key: "REMARKETING", label: "Remarketing", hint: "Recibió una oferta, campaña o felicitación y compró dentro del plazo, o canjeó su código.", tone: "rmk" },
  { key: "CHAT", label: "Chat de venta en línea", hint: "Escribió por su cuenta y le vendió el bot o un asesor.", tone: "chat" },
  { key: "WEB", label: "Página web", hint: "El pedido entró por la tienda en línea.", tone: "web" },
  { key: "ANUNCIO", label: "Anuncio de Meta", hint: "El chat llegó desde un anuncio o publicación.", tone: "ad" },
  { key: "RECOMPRA", label: "Volvió a comprar tras su factura", hint: "Solo recibió su factura por WhatsApp. No se le ofreció nada: no se atribuye a marketing.", tone: "rec" },
];
/** Cómo se sabe de dónde vino la venta, dicho sin palabras como «probable» o «confirmada». */
const PROOF = { WEB: "Pedido de la página", ANUNCIO: "Llegó de un anuncio", REMARKETING: "Usó su código", CHAT: "Creada en el chat" };
const NO_PROOF = { REMARKETING: "recibieron oferta y compraron", CHAT: "escribieron y compraron" };
const NO_PROOF_ONE = { REMARKETING: "Recibió oferta y compró", CHAT: "Escribió y compró", ANUNCIO: "Llegó de un anuncio" };
const ATTRIBUTED = ["REMARKETING", "CHAT", "WEB", "ANUNCIO"];
const LABEL = Object.fromEntries(ORIGINS.map((o) => [o.key, o.label]));
const NETWORK = { WHATSAPP: "WhatsApp", WHATSAPP_2: "WhatsApp 2", FACEBOOK: "Facebook", INSTAGRAM: "Instagram", WEB: "Página web" };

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

/** Pasos de un embudo: cada uno contra el primero. */
function Funnel({ steps }) {
  const top = steps.length ? Number(steps[0].value || 0) : 0;
  return (
    <div className="wa-org-funnel">
      {steps.map((s, i) => (
        <div className="row" key={s.label}>
          <div className="lbl"><b>{s.label}</b><span>{s.note}</span></div>
          <div className="wa-res-bar"><span className={s.tone || "read"} style={{ width: `${share(s.value, top)}%` }} /></div>
          <div className="val"><b>{num(s.value)}</b>{i > 0 && <span>{pct(s.value, top)}</span>}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * Resultados por origen: cada venta cuenta una sola vez y cae en un solo origen (remarketing, chat, página, anuncio o
 * recompra tras factura). Debajo, lo que sirve para decidir (qué oferta, qué producto, qué anuncio) y para vigilar
 * (chats esperando, pedidos sin confirmar).
 */
function WaResultsByOrigin({ d, days, baseline, msgCostUsd, aiCostUsd, view = "GENERAL", onView, charts, kiosk }) {
  const [filter, setFilter] = useState("ALL");
  const [chartMode, setChartMode] = useState("DAY");
  if (!d || !d.origins) {
    return <div className="wa-res-note">No se pudo calcular el desglose por origen. Vuelve a intentar en un momento.</div>;
  }

  const rows = d.origins || [];
  const sum = (list, field) => list.reduce((a, r) => a + Number(r[field] || 0), 0);
  const of = (key) => rows.filter((r) => r.origin === key);
  const byOrigin = ORIGINS.map((o) => {
    const list = of(o.key);
    return {
      ...o,
      sales: sum(list, "sales"), amount: sum(list, "amount"), confirmed: sum(list, "confirmed"),
      withCode: sum(list, "with_code"), byBot: sum(list, "by_bot"), byAdvisor: sum(list, "by_advisor"),
      returning: sum(list, "returning"), withPhone: sum(list, "with_phone"),
      kiosk: sum(list.filter((r) => r.channel === "KIOSCO"), "sales"),
      online: sum(list.filter((r) => r.channel === "EN_LINEA"), "sales"),
    };
  });
  const attributed = byOrigin.filter((o) => ATTRIBUTED.includes(o.key));
  const linkedSales = sum(attributed, "sales");
  const linkedAmount = sum(attributed, "amount");
  const none = of("NINGUNO");
  const noneOnline = none.filter((r) => r.channel === "EN_LINEA");
  const rmk = byOrigin.find((o) => o.key === "REMARKETING");
  // Remarketing sale de las compras en kiosco (factura por WhatsApp y oferta): cuánto de eso regresó a un kiosco.
  const rmkKioskAmount = sum(of("REMARKETING").filter((r) => r.channel === "KIOSCO"), "amount");
  const rmkOnlineAmount = sum(of("REMARKETING").filter((r) => r.channel === "EN_LINEA"), "amount");
  const recompra = byOrigin.find((o) => o.key === "RECOMPRA");

  const prevRows = d.previous || [];
  const prevLinked = sum(prevRows.filter((r) => ATTRIBUTED.includes(r.origin)), "amount");
  const delta = prevLinked > 0 ? ((linkedAmount - prevLinked) * 100) / prevLinked : null;
  const prevOf = (key) => Number((prevRows.find((r) => r.origin === key) || {}).amount || 0);

  const costUsd = msgCostUsd === null && !aiCostUsd ? null : Number(msgCostUsd || 0) + Number(aiCostUsd || 0);

  const weeks = [...new Set((d.weekly || []).map((r) => String(r.week).slice(0, 10)))].sort();
  const weekTotal = (w) => sum((d.weekly || []).filter((r) => String(r.week).slice(0, 10) === w && ATTRIBUTED.includes(r.origin)), "amount");
  const weekMax = Math.max(0, ...weeks.map(weekTotal));

  const rf = d.remarketingFunnel || null;
  const cf = d.chatFunnel || null;
  const at = d.attention || null;
  const po = d.pendingOrders || null;
  const offers = d.offers || [];
  const ads = d.ads || [];
  const baseRate = baseline ? ratio(baseline.repeat_buyers, baseline.customers) : null;

  const VIEW_ORIGINS = { REMARKETING: ["REMARKETING"], CHAT: ["CHAT", "WEB", "ANUNCIO"] };
  const inView = (key) => !VIEW_ORIGINS[view] || VIEW_ORIGINS[view].includes(key);
  const products = ORIGINS.filter((o) => inView(o.key))
    .map((o) => ({ ...o, list: (d.products || []).filter((r) => r.origin === o.key).slice(0, view === "GENERAL" ? 4 : 8) }))
    .filter((o) => o.list.length > 0);

  const allSales = (d.sales || []).filter((x) => inView(x.origin));
  const sales = filter === "ALL" ? allSales : allSales.filter((s) => s.origin === filter);

  const certainty = (o) => {
    if (o.key === "RECOMPRA") return <span className="wa-pill">No se atribuye</span>;
    if (o.sales === 0) return <span className="wa-pill">—</span>;
    if (o.confirmed === o.sales) return <span className="wa-pill ok">{PROOF[o.key] || "Con prueba"}</span>;
    return <span className="wa-pill warn">{num(o.confirmed)} {o.key === "REMARKETING" ? "usaron su código" : "creadas en el chat"} · {num(o.sales - o.confirmed)} {NO_PROOF[o.key] || "sin prueba"}</span>;
  };

  return (
    <>
      {view === "GENERAL" && (
        <>
      <Section n="1" title="¿De dónde vino cada venta?"
        hint={`Cada venta cuenta una sola vez y en un solo origen. «Usó su código», «La cerró el bot o un asesor» y «Pedido de la página» tienen un dato que lo prueba. «Recibió oferta y compró» solo dice que el mismo celular compró dentro de ${days} días después del mensaje: no prueba que compró por la oferta.`} />

      <div className="wa-kpis">
        <div className="wa-kpi">
          <div className="k">Ventas ligadas a WhatsApp y la página</div>
          <div className="v">{q(linkedAmount)}</div>
          <div className="s">{num(linkedSales)} ventas</div>
          <div className="s">{delta === null ? "Sin ventas ligadas en el periodo anterior"
            : `${delta >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(delta))} % contra el periodo anterior (${q(prevLinked)})`}</div>
        </div>
        <div className="wa-kpi">
          <div className="k">De eso, remarketing</div>
          <div className="v">{q(rmk.amount)}</div>
          <div className="s">{num(rmk.sales)} ventas · {pct(rmk.amount, linkedAmount)} de lo ligado</div>
          <div className="s">{num(rmk.withCode)} usaron su código · {num(rmk.sales - rmk.confirmed)} recibieron oferta y compraron</div>
        </div>
        <div className="wa-kpi">
          <div className="k">Remarketing que volvió al kiosco</div>
          <div className="v">{q(rmkKioskAmount)}</div>
          <div className="s">{num(rmk.kiosk)} ventas en kiosco de clientes que recibieron oferta o usaron su código</div>
          <div className="s">En línea: {num(rmk.online)} ventas ({q(rmkOnlineAmount)})</div>
        </div>
        <div className="wa-kpi">
          <div className="k">Costo (mensajes + IA)</div>
          <div className="v">{costUsd === null ? "—" : `US$ ${costUsd.toFixed(2)}`}</div>
          <div className="s">{costUsd === null ? "Falta el precio por mensaje en Configuración"
            : `Mensajes US$ ${Number(msgCostUsd || 0).toFixed(2)} · IA US$ ${Number(aiCostUsd || 0).toFixed(2)}`}</div>
          {costUsd > 0 && <div className="s">Remarketing vendió {q(rmk.amount / costUsd)} por cada US$ 1</div>}
        </div>
      </div>

      <div className="wa-card flush">
        <div className="wa-card-head">
          <div>
            <div className="wa-card-title">Ventas por origen</div>
            <div className="wa-hint">Si una venta cabe en dos orígenes, gana el de más arriba en esta lista: página, anuncio, remarketing, chat.</div>
          </div>
        </div>
        <div className="wa-org-stack" role="img" aria-label="Parte de cada origen en lo ligado">
          {attributed.filter((o) => o.amount > 0).map((o) => (
            <span key={o.key} className={o.tone} style={{ width: `${share(o.amount, linkedAmount)}%` }} title={`${o.label}: ${q(o.amount)}`} />
          ))}
        </div>
        <div className="wa-table-wrap">
          <table className="wa-table wa-res-table">
            <thead>
              <tr>
                <th>Origen</th><th className="text-end">Ventas</th><th className="text-end">Monto</th>
                <th className="text-end">% de lo ligado</th><th>Cómo lo sabemos</th><th>Dónde compró</th>
                <th className="text-end">Ya era cliente</th><th className="text-end">Periodo anterior</th>
              </tr>
            </thead>
            <tbody>
              {byOrigin.map((o) => (
                <tr key={o.key} className={o.key === "RECOMPRA" ? "wa-org-muted" : ""}>
                  <td>
                    <span className={`wa-org-dot ${o.tone}`} /> <b>{o.label}</b>
                    <div className="wa-hint">{o.hint}</div>
                  </td>
                  <td className="text-end big">{num(o.sales)}</td>
                  <td className="text-end"><b>{q(o.amount)}</b></td>
                  <td className="text-end">{ATTRIBUTED.includes(o.key) ? pct(o.amount, linkedAmount) : "—"}</td>
                  <td>{certainty(o)}</td>
                  <td>{o.sales === 0 ? "—" : `${num(o.kiosk)} kiosco · ${num(o.online)} en línea`}</td>
                  <td className="text-end">{o.sales === 0 ? "—" : `${num(o.returning)} de ${num(o.sales)}`}</td>
                  <td className="text-end">{q(prevOf(o.key))}</td>
                </tr>
              ))}
              <tr className="wa-org-muted">
                <td>
                  <b>Venta en línea sin chat en el sistema</b>
                  <div className="wa-hint">
                    Registrada a mano, sin conversación en el sistema ni pedido de la página
                    {noneOnline.length > 0 && ` — ${noneOnline.map((r) => `${NETWORK[r.network] || r.network || "sin red"} ${num(r.sales)}`).join(", ")}`}.
                    {" "}La venta normal de los kioscos no se muestra aquí: solo lo que pasó por WhatsApp.
                  </div>
                </td>
                <td className="text-end big">{num(sum(noneOnline, "sales"))}</td>
                <td className="text-end"><b>{q(sum(noneOnline, "amount"))}</b></td>
                <td className="text-end">—</td><td>—</td><td>—</td><td className="text-end">—</td>
                <td className="text-end">—</td>
              </tr>
            </tbody>
          </table>
        </div>
        {linkedSales > 0 && linkedSales < 30 && (
          <div className="wa-res-note">Son {num(linkedSales)} ventas: con tan pocas, dos o tres compras mueven mucho los porcentajes. Lee los montos antes que los porcentajes.</div>
        )}
      </div>

      <div className="wa-card-head wa-org-chart-head">
        <div className="wa-card-title">Ritmo de envíos y ventas</div>
        <div className="wa-chips" role="group" aria-label="Agrupar la gráfica">
          <button type="button" className={`wa-chip round ${chartMode === "DAY" ? "is-on" : ""}`} aria-pressed={chartMode === "DAY"}
            onClick={() => setChartMode("DAY")}>Por día</button>
          <button type="button" className={`wa-chip round ${chartMode === "WEEK" ? "is-on" : ""}`} aria-pressed={chartMode === "WEEK"}
            onClick={() => setChartMode("WEEK")}>Por semana</button>
        </div>
      </div>
      {chartMode === "DAY" && (charts || <div className="wa-res-note">Sin datos por día en estas fechas.</div>)}
      {chartMode === "WEEK" && weeks.length === 0 && <div className="wa-res-note">Sin ventas ligadas en estas fechas.</div>}
      {chartMode === "WEEK" && weeks.length > 0 && (
        <div className="wa-card">
          <div className="wa-card-head">
            <div>
              <div className="wa-card-title">Ventas ligadas por semana</div>
              <div className="wa-hint">Por semana y no por día: con pocas ventas, el día a día solo muestra ruido.</div>
            </div>
            <div className="wa-res-keys">
              {attributed.map((o) => <span key={o.key}><i className={`wa-org-bg ${o.tone}`} />{o.label}</span>)}
            </div>
          </div>
          {weeks.map((w) => (
            <div className="wa-org-week" key={w}>
              <span className="lbl">Semana del {weekLabel(w)}</span>
              <div className="wa-org-stack thin">
                {attributed.map((o) => {
                  const row = (d.weekly || []).find((r) => String(r.week).slice(0, 10) === w && r.origin === o.key);
                  return row ? <span key={o.key} className={o.tone} style={{ width: `${share(row.amount, weekMax)}%` }}
                    title={`${o.label}: ${num(row.sales)} ventas, ${q(row.amount)}`} /> : null;
                })}
              </div>
              <b>{q(weekTotal(w))}</b>
            </div>
          ))}
        </div>
      )}

        </>
      )}

      {view === "GENERAL" && onView && (
        <div className="wa-kpis wa-org-shortcuts">
          <button type="button" className="wa-kpi" onClick={() => onView("REMARKETING")}>
            <div className="k">Remarketing</div>
            <div className="v">{rf && Number(rf.reached) > 0 ? pct(rf.bought, rf.reached) : num(rmk.sales)}</div>
            <div className="s">{rf && Number(rf.reached) > 0
              ? `compró dentro de ${days} días (${num(rf.bought)} de ${num(rf.reached)} clientes)` : "ventas en el periodo"}</div>
            <div className="s go">Ver embudo y ofertas →</div>
          </button>
          <button type="button" className="wa-kpi" onClick={() => onView("CHAT")}>
            <div className="k">Chat y venta en línea</div>
            <div className={`v ${at && Number(at.waiting_over_1h) > 0 ? "bad" : ""}`}>{at ? num(at.waiting) : "—"}</div>
            <div className="s">chats esperando respuesta ahora{po && Number(po.pending) > 0 ? ` · ${num(po.pending)} pedidos por confirmar` : ""}</div>
            <div className="s go">Ver atención y anuncios →</div>
          </button>
          <button type="button" className="wa-kpi" onClick={() => onView("KIOSCOS")}>
            <div className="k">Kioscos</div>
            <div className="v">{kiosk ? pct(kiosk.withPhone, kiosk.sales) : "—"}</div>
            <div className="s">de las ventas de kiosco llevan celular{kiosk ? ` (${num(kiosk.withPhone)} de ${num(kiosk.sales)})` : ""}</div>
            <div className="s go">Ver envío y quién compra →</div>
          </button>
        </div>
      )}

      {view === "REMARKETING" && (
        <>
      <Section n="1" title="Remarketing: ¿está funcionando y qué oferta conviene?"
        hint="Clientes a los que se les mandó una oferta, campaña o felicitación. El embudo solo cuenta a quienes ya tuvieron el plazo completo para comprar." />
      <div className="wa-split">
        <div className="wa-card">
          <div className="wa-card-title">Embudo de remarketing</div>
          {!rf ? <div className="wa-res-note">No se pudo calcular.</div> : Number(rf.reached_all) === 0 ? (
            <div className="wa-res-note">No salieron ofertas ni campañas en estas fechas.</div>
          ) : (
            <>
              <div className="wa-hint">
                {num(rf.reached)} de {num(rf.reached_all)} clientes ya cumplieron {days} días desde su mensaje.
                {Number(rf.reached) < Number(rf.reached_all) && ` Los otros ${num(rf.reached_all - rf.reached)} todavía pueden comprar; de ellos ya compraron ${num(rf.bought_all - rf.bought)}.`}
              </div>
              {Number(rf.reached) > 0 ? (
                <Funnel steps={[
                  { label: "Recibieron", note: "mensaje enviado", value: rf.reached, tone: "s1" },
                  { label: "Les llegó", note: "entregado al teléfono", value: rf.delivered, tone: "s2" },
                  { label: "Leyeron", note: "abrieron el mensaje", value: rf.read, tone: "read" },
                  { label: "Respondieron", note: "escribieron de vuelta", value: rf.replied, tone: "replied" },
                  { label: "Compraron", note: `en kiosco o en línea, dentro de ${days} días`, value: rf.bought, tone: "ok" },
                ]} />
              ) : <div className="wa-res-note">Todavía es pronto para medir: ningún mensaje de este periodo ha cumplido {days} días.</div>}
              {baseRate !== null && (
                <div className="wa-res-note">
                  Para comparar: antes de WhatsApp, {pct(baseline.repeat_buyers, baseline.customers)} de los clientes de kiosco
                  volvía a comprar en {days} días sin que nadie les escribiera ({num(baseline.repeat_buyers)} de {num(baseline.customers)}).
                </div>
              )}
            </>
          )}
        </div>
        <div className="wa-card flush">
          <div className="wa-card-head">
            <div>
              <div className="wa-card-title">Qué oferta trae ventas</div>
              <div className="wa-hint">Cada venta de remarketing se anota en la última oferta que recibió antes de comprar.</div>
            </div>
          </div>
          {offers.length === 0 ? <div className="wa-res-note">Sin ofertas en estas fechas.</div> : (
            <div className="wa-table-wrap">
              <table className="wa-table wa-res-table">
                <thead>
                  <tr><th>Oferta</th><th className="text-end">Recibieron</th><th className="text-end">Leyeron</th>
                    <th className="text-end">Ventas</th><th className="text-end">Monto</th><th className="text-end">Con código</th></tr>
                </thead>
                <tbody>
                  {offers.map((o) => (
                    <tr key={o.offer}>
                      <td><b>{o.offer}</b></td>
                      <td className="text-end">{num(o.reached)}</td>
                      <td className="text-end">{Number(o.reached) > 0 ? `${num(o.read)} · ${pct(o.read, o.reached)}` : "—"}</td>
                      <td className="text-end big">{num(o.sales)}</td>
                      <td className="text-end"><b>{q(o.amount)}</b></td>
                      <td className="text-end">{num(o.with_code)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

        </>
      )}

      {view === "CHAT" && (
        <>
      <Section n="1" title="Chat de venta en línea: ¿se está atendiendo y vendiendo?"
        hint="Personas que escribieron por su cuenta. Un chat que espera horas es una venta que se puede perder." />
      <div className="wa-kpis">
        <div className="wa-kpi">
          <div className="k">Esperando respuesta ahora</div>
          <div className={`v ${at && Number(at.waiting_over_1h) > 0 ? "bad" : ""}`}>{at ? num(at.waiting) : "—"}</div>
          <div className="s">{at && Number(at.waiting) > 0
            ? `${num(at.waiting_over_1h)} llevan más de 1 hora · el más viejo, ${wait(at.oldest_minutes)}`
            : "Nadie espera respuesta (últimos 7 días)"}</div>
        </div>
        <div className="wa-kpi">
          <div className="k">Tiempo de respuesta</div>
          <div className="v">{at && Number(at.answered) > 0 ? wait(at.median_minutes) : "—"}</div>
          <div className="s">La mitad de las veces se contesta en ese tiempo o menos</div>
          <div className="s">{at ? `${pct(at.within_5, at.turns)} en 5 min o menos · ${num(at.over_60)} tardaron más de 1 hora` : ""}</div>
        </div>
        <div className="wa-kpi">
          <div className="k">Mensajes sin contestar</div>
          <div className="v">{at ? num(Number(at.turns || 0) - Number(at.answered || 0)) : "—"}</div>
          <div className="s">{at ? `de ${num(at.turns)} veces que un cliente escribió en el periodo` : ""}</div>
        </div>
        <div className="wa-kpi">
          <div className="k">Pedidos por confirmar</div>
          <div className={`v ${po && Number(po.stale) > 0 ? "bad" : ""}`}>{po ? num(po.pending) : "—"}</div>
          <div className="s">{po && Number(po.pending) > 0 ? `${q(po.amount)} esperando que un asesor confirme el pago` : "Ninguno pendiente"}</div>
          {po && Number(po.stale) > 0 && <div className="s warn">{num(po.stale)} llevan más de un día ({q(po.stale_amount)})</div>}
        </div>
      </div>
      <div className="wa-split">
        <div className="wa-card">
          <div className="wa-card-title">Embudo del chat</div>
          {!cf || Number(cf.wrote) === 0 ? <div className="wa-res-note">Nadie escribió en estas fechas.</div> : (
            <>
              <Funnel steps={[
                { label: "Escribieron", note: "clientes distintos", value: cf.wrote, tone: "s1" },
                { label: "Les contestaron", note: "bot o asesor", value: cf.answered, tone: "s2" },
                { label: "Vieron productos", note: "se les mandó foto o catálogo", value: cf.saw_products, tone: "read" },
                { label: "Compraron", note: `en línea o en kiosco, dentro de ${days} días`, value: cf.bought, tone: "ok" },
              ]} />
              <div className="wa-res-note">
                {num(cf.ordered)} dejaron un pedido registrado en el chat. «Compraron» cuenta cualquier compra del mismo celular,
                también la que se registró a mano o en un kiosco.
              </div>
            </>
          )}
        </div>
        <div className="wa-card flush">
          <div className="wa-card-head">
            <div>
              <div className="wa-card-title">Anuncios de Meta</div>
              <div className="wa-hint">Chats que llegaron desde cada anuncio y lo que terminó en venta desde el chat.</div>
            </div>
          </div>
          {d.adsReady === false ? (
            <div className="wa-res-note">Todavía no se guardan los anuncios: falta correr el script 13 en la base de datos.</div>
          ) : ads.length === 0 ? (
            <div className="wa-res-note">Ningún chat llegó desde un anuncio en estas fechas.</div>
          ) : (
            <div className="wa-table-wrap">
              <table className="wa-table wa-res-table">
                <thead>
                  <tr><th>Anuncio</th><th className="text-end">Chats</th><th className="text-end">Pedidos</th>
                    <th className="text-end">Ventas</th><th className="text-end">Monto</th></tr>
                </thead>
                <tbody>
                  {ads.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <div className="wa-org-ad">
                          {a.image_url && <img src={a.image_url} alt="" />}
                          <div><b>{a.name}</b><div className="wa-hint">{a.platform || ""}</div></div>
                        </div>
                      </td>
                      <td className="text-end">{num(a.chats)}</td>
                      <td className="text-end">{num(a.orders)}</td>
                      <td className="text-end big">{num(a.sales)}</td>
                      <td className="text-end"><b>{q(a.amount)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

        </>
      )}

      <Section n="2" title={view === "REMARKETING" ? "¿Qué se vende con remarketing?" : "¿Qué se vende por cada origen?"}
        hint="Las categorías que más dinero trajeron, repartiendo el total de cada venta (con descuentos y envío) entre sus productos. Sirve para decidir qué ofrecer en cada canal." />
      {products.length === 0 ? <div className="wa-res-note">Sin ventas ligadas en estas fechas.</div> : (
        <div className="wa-card">
          <div className="wa-res-lists wa-org-products">
            {products.map((o) => {
              const max = Math.max(0, ...o.list.map((r) => Number(r.amount || 0)));
              return (
                <div className="wa-res-list" key={o.key}>
                  <div className="wa-res-list-title"><span className={`wa-org-dot ${o.tone}`} /> {o.label}</div>
                  {o.list.map((r) => (
                    <div className="wa-res-list-row" key={r.category}>
                      <div className="top"><span>{r.category}</span><b>{q(r.amount)}</b></div>
                      <div className="wa-res-bar"><span className="ok" style={{ width: `${share(r.amount, max)}%` }} /></div>
                      <div className="sub">{num(r.units)} piezas en {num(r.sales)} ventas</div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <details className="wa-card flush wa-res-more">
        <summary>
          <span className="wa-card-title">Ver las ventas una por una</span>
          <span className="wa-hint"> · {num(allSales.length)} ventas, para revisar de dónde sale cada cifra</span>
        </summary>
        <div className="wa-card-head">
          <div>
            <div className="wa-card-title">Ventas ligadas, una por una</div>
            <div className="wa-hint">Las últimas 150, para revisar de dónde salió cada cifra.</div>
          </div>
          <div className="wa-chips" role="group" aria-label="Filtrar ventas por origen">
            <button type="button" className={`wa-chip round ${filter === "ALL" ? "is-on" : ""}`} aria-pressed={filter === "ALL"}
              onClick={() => setFilter("ALL")}>Todas<span className="n">{num(allSales.length)}</span></button>
            {byOrigin.filter((o) => o.sales > 0 && inView(o.key)).map((o) => (
              <button key={o.key} type="button" className={`wa-chip round ${filter === o.key ? "is-on" : ""}`}
                aria-pressed={filter === o.key} onClick={() => setFilter(o.key)}>{o.label}</button>
            ))}
          </div>
        </div>
        <div className="wa-table-wrap">
          <table className="wa-table wa-res-table">
            <thead>
              <tr><th>Fecha</th><th>Cliente</th><th>Venta</th><th>Origen</th><th>Cómo lo sabemos</th><th>¿Cliente nuevo?</th><th className="text-end">Monto</th></tr>
            </thead>
            <tbody>
              {sales.length === 0 && <tr><td colSpan={7} className="wa-empty">Sin ventas ligadas en estas fechas.</td></tr>}
              {sales.map((s) => (
                <tr key={`${s.channel}-${s.sale_ref}-${s.at}`}>
                  <td>{saleDate(s.at)}</td>
                  <td><b>{s.customer_name || "—"}</b><div className="wa-hint">{s.p8 || ""}</div></td>
                  <td><span className="wa-pill info">{s.channel === "KIOSCO" ? "Kiosco" : "En línea"}</span>
                    <div className="wa-hint">#{s.sale_ref}</div></td>
                  <td><span className={`wa-org-dot ${(ORIGINS.find((o) => o.key === s.origin) || {}).tone || ""}`} /> {LABEL[s.origin] || s.origin}</td>
                  <td>{s.origin === "RECOMPRA" ? <span className="wa-pill">No se atribuye</span>
                    : s.confirmed ? <span className="wa-pill ok">{s.code ? "Usó su código" : s.chat_source === "BOT" ? "La cerró el bot"
                      : s.chat_source === "ASESOR" ? "La cerró un asesor" : (PROOF[s.origin] || "Con prueba")}</span>
                    : <span className="wa-pill warn">{NO_PROOF_ONE[s.origin] || "Sin prueba"}</span>}</td>
                  <td>{s.is_returning ? "Ya había comprado" : "Primera compra"}</td>
                  <td className="text-end"><b>{q(s.amount)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      {view === "GENERAL" && recompra.sales > 0 && (
        <div className="wa-res-note">
          La recompra tras factura ({num(recompra.sales)} ventas, {q(recompra.amount)}) se muestra para que se vea, pero no entra en
          «ventas ligadas»: a esos clientes solo se les mandó su factura.
        </div>
      )}
    </>
  );
}

export default WaResultsByOrigin;
