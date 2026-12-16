import React, { useEffect, useState } from "react";
import { Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import {
  cancelWaCampaign,
  formatWaDate,
  getWaAudience,
  getWaCampaigns,
  getWaTags,
  launchWaCampaign,
  saveWaCampaign,
  scheduleWaCampaign,
  splitWaTags,
} from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const STATUS = {
  BORRADOR: ["Borrador", ""],
  PROGRAMADA: ["Programada", "warn"],
  ENVIADA: ["Enviada", "ok"],
  CANCELADA: ["Cancelada", "bad"],
};

const EMPTY = {
  name: "",
  channel: "VENTA_LINEA",
  segmentTags: "VENTA_LINEA",
  segmentMode: "ANY",
  templateName: "",
  templateLang: "es",
  templateParams: "{nombre}\n",
  previewText: "",
  botContext: "",
};

const fromRow = (c) => ({
  id: c.id,
  name: c.name || "",
  channel: c.channel || "VENTA_LINEA",
  segmentTags: splitWaTags(c.segment_tags).join(", "),
  segmentMode: c.segment_mode || "ANY",
  templateName: c.template_name || "",
  templateLang: c.template_lang || "es",
  templateParams: (() => {
    try {
      return JSON.parse(c.template_params || "[]").join("\n");
    } catch (e) {
      return "";
    }
  })(),
  previewText: c.preview_text || "",
  botContext: c.bot_context || "",
  status: c.status,
});

const tagList = (text) => String(text || "").split(",").map((x) => x.trim()).filter(Boolean);

/**
 * Campañas de venta en línea: plantilla aprobada en Meta + segmento por etiquetas. Cuando el cliente contesta,
 * el chatbot usa el «contexto para el bot» de la campaña para responder sobre la promoción.
 */
function WaCampaignsTab() {
  const [campaigns, setCampaigns] = useState([]);
  const [tags, setTags] = useState([]);
  const [form, setForm] = useState(null);
  const [audience, setAudience] = useState(null);
  const [when, setWhen] = useState("now");
  const [scheduleAt, setScheduleAt] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [list, tagRows] = await Promise.all([getWaCampaigns(), getWaTags()]);
      setCampaigns(list || []);
      setTags(tagRows || []);
    } catch (err) {
      showError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!form) return undefined;
    const timer = setTimeout(async () => {
      try {
        setAudience(await getWaAudience(form.segmentTags, form.segmentMode));
      } catch (e) {
        setAudience(null);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [form?.segmentTags, form?.segmentMode]);

  const open = (value) => {
    setForm(value);
    setWhen("now");
    setScheduleAt("");
  };

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const editable = !form?.status || ["BORRADOR", "PROGRAMADA"].includes(form.status);
  const selectedTags = tagList(form?.segmentTags);

  const toggleTag = (tag) => {
    if (!editable) return;
    const next = selectedTags.includes(tag) ? selectedTags.filter((t) => t !== tag) : [...selectedTags, tag];
    setForm({ ...form, segmentTags: next.join(", ") });
  };

  const save = async (quiet) => {
    setBusy(true);
    try {
      const saved = await saveWaCampaign(form.id, form);
      setForm(fromRow(saved));
      if (!quiet) showSuccess("Campaña guardada.");
      load();
      return saved;
    } catch (err) {
      showError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const launch = async () => {
    const saved = await save(true);
    if (!saved) return;
    if (!window.confirm(`¿Enviar ahora a ${audience?.withOptIn ?? "los"} contactos con permiso?`)) return;
    setBusy(true);
    try {
      const result = await launchWaCampaign(saved.id);
      showSuccess(`Campaña en cola para ${result.total_recipients} contactos.`);
      setForm(null);
      load();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const schedule = async () => {
    if (!scheduleAt) {
      showError("Elige fecha y hora.");
      return;
    }
    const saved = await save(true);
    if (!saved) return;
    try {
      await scheduleWaCampaign(saved.id, scheduleAt);
      showSuccess("Campaña programada.");
      setForm(null);
      load();
    } catch (err) {
      showError(err.message);
    }
  };

  const cancel = async (c) => {
    if (!window.confirm(`¿Cancelar «${c.name}»? Lo que esté en cola no saldrá.`)) return;
    try {
      await cancelWaCampaign(c.id);
      load();
    } catch (err) {
      showError(err.message);
    }
  };

  const firstParam = tagList(String(form?.templateParams || "").replace(/\n/g, ","))[0];
  const preview = String(form?.previewText || "").replace(/\{nombre\}/g, "María") ||
    "Escribe el texto de la plantilla para ver cómo le llega al cliente.";

  return (
    <div>
      <div className="wa-card-head">
        <div className="wa-help" style={{ maxWidth: 760 }}>
          Las campañas salen por el número de venta en línea (PBX) con una plantilla aprobada por Meta y solo a contactos con
          permiso. Las respuestas las contesta el asistente con el contexto de la campaña.
        </div>
        <button type="button" className="wa-btn primary" onClick={() => open({ ...EMPTY })}>Nueva campaña</button>
      </div>

      <div className="wa-card flush">
        <div className="wa-table-wrap">
          <table className="wa-table">
            <thead>
              <tr>
                <th>Campaña</th>
                <th>Segmento</th>
                <th>Plantilla</th>
                <th>Estado</th>
                <th className="num">Audiencia</th>
                <th className="num">Enviados</th>
                <th className="num">Entregados</th>
                <th className="num">Leídos</th>
                <th className="num">Respondieron</th>
                <th className="num">Fallidos</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {campaigns.length === 0 && (
                <tr><td colSpan={11} className="empty">Sin campañas. Crea la primera con «Nueva campaña».</td></tr>
              )}
              {campaigns.map((c) => {
                const st = STATUS[c.status] || [c.status, ""];
                return (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.name}</strong>
                      <div className="sub">
                        {c.channel === "KIOSCO" ? "Número kioscos" : "PBX venta en línea"} ·{" "}
                        {c.status === "PROGRAMADA" ? `programada ${formatWaDate(c.scheduled_at)}` : formatWaDate(c.launched_at || c.created_at)}
                      </div>
                    </td>
                    <td>
                      <div className="wa-tags">{splitWaTags(c.segment_tags).map((t) => <span key={t} className="wa-tag">{t}</span>)}</div>
                      <span className="sub">{c.segment_mode === "ALL" ? "todas" : "cualquiera"}</span>
                    </td>
                    <td>{c.template_name}</td>
                    <td><span className={`wa-pill ${st[1]}`}>{st[0]}</span></td>
                    <td className="num">{c.total_recipients || "—"}</td>
                    <td className="num">{c.sent}</td>
                    <td className="num">{c.delivered}</td>
                    <td className="num">{c.read_count}</td>
                    <td className="num">{c.replied}</td>
                    <td className="num">{c.failed}</td>
                    <td className="text-nowrap">
                      <button type="button" className="wa-link mr-3" onClick={() => open(fromRow(c))}>
                        {["BORRADOR", "PROGRAMADA"].includes(c.status) ? "Editar" : "Contexto del bot"}
                      </button>
                      {["BORRADOR", "PROGRAMADA", "ENVIADA"].includes(c.status) && (
                        <button type="button" className="wa-link danger" onClick={() => cancel(c)}>Cancelar</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={Boolean(form)} toggle={() => setForm(null)} size="xl" className="wa-center">
        <ModalHeader toggle={() => setForm(null)}>{form?.id ? form.name || "Campaña" : "Nueva campaña"}</ModalHeader>
        {form && (
          <ModalBody>
            <div className="wa-split">
              <div className="main wa-stack">
                <div className="wa-grid">
                  <div className="wa-field">
                    <label htmlFor="wa-c-name">Nombre</label>
                    <Input id="wa-c-name" value={form.name} onChange={set("name")} disabled={!editable} placeholder="Ej. Temporada navideña · cinchos" />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-c-ch">Sale por</label>
                    <Input id="wa-c-ch" type="select" value={form.channel} onChange={set("channel")} disabled={!editable}>
                      <option value="VENTA_LINEA">PBX venta en línea</option>
                      <option value="KIOSCO">Número kioscos</option>
                    </Input>
                  </div>
                </div>

                <div className="wa-field">
                  <div className="wa-switch-row">
                    <span className="wa-label">Segmento por etiquetas</span>
                    <div className="wa-seg sm" role="group" aria-label="El contacto debe tener">
                      {[["ANY", "Cualquiera"], ["ALL", "Todas"]].map(([k, l]) => (
                        <button key={k} type="button" className={form.segmentMode === k ? "is-on" : ""} aria-pressed={form.segmentMode === k}
                          disabled={!editable} onClick={() => setForm({ ...form, segmentMode: k })}>
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="wa-chips">
                    {tags.slice(0, 24).map((t) => (
                      <button key={t.tag} type="button" className={`wa-chip accent ${selectedTags.includes(t.tag) ? "is-on" : ""}`}
                        aria-pressed={selectedTags.includes(t.tag)} disabled={!editable} onClick={() => toggleTag(t.tag)}>
                        {t.tag}<span className="n">{t.n}</span>
                      </button>
                    ))}
                  </div>
                  <Input value={form.segmentTags} onChange={set("segmentTags")} disabled={!editable} aria-label="Etiquetas separadas por coma"
                    placeholder="O escríbelas separadas por coma" />
                  <div className="wa-banner ok">
                    {audience
                      ? `${audience.withOptIn} contactos con permiso (de ${audience.total} en el segmento)`
                      : "Elige al menos una etiqueta"}
                  </div>
                </div>

                <div className="wa-grid three">
                  <div className="wa-field">
                    <label htmlFor="wa-c-tpl">Plantilla aprobada en Meta</label>
                    <Input id="wa-c-tpl" value={form.templateName} onChange={set("templateName")} disabled={!editable} placeholder="promo_temporada" />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-c-lang">Idioma</label>
                    <Input id="wa-c-lang" value={form.templateLang} onChange={set("templateLang")} disabled={!editable} />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-c-par">Variables (una por línea)</label>
                    <Input id="wa-c-par" type="textarea" rows={2} value={form.templateParams} onChange={set("templateParams")} disabled={!editable} />
                  </div>
                </div>
                <div className="wa-hint">
                  La variable 1 suele ser {"{nombre}"} (primer nombre del contacto){firstParam && firstParam !== "{nombre}" ? `; ahora es «${firstParam}»` : ""}.
                  Cada contacto que la recibe queda con la etiqueta CAMPANA_número.
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-c-prev">Texto de la plantilla (para la conversación y el bot)</label>
                  <Input id="wa-c-prev" type="textarea" rows={2} value={form.previewText} onChange={set("previewText")} disabled={!editable}
                    placeholder="Hola {nombre}, esta semana los cinchos de cuero tienen 20% de descuento…" />
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-c-ctx">Contexto para el bot</label>
                  <Input id="wa-c-ctx" type="textarea" rows={3} value={form.botContext} onChange={set("botContext")}
                    placeholder="Qué incluye la promo, precios, vigencia, condiciones y cómo se compra." />
                  <span className="wa-hint">Se puede ajustar aunque la campaña ya se haya enviado.</span>
                </div>
              </div>

              <div className="side">
                <div className="wa-field">
                  <span className="wa-label">Así le llega</span>
                  <div className="wa-preview"><div className="msg">{preview}</div></div>
                </div>
                {editable && (
                  <div className="wa-field">
                    <span className="wa-label">Envío</span>
                    <div className="wa-seg" role="group" aria-label="Cuándo enviar">
                      {[["now", "Enviar ahora"], ["later", "Programar"]].map(([k, l]) => (
                        <button key={k} type="button" className={when === k ? "is-on" : ""} aria-pressed={when === k} onClick={() => setWhen(k)}>
                          {l}
                        </button>
                      ))}
                    </div>
                    {when === "later" && (
                      <>
                        <label htmlFor="wa-c-at" className="wa-hint mt-1">Fecha y hora</label>
                        <Input id="wa-c-at" type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} />
                      </>
                    )}
                  </div>
                )}
                <div className="wa-banner warn">En modo PRUEBA solo sale a los números de prueba; en Apagado queda en cola.</div>
              </div>
            </div>
          </ModalBody>
        )}
        <ModalFooter>
          <button type="button" className="wa-btn" onClick={() => save(false)} disabled={busy}>
            {busy ? <Spinner size="sm" /> : editable ? "Guardar borrador" : "Guardar contexto"}
          </button>
          {editable && (
            <button type="button" className="wa-btn primary" onClick={when === "later" ? schedule : launch} disabled={busy}>
              {when === "later" ? "Programar campaña" : "Enviar ahora"}
            </button>
          )}
        </ModalFooter>
      </Modal>
    </div>
  );
}

export default WaCampaignsTab;
