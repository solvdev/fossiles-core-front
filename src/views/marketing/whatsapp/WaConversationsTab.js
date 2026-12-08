import React, { useEffect, useRef, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { formatWaDate, formatWaPhone, formatWaShort, getWaConversations, getWaThread, replyWaThread, setWaBotPaused, setWaContactBlocked, splitWaTags, WA_PURPOSE_LABEL, WA_STATUS_LABEL, waChannelLabel, waNetworkOf } from "services/whatsappService";
import WaMenuImage from "./WaMenuImage";
import { showError, showSuccess, showWarning } from "utils/notificationHelper";

const FILTERS = ["Todas", "Esperan asesor", "Kioscos", "Venta en línea", "Facebook", "Instagram", "Bloqueados"];

/** Quién habló en cada burbuja: cliente, asistente de IA, asesor o una plantilla automática. */
const bubbleKind = (m) => {
  if (m.direction === "IN") return { cls: "", who: "Cliente" };
  if (m.msg_type === "NOTE") return { cls: "note", who: "Nota interna · el cliente no la ve" };
  if (m.purpose === "CHATBOT") return { cls: "bot", who: "Asistente IA" };
  if (m.purpose === "MANUAL") return { cls: "agent", who: "Asesor" };
  if (m.purpose === "ASESORA_APP") return { cls: "agent", who: "Asesora · desde la app de WhatsApp" };
  return { cls: "auto", who: `Plantilla automática · ${WA_PURPOSE_LABEL[m.purpose] || m.purpose}` };
};

/** ¿Una asesora contestó hace poco y el bot está callado en ese chat? Devuelve la hora hasta la que calla. */
const advisorPauseUntil = (c) => {
  if (!c || c.bot_paused || !c.bot_paused_until) return null;
  const until = new Date(c.bot_paused_until);
  return until > new Date() ? until : null;
};

const hhmm = (d) => d.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" });

const usd = (v) => (v === null || v === undefined ? null : `US$ ${Number(v).toFixed(Number(v) < 1 ? 4 : 2)}`);

/** Bandeja de conversaciones: lo que contestó el bot, lo que escribió el cliente y respuesta manual del asesor. */
function WaConversationsTab({ onChange }) {
  const [list, setList] = useState([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("Todas");
  const [selected, setSelected] = useState(null);
  const [thread, setThread] = useState(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  const loadList = async () => {
    setLoading(true);
    try {
      setList((await getWaConversations({ search, needsAdvisor: filter === "Esperan asesor" || undefined })) || []);
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadThread = async (contactId) => {
    try {
      setThread(await getWaThread(contactId));
    } catch (err) {
      showError(err.message);
    }
  };

  useEffect(() => {
    loadList();
  }, [filter]);

  useEffect(() => {
    if (!selected) return undefined;
    loadThread(selected);
    const timer = setInterval(() => loadThread(selected), 10000);
    return () => clearInterval(timer);
  }, [selected]);

  useEffect(() => {
    if (bottomRef.current) bottomRef.current.scrollIntoView({ block: "end" });
  }, [thread?.messages?.length]);

  const send = async () => {
    if (!text.trim() || !selected) return;
    setSending(true);
    try {
      setThread(await replyWaThread(selected, text.trim()));
      setText("");
      loadList();
    } catch (err) {
      showError(err.message);
    } finally {
      setSending(false);
    }
  };

  const toggleBot = async () => {
    const c = thread?.contact;
    const paused = !(c?.bot_paused || advisorPauseUntil(c));
    try {
      setThread(await setWaBotPaused(selected, paused));
      showSuccess(paused ? "Bot pausado: este cliente lo atiende un asesor." : "Bot reactivado para este cliente.");
      loadList();
      if (onChange) onChange();
    } catch (err) {
      showError(err.message);
    }
  };

  const toggleBlocked = async () => {
    const c = thread?.contact;
    const block = !c?.blocked_at;
    const who = c?.name || formatWaPhone(c?.phone);
    if (block && !window.confirm(`¿Bloquear a ${who}? El bot no le contestará y no se le enviará nada.`)) return;
    try {
      const result = await setWaContactBlocked(selected, block);
      setThread(result);
      const done = block ? "Contacto bloqueado." : "Contacto desbloqueado.";
      if (result?.metaError) showWarning(`${done} Solo en el sistema. ${result.metaError}`);
      else showSuccess(done);
      loadList();
      if (onChange) onChange();
    } catch (err) {
      showError(err.message);
    }
  };

  const visible = list.filter((c) => {
    // Los bloqueados salen de la bandeja y solo se ven en su filtro.
    if (filter === "Bloqueados") return Boolean(c.blocked_at);
    if (c.blocked_at) return false;
    if (filter === "Kioscos") return c.last_channel === "KIOSCO";
    if (filter === "Venta en línea") return waNetworkOf(c.phone) === "WHATSAPP" && c.last_channel !== "KIOSCO";
    if (filter === "Facebook") return waNetworkOf(c.phone) === "FACEBOOK";
    if (filter === "Instagram") return waNetworkOf(c.phone) === "INSTAGRAM";
    return true;
  });

  const contact = thread?.contact;
  const contactTags = splitWaTags(contact?.tags);
  const advisorUntil = advisorPauseUntil(contact);
  const paused = Boolean(contact?.bot_paused) || Boolean(advisorUntil);
  const social = contact && waNetworkOf(contact.phone) !== "WHATSAPP";
  const blocked = Boolean(contact?.blocked_at);
  const canWrite = !blocked && Boolean(thread?.windowOpen || thread?.humanWindowOpen);
  const banner = !contact
    ? null
    : blocked
      ? { tone: "warn", text: "Contacto bloqueado: el bot no le contesta y no se le envía nada." }
    : thread.sendBlocked
      ? { tone: "warn", text: `${thread.sendBlocked}: el bot no le contesta y desde aquí tampoco se le puede escribir.` }
      : social && !thread.windowOpen && thread.humanWindowOpen
      ? { tone: "warn", text: "Pasaron más de 24 h: el bot ya no puede contestar. Como asesora puedes escribirle hasta 7 días después de su último mensaje (si Meta aprobó el permiso Human Agent)." }
      : social && !thread.windowOpen
      ? { tone: "", text: "Pasaron más de 7 días desde el último mensaje del cliente: Meta ya no deja escribirle por esta red." }
      : !thread.windowOpen
      ? { tone: "", text: "Pasaron más de 24 h desde el último mensaje del cliente: Meta solo deja escribirle con una plantilla (campaña)." }
      : advisorUntil
        ? { tone: "warn", text: `Una asesora contestó: el bot no responde en este chat hasta las ${hhmm(advisorUntil)}. Ventana de 24 h abierta.` }
      : paused
        ? { tone: "warn", text: "Bot pausado: solo responde el asesor. Ventana de 24 h abierta." }
        : { tone: "ok", text: "El asistente responde solo. Ventana de 24 h abierta: también puedes escribir como asesor." };

  return (
    <div className="wa-chat">
      <section className="wa-chat-list" aria-label="Bandeja">
        <div className="wa-chat-tools">
          <label htmlFor="wa-conv-search" className="wa-sr">Buscar conversación</label>
          <div className="d-flex" style={{ gap: 6 }}>
            <Input
              id="wa-conv-search"
              placeholder="Buscar por nombre o teléfono"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadList()}
            />
            <button type="button" className="wa-btn" onClick={loadList} aria-label="Buscar">
              {loading ? <Spinner size="sm" /> : "Buscar"}
            </button>
          </div>
          <div className="wa-chips">
            {FILTERS.map((f) => (
              <button key={f} type="button" className={`wa-chip round ${filter === f ? "is-on" : ""}`} aria-pressed={filter === f}
                onClick={() => setFilter(f)}>
                {f}
              </button>
            ))}
          </div>
        </div>
        <div className="wa-chat-items">
          {visible.length === 0 && <div className="wa-empty">Sin conversaciones.</div>}
          {visible.map((c) => {
            const tags = splitWaTags(c.tags);
            const advisor = tags.includes("REQUIERE_ASESOR");
            const state = c.blocked_at ? "Bloqueado" : advisor ? "Espera asesor" : c.bot_paused ? "Bot pausado" : advisorPauseUntil(c) ? "Asesora atendiendo" : "Bot";
            return (
              <button key={c.id} type="button" className={`wa-chat-item ${selected === c.id ? "is-on" : ""}`}
                aria-current={selected === c.id ? "true" : undefined} onClick={() => setSelected(c.id)}>
                <span className="top">
                  <span className="n">{c.name || formatWaPhone(c.phone)}</span>
                  <span className="time">{formatWaShort(c.last_at)}</span>
                </span>
                <span className="p">{c.last_direction === "OUT" ? "Tú: " : ""}{c.last_body}</span>
                <span className="pills">
                  <span className={`wa-pill ${waNetworkOf(c.phone) === "WHATSAPP" ? "" : "info"}`}>{waChannelLabel(c.last_channel)}</span>
                  <span className={`wa-pill ${state === "Bot" ? "ok" : "warn"}`}>{state}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="wa-thread" aria-label="Conversación">
        {!contact ? (
          <div className="wa-empty">Elige una conversación de la bandeja.</div>
        ) : (
          <>
            <div className="wa-thread-head">
              <div>
                <div className="who">{contact.name || "Sin nombre"}</div>
                <div className="sub">
                  {formatWaPhone(contact.phone)} · {social ? `${waChannelLabel(contact.last_channel)} (sin celular${contact.customer_phone ? `; dio ${formatWaPhone(contact.customer_phone)}` : ""})`
                    : contact.last_channel === "KIOSCO" ? "Número kioscos" : "PBX venta en línea"}
                </div>
              </div>
              <div className="d-flex flex-wrap" style={{ gap: 6 }}>
                {!blocked && (
                  <button type="button" className={`wa-btn ${paused ? "primary" : ""}`} onClick={toggleBot}>
                    {paused ? "Reactivar bot" : "Pausar bot (atiendo yo)"}
                  </button>
                )}
                <button type="button" className="wa-btn" onClick={toggleBlocked}>
                  {blocked ? "Desbloquear" : "Bloquear contacto"}
                </button>
              </div>
            </div>
            {banner && <div className={`wa-banner ${banner.tone}`}>{banner.text}</div>}
            <div className="wa-thread-msgs">
              {(thread.messages || []).map((m) => {
                const k = bubbleKind(m);
                const skipped = ["OMITIDO", "FALLIDO", "CANCELADO", "EN_COLA"].includes(m.status);
                return (
                  <div key={m.id} className={`wa-bubble ${k.cls} ${skipped ? "skipped" : ""}`}>
                    <span className="who">{k.who}</span>
                    {m.msg_type === "CATALOGO" && <span className="wa-pill">Catálogo de WhatsApp</span>}
                    {(m.msg_type === "MENU" || m.msg_type === "CATALOGO") && <WaMenuImage messageId={m.id} />}
                    {m.msg_type === "IMAGE" && m.template_params && (
                      <a className="wa-photo" href={m.template_params} target="_blank" rel="noopener noreferrer">
                        <img src={m.template_params} alt={m.body || "Foto enviada"} loading="lazy" />
                      </a>
                    )}
                    <span className="txt">{m.body || (m.template_name ? `[Plantilla ${m.template_name}]` : "")}</span>
                    <span className="meta">
                      {formatWaDate(m.sent_at || m.scheduled_at || m.created_at)}
                      {m.direction === "OUT" ? ` · ${WA_STATUS_LABEL[m.status] || m.status}` : ""}
                    </span>
                    {m.error && <span className="wa-error">{m.error}</span>}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>
            {canWrite && (
              <div className="wa-thread-input">
                <label htmlFor="wa-reply" className="wa-sr">Responder</label>
                <Input
                  id="wa-reply"
                  type="textarea"
                  rows={2}
                  value={text}
                  placeholder="Escribe como asesor… (Enter envía, Shift+Enter nueva línea)"
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                />
                <button type="button" className="wa-btn primary" onClick={send} disabled={sending || !text.trim()}>
                  {sending ? <Spinner size="sm" /> : "Enviar"}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {contact && (
        <aside className="wa-contact-panel" aria-label="Contacto">
          <div className="name">{contact.name || formatWaPhone(contact.phone)}</div>
          <div>
            <div className="k">Etiquetas</div>
            <div className="wa-tags">
              {contactTags.length === 0 && <span className="wa-hint">Sin etiquetas</span>}
              {contactTags.map((t) => <span key={t} className={`wa-tag ${t === "REQUIERE_ASESOR" ? "alert" : ""}`}>{t}</span>)}
            </div>
          </div>
          <div>
            <div className="k">Permiso para mensajes</div>
            <div>{contact.opt_out_at ? "No · pidió BAJA" : contact.opt_in ? "Sí" : "No"}</div>
            {contact.opt_in_source && !contact.opt_out_at && <div className="wa-hint">{contact.opt_in_source}</div>}
          </div>
          <div>
            <div className="k">Compras en kiosco</div>
            {(thread.purchases || []).length === 0 && <div className="wa-hint">Ninguna con este celular</div>}
            {(thread.purchases || []).map((p, i) => (
              <div key={`${p.sale_id}-${i}`}>
                {p.product_name}{p.color_name ? ` ${p.color_name}` : ""} <span className="wa-hint">· {String(p.sale_date || "").slice(0, 10)}</span>
              </div>
            ))}
          </div>
          {thread.aiCost && Number(thread.aiCost.replies) > 0 && (
            <div>
              <div className="k">Costo de la IA en este chat</div>
              <div>
                {thread.aiCost.replies} respuesta{Number(thread.aiCost.replies) === 1 ? "" : "s"}
                {usd(thread.aiCost.cost_usd) ? ` · ${usd(thread.aiCost.cost_usd)}` : ""}
              </div>
              <div className="wa-hint">
                {Number(thread.aiCost.input_tokens).toLocaleString("es-GT")} tokens de entrada ·{" "}
                {Number(thread.aiCost.output_tokens).toLocaleString("es-GT")} de salida
                {thread.aiCost.cost_usd === null ? " · sin precio configurado" : ""}
              </div>
            </div>
          )}
          <div>
            <div className="k">Garantía</div>
            {(thread.warranties || []).length === 0 && <div className="wa-hint">—</div>}
            {(thread.warranties || []).map((w) => (
              <div key={w.id}>
                {w.status === "ACTIVA" ? `Activa hasta ${w.ends_on}` : w.status === "PENDIENTE_FACTURA" ? "Esperando factura" : "Anulada"}
                <span className="wa-hint"> · {w.invoice_label || `venta ${w.sale_number}`}</span>
              </div>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}

export default WaConversationsTab;
