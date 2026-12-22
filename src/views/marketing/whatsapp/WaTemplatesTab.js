import React, { useCallback, useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { deleteWaTemplateDraft, getWaTemplates, saveWaTemplateDraft, submitWaTemplateDraft } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const STATUS = {
  APPROVED: ["Aprobada", "#15803d"],
  PENDING: ["En revisión", "#b45309"],
  IN_APPEAL: ["En revisión", "#b45309"],
  REJECTED: ["Rechazada", "#b91c1c"],
  PAUSED: ["Pausada", "#b91c1c"],
  DISABLED: ["Desactivada", "#b91c1c"],
};
const CATEGORY = { UTILITY: "Utilidad", MARKETING: "Marketing", AUTHENTICATION: "Autenticación" };
const EMPTY = { id: null, name: "", category: "UTILITY", language: "es", text: "", footer: "", examples: [] };

/** Cuántas variables usa el texto: la mayor {{n}}. */
const variableCount = (text) => Math.max(0, ...Array.from((text || "").matchAll(/\{\{\s*(\d+)\s*\}\}/g), (m) => Number(m[1])));
const preview = (text, examples) => (text || "").replace(/\{\{\s*(\d+)\s*\}\}/g, (all, n) => examples[Number(n) - 1] || all);

/**
 * Plantillas de WhatsApp: a la izquierda los borradores de Core y las plantillas que ya están en Meta; a la derecha
 * el editor con vista previa. Un borrador no sale de Core hasta que se manda a aprobación.
 */
function WaTemplatesTab() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [savedForm, setSavedForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getWaTemplates());
    } catch (e) {
      setData({ meta: [], drafts: [], error: e.message });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const edit = (draft) => {
    const f = { ...EMPTY, ...draft, examples: [...(draft.examples || [])] };
    setForm(f);
    setSavedForm(f);
  };

  /** Copia una plantilla de Meta a un borrador, para cambiarle el texto o usarla de base. */
  const fromMeta = (t) => {
    setForm({ ...EMPTY, name: t.name, category: CATEGORY[t.category] && t.category !== "AUTHENTICATION" ? t.category : "UTILITY",
      language: t.language, text: t.text, footer: t.footer || "" });
    setSavedForm(null);
  };

  const run = async (action, message) => {
    setBusy(true);
    try {
      const res = await action();
      setData(res);
      if (message) showSuccess(message);
      return res;
    } catch (e) {
      showError(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const res = await run(() => saveWaTemplateDraft(form), "Borrador guardado. Todavía no va a Meta.");
    const draft = res?.drafts?.find((d) => d.id === res.savedId);
    if (draft) edit(draft);
  };

  const submit = async () => {
    if (!window.confirm(`¿Mandar «${form.name}» a Meta para aprobación? Meta la revisa; suele tardar unos minutos.`)) return;
    const res = await run(() => submitWaTemplateDraft(form.id), "Enviada a Meta. Queda en revisión.");
    if (res) { setForm(null); setSavedForm(null); }
  };

  const remove = async () => {
    if (!window.confirm(`¿Borrar el borrador «${form.name}»? La plantilla de Meta, si existe, no se toca.`)) return;
    const res = await run(() => deleteWaTemplateDraft(form.id));
    if (res) { setForm(null); setSavedForm(null); }
  };

  if (!data) return <div className="wa-card"><Spinner size="sm" /> Cargando…</div>;

  const count = form ? variableCount(form.text) : 0;
  const dirty = form && JSON.stringify(form) !== JSON.stringify(savedForm);
  const existing = form && data.meta.find((t) => t.name === form.name.trim() && t.language === form.language);

  return (
    <div className="wa-chat" style={{ border: "1px solid var(--wa-line)", borderRadius: 8, overflow: "hidden" }}>
      <section className="wa-chat-list" aria-label="Plantillas">
        <div className="wa-chat-tools">
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="wa-btn primary" disabled={busy} onClick={() => edit(EMPTY)}>Nueva plantilla</button>
            <button type="button" className="wa-btn" disabled={busy} onClick={load}>Actualizar</button>
          </div>
        </div>
        <div className="wa-chat-items">
          {data.drafts.length > 0 && <div className="wa-hint" style={{ padding: "10px 14px 4px" }}>Borradores (solo en Core)</div>}
          {data.drafts.map((d) => (
            <button type="button" key={d.id} className={`wa-chat-item ${form?.id === d.id ? "is-on" : ""}`} onClick={() => edit(d)}>
              <span className="info">
                <span className="top"><span className="n">{d.name}</span><span className="time">Borrador</span></span>
                <span className="p">{d.text || "Sin texto"}</span>
              </span>
            </button>
          ))}
          <div className="wa-hint" style={{ padding: "10px 14px 4px" }}>En Meta</div>
          {data.error && <div className="wa-empty">No se pudieron consultar las plantillas de Meta. {data.error}</div>}
          {!data.error && data.meta.length === 0 && <div className="wa-empty">Todavía no hay plantillas en Meta.</div>}
          {data.meta.map((t) => {
            const [label, color] = STATUS[t.status] || [t.status, "#6b7280"];
            return (
              <button type="button" key={t.id} className="wa-chat-item" onClick={() => fromMeta(t)} title="Usar como base de un borrador">
                <span className="info">
                  <span className="top"><span className="n">{t.name}</span><span className="time" style={{ color, fontWeight: 600 }}>{label}</span></span>
                  <span className="p">{CATEGORY[t.category] || t.category} · {t.language}{t.hasExtras ? " · con encabezado o botones" : ""}</span>
                  <span className="p">{t.text}</span>
                  {t.rejectedReason && <span className="p" style={{ color: "#b91c1c" }}>Motivo de Meta: {t.rejectedReason}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </section>
      <section className="wa-thread" aria-label="Editor" style={{ overflow: "auto" }}>
        {!form && (
          <div className="wa-empty" style={{ margin: "auto", maxWidth: 460 }}>
            Crea una plantilla nueva o elige una de la lista para usarla de base. Lo que escribas queda como borrador en Core
            y no va a Meta hasta que lo envíes a aprobación.
          </div>
        )}
        {form && (
          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="wa-grid three">
              <div className="wa-field">
                <label htmlFor="tp-name">Nombre</label>
                <Input id="tp-name" value={form.name} maxLength={80} disabled={busy} placeholder="pedido_confirmado"
                  onChange={(e) => setForm({ ...form, name: e.target.value.toLowerCase().replace(/[\s-]+/g, "_").replace(/[^a-z0-9_]/g, "") })} />
                <span className="wa-hint">Minúsculas, números y guion bajo. Con este nombre se usa en campañas y avisos.</span>
              </div>
              <div className="wa-field">
                <label htmlFor="tp-cat">Tipo</label>
                <Input id="tp-cat" type="select" value={form.category} disabled={busy} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  <option value="UTILITY">Utilidad (avisos de un pedido o trámite)</option>
                  <option value="MARKETING">Marketing (promociones)</option>
                </Input>
                <span className="wa-hint">Marketing cuesta más por mensaje y solo va a quien aceptó promociones.</span>
              </div>
              <div className="wa-field">
                <label htmlFor="tp-lang">Idioma</label>
                <Input id="tp-lang" type="select" value={form.language} disabled={busy} onChange={(e) => setForm({ ...form, language: e.target.value })}>
                  <option value="es">Español (es)</option>
                  <option value="es_MX">Español de México (es_MX)</option>
                  <option value="en">Inglés (en)</option>
                </Input>
              </div>
            </div>
            <div className="wa-field">
              <label htmlFor="tp-text">Texto del mensaje</label>
              <Input id="tp-text" type="textarea" rows={7} value={form.text} maxLength={1024} disabled={busy}
                onChange={(e) => setForm({ ...form, text: e.target.value })} />
              <span className="wa-hint">
                Acepta emojis, saltos de línea y *negrita*. Para un dato que cambia en cada mensaje escribe {"{{1}}"}, {"{{2}}"}… seguidos
                y sin saltarte ninguno. El texto no puede empezar ni terminar con una variable. {form.text.length} de 1,024.
              </span>
            </div>
            {count > 0 && (
              <div className="wa-grid three">
                {Array.from({ length: count }, (_, i) => (
                  <div className="wa-field" key={i}>
                    <label htmlFor={`tp-ex-${i}`}>Ejemplo de {`{{${i + 1}}}`}</label>
                    <Input id={`tp-ex-${i}`} value={form.examples[i] || ""} maxLength={200} disabled={busy}
                      onChange={(e) => {
                        const examples = Array.from({ length: count }, (_x, k) => form.examples[k] || "");
                        examples[i] = e.target.value;
                        setForm({ ...form, examples });
                      }} />
                  </div>
                ))}
              </div>
            )}
            <div className="wa-field">
              <label htmlFor="tp-footer">Pie (opcional)</label>
              <Input id="tp-footer" value={form.footer} maxLength={60} disabled={busy} placeholder="Fossiles · fossilescorp.com"
                onChange={(e) => setForm({ ...form, footer: e.target.value })} />
            </div>
            <div style={{ background: "#e7f8ee", border: "1px solid #cdebd8", borderRadius: 8, padding: "10px 14px", whiteSpace: "pre-wrap", maxWidth: 420 }}>
              <div className="wa-hint" style={{ marginBottom: 4 }}>Así le llega al cliente</div>
              {preview(form.text, form.examples) || <span className="wa-hint">Escribe el texto para verlo aquí.</span>}
              {form.footer && <div className="wa-hint" style={{ marginTop: 6 }}>{form.footer}</div>}
            </div>
            {existing && (
              <span className="wa-hint">
                Ya existe «{existing.name}» en Meta. Al enviarlo se le cambia el texto: Meta lo revisa otra vez y mientras tanto sigue
                saliendo el aprobado. Meta permite pocos cambios por plantilla; si quieres conservar la actual, usa otro nombre.
                {existing.hasExtras ? " Ojo: la de Meta tiene encabezado o botones y aquí solo se edita cuerpo y pie; el cambio los quitaría." : ""}
              </span>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button type="button" className="wa-btn primary" disabled={busy || !dirty || !form.name} onClick={save}>Guardar borrador</button>
              <button type="button" className="wa-btn" disabled={busy || dirty || !form.id} onClick={submit}
                title={dirty || !form.id ? "Guarda primero el borrador" : undefined}>
                Enviar a Meta para aprobación
              </button>
              {form.id && <button type="button" className="wa-btn" disabled={busy} onClick={remove}>Borrar borrador</button>}
              <button type="button" className="wa-btn" disabled={busy} onClick={() => { setForm(null); setSavedForm(null); }}>Cerrar</button>
              {busy && <Spinner size="sm" />}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default WaTemplatesTab;
