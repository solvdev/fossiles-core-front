import React, { useEffect, useRef, useState } from "react";
import { Badge, Button, CustomInput, Input, Spinner } from "reactstrap";
import {
  formatWaDate,
  formatWaPhone,
  getWaConversations,
  getWaThread,
  replyWaThread,
  setWaBotPaused,
  splitWaTags,
  WA_PURPOSE_LABEL,
  WA_STATUS_LABEL,
} from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

/** Bandeja de conversaciones: lo que contestó el bot, lo que escribió el cliente y respuesta manual del asesor. */
function WaConversationsTab() {
  const [list, setList] = useState([]);
  const [search, setSearch] = useState("");
  const [onlyAdvisor, setOnlyAdvisor] = useState(false);
  const [selected, setSelected] = useState(null);
  const [thread, setThread] = useState(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  const loadList = async () => {
    setLoading(true);
    try {
      setList((await getWaConversations({ search, needsAdvisor: onlyAdvisor || undefined })) || []);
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
  }, [onlyAdvisor]);

  useEffect(() => {
    if (!selected) return undefined;
    loadThread(selected);
    const timer = setInterval(() => loadThread(selected), 10000);
    return () => clearInterval(timer);
  }, [selected]);

  useEffect(() => {
    if (bottomRef.current) bottomRef.current.scrollIntoView({ block: "end" });
  }, [thread]);

  const send = async () => {
    if (!text.trim() || !selected) return;
    setSending(true);
    try {
      setThread(await replyWaThread(selected, text.trim()));
      setText("");
    } catch (err) {
      showError(err.message);
    } finally {
      setSending(false);
    }
  };

  const toggleBot = async () => {
    const paused = !thread?.contact?.bot_paused;
    try {
      setThread(await setWaBotPaused(selected, paused));
      showSuccess(paused ? "Bot pausado: este cliente lo atiende un asesor." : "Bot reactivado para este cliente.");
      loadList();
    } catch (err) {
      showError(err.message);
    }
  };

  const contact = thread?.contact;

  return (
    <div className="wa-chat">
      <div className="wa-chat-list">
        <div className="p-2 border-bottom">
          <div className="d-flex" style={{ gap: 6 }}>
            <Input
              bsSize="sm"
              placeholder="Buscar nombre o teléfono"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadList()}
            />
            <Button size="sm" color="secondary" outline className="m-0" onClick={loadList}>
              {loading ? <Spinner size="sm" /> : "Buscar"}
            </Button>
          </div>
          <CustomInput
            id="wa-only-advisor"
            type="switch"
            className="mt-2 small"
            label="Solo los que piden asesor"
            checked={onlyAdvisor}
            onChange={(e) => setOnlyAdvisor(e.target.checked)}
          />
        </div>
        {list.length === 0 && <div className="p-3 text-muted small">Sin conversaciones todavía.</div>}
        {list.map((c) => {
          const tags = splitWaTags(c.tags);
          return (
            <div
              key={c.id}
              className={`wa-chat-item ${selected === c.id ? "active" : ""}`}
              onClick={() => setSelected(c.id)}
            >
              <div className="d-flex justify-content-between">
                <span className="n">{c.name || formatWaPhone(c.phone)}</span>
                <span className="small text-muted">{formatWaDate(c.last_at)}</span>
              </div>
              <div className="p">
                {c.last_direction === "OUT" ? "↪ " : ""}
                {c.last_body}
              </div>
              <div className="mt-1">
                {tags.includes("REQUIERE_ASESOR") && <span className="wa-tag alert">Requiere asesor</span>}
                {c.bot_paused && !tags.includes("REQUIERE_ASESOR") && <span className="wa-tag">Bot pausado</span>}
                <span className="wa-tag">{c.last_channel === "KIOSCO" ? "Kiosco" : "Venta en línea"}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="wa-thread">
        {!contact ? (
          <div className="m-auto text-muted">Elija una conversación.</div>
        ) : (
          <>
            <div className="wa-thread-head">
              <div>
                <strong>{contact.name || "Sin nombre"}</strong>{" "}
                <span className="text-muted small">{formatWaPhone(contact.phone)}</span>
                <div>
                  {splitWaTags(contact.tags).map((t) => (
                    <span key={t} className={`wa-tag ${t === "REQUIERE_ASESOR" ? "alert" : ""}`}>{t}</span>
                  ))}
                </div>
              </div>
              <div className="text-right">
                <Button size="sm" color={contact.bot_paused ? "success" : "warning"} className="m-0" onClick={toggleBot}>
                  {contact.bot_paused ? "Reactivar bot" : "Pausar bot (atiendo yo)"}
                </Button>
                {(thread.warranties || []).length > 0 && (
                  <div className="small text-muted mt-1">
                    Garantías:{" "}
                    {thread.warranties.map((w) => `${w.invoice_label || w.sale_number} hasta ${w.ends_on || "—"}`).join(", ")}
                  </div>
                )}
              </div>
            </div>
            <div className="wa-thread-msgs">
              {(thread.messages || []).map((m) => {
                const skipped = ["OMITIDO", "FALLIDO", "CANCELADO", "EN_COLA"].includes(m.status);
                return (
                  <div key={m.id} className={`wa-bubble ${m.direction === "IN" ? "in" : "out"} ${skipped ? "skipped" : ""}`}>
                    {m.body || (m.template_name ? `[Plantilla ${m.template_name}]` : "")}
                    <div className="meta">
                      {m.direction === "OUT" && <span>{WA_PURPOSE_LABEL[m.purpose] || m.purpose}</span>}
                      {m.direction === "OUT" && <span>· {WA_STATUS_LABEL[m.status] || m.status}</span>}
                      <span>· {formatWaDate(m.sent_at || m.scheduled_at || m.created_at)}</span>
                    </div>
                    {m.error && <div className="wa-error">{m.error}</div>}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>
            <div className="wa-thread-input">
              {thread.windowOpen ? (
                <>
                  <Input
                    type="textarea"
                    rows={2}
                    value={text}
                    placeholder="Escribir como asesor…"
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        send();
                      }
                    }}
                  />
                  <Button color="success" className="m-0" onClick={send} disabled={sending || !text.trim()}>
                    {sending ? <Spinner size="sm" /> : "Enviar"}
                  </Button>
                </>
              ) : (
                <Badge color="secondary" className="p-2">
                  Pasaron más de 24 h desde el último mensaje del cliente: Meta solo permite escribirle con una plantilla (campaña).
                </Badge>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default WaConversationsTab;
