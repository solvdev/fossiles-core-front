import React, { useCallback, useEffect, useState } from "react";
import { Input } from "reactstrap";
import { createStoreTemplate, getStoreTemplates, getWaSettings, saveWaSettings } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const KEYS = ["STORE_NOTIFY_ORDER", "STORE_ORDER_TEMPLATE", "STORE_NOTIFY_GUIDE", "STORE_GUIDE_TEMPLATE", "STORE_EMAIL_ORDER", "STORE_EMAIL_GUIDE",
  "STORE_ORDER_TEMPLATE_TEXT", "STORE_GUIDE_TEMPLATE_TEXT",
  "STORE_NOTIFY_ASK_CARD", "STORE_ASK_CARD_TEMPLATE", "STORE_ASK_CARD_TEMPLATE_TEXT",
  "STORE_NOTIFY_ASK_COD", "STORE_ASK_COD_TEMPLATE", "STORE_ASK_COD_TEMPLATE_TEXT",
  "STORE_NOTIFY_CONFIRMED", "STORE_CONFIRMED_TEMPLATE", "STORE_CONFIRMED_TEMPLATE_TEXT", "STORE_EMAIL_CONFIRMED", "STORE_EMAIL_INVOICE", "STORE_EMAIL_CANCELLED",
  "STORE_NOTIFY_CANCELLED", "STORE_CANCELLED_TEMPLATE", "STORE_CANCELLED_TEMPLATE_TEXT",
  "STORE_UNPAID_TEMPLATE", "STORE_UNPAID_TEMPLATE_TEXT",
  "STORE_ASK_PAY_TEMPLATE", "STORE_ASK_PAY_TEMPLATE_TEXT",
  "STORE_NOTIFY_INVOICE", "STORE_INVOICE_TEMPLATE", "STORE_INVOICE_TEMPLATE_TEXT",
  "STORE_SMTP_HOST", "STORE_SMTP_PORT", "STORE_SMTP_USER", "STORE_SMTP_PASSWORD", "STORE_SMTP_FROM_NAME"];
const TEMPLATE_KEY = { STORE_NOTIFY_ASK_CARD: "ASK_CARD", STORE_NOTIFY_ASK_COD: "ASK_COD", STORE_NOTIFY_ORDER: "ORDER", STORE_NOTIFY_CONFIRMED: "CONFIRMED", STORE_NOTIFY_GUIDE: "GUIDE",
  STORE_NOTIFY_CANCELLED: "CANCELLED", STORE_NOTIFY_INVOICE: "INVOICE", UNPAID: "UNPAID", ASK_PAY: "ASK_PAY" };
// Avisos que no salen solos: los manda una persona con un botón.
const MANUAL = ["UNPAID", "ASK_PAY"];
const TEXT_KEY = { STORE_NOTIFY_ASK_CARD: "STORE_ASK_CARD_TEMPLATE_TEXT", STORE_NOTIFY_ASK_COD: "STORE_ASK_COD_TEMPLATE_TEXT",
  STORE_NOTIFY_ORDER: "STORE_ORDER_TEMPLATE_TEXT", STORE_NOTIFY_CONFIRMED: "STORE_CONFIRMED_TEMPLATE_TEXT",
  STORE_NOTIFY_GUIDE: "STORE_GUIDE_TEMPLATE_TEXT", STORE_NOTIFY_CANCELLED: "STORE_CANCELLED_TEMPLATE_TEXT", UNPAID: "STORE_UNPAID_TEMPLATE_TEXT",
  ASK_PAY: "STORE_ASK_PAY_TEMPLATE_TEXT", STORE_NOTIFY_INVOICE: "STORE_INVOICE_TEMPLATE_TEXT" };
// Avisos por correo: título y cuándo sale cada uno.
const EMAILS = [
  ["STORE_EMAIL_ORDER", "Recibimos tu pedido", "Al entrar el pedido, con productos, total y enlace de seguimiento."],
  ["STORE_EMAIL_CONFIRMED", "Tu pedido está confirmado", "Cuando venta en línea confirma el pedido."],
  ["STORE_EMAIL_GUIDE", "Tu pedido va en camino", "Cuando el pedido ya tiene guía."],
  ["STORE_EMAIL_CANCELLED", "Tu pedido fue cancelado", "Al descartar un pedido por confirmar, o al cancelar o anular su venta."],
  ["STORE_EMAIL_INVOICE", "Tu factura electrónica", "Sale sola al emitir en Core la factura del pedido, a su NIT o como consumidor final."],
];
// Datos de muestra para la vista previa (los mismos que ve Meta al revisar).
const EXAMPLE = { INVOICE: ["María", "A1B2C3D4-1234567890", "Q 619.00"], ASK_PAY: ["María", "Q 317.00", "número de boleta o de transferencia"], ASK_CARD: ["María", "W261221-C8102C99", "Q 334.00"],
  ASK_COD: ["María", "W261221-C8102C99", "Q 334.00", "11 calle 15-25 zona 3, Villa Nueva, Guatemala"], ORDER: ["María", "W261221-C8102C99", "pago contra entrega"], CONFIRMED: ["María", "W261221-C8102C99"], CANCELLED: ["María", "W261221-C8102C99"], UNPAID: ["María", "Bolso Dama Angela, Billetera Edward", "https://fossilescorp.com/carrito"], GUIDE: ["María", "W261221-C8102C99", "Cargo Expreso", "123456789"] };
const preview = (text, values) => (text || "").replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => values[Number(n) - 1] ?? "");
const STATUS = {
  APPROVED: ["Aprobada en Meta", "#15803d"],
  PENDING: ["En revisión de Meta", "#b45309"],
  IN_APPEAL: ["En revisión de Meta", "#b45309"],
  REJECTED: ["Rechazada por Meta", "#b91c1c"],
  PAUSED: ["Pausada por Meta", "#b91c1c"],
  DISABLED: ["Desactivada por Meta", "#b91c1c"],
  NO_EXISTE: ["Todavía no existe en Meta", "#6b7280"],
  SIN_DATOS: ["Falta configurar WhatsApp", "#b91c1c"],
  ERROR: ["No se pudo consultar", "#b91c1c"],
};
// Los ajustes vienen en «values»; la contraseña llega oculta y aquí va vacía (vacía = no cambiarla).
const pick = (res) => Object.fromEntries(KEYS.map((k) => [k, k === "STORE_SMTP_PASSWORD" ? "" : String(res?.values?.[k] ?? "")]));

/**
 * Avisos por WhatsApp al cliente de la página: «recibimos tu pedido» y «va en camino con guía». Son plantillas que
 * deben estar aprobadas en Meta con ese mismo nombre; salen con el modo de envío de WhatsApp (Apagado / Prueba / En vivo).
 */
function StoreNotices() {
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState(null);
  const [hasPassword, setHasPassword] = useState(false);
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await getWaSettings();
      const s = pick(res);
      setHasPassword(Boolean(res?.secretsSet?.STORE_SMTP_PASSWORD));
      setSaved(s);
      setForm(s);
    } catch (e) {
      // Sin acceso a WhatsApp el recuadro simplemente no aparece.
      setForm(null);
      return;
    }
    try {
      setTemplates(await getStoreTemplates());
    } catch (e) {
      setTemplates(null);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!form || !saved) return null;

  const on = (key) => form[key] === "true";
  const dirty = KEYS.some((k) => form[k] !== saved[k]);

  const save = async () => {
    if ((on("STORE_NOTIFY_ASK_CARD") && !form.STORE_ASK_CARD_TEMPLATE.trim()) || (on("STORE_NOTIFY_ASK_COD") && !form.STORE_ASK_COD_TEMPLATE.trim())
      || (on("STORE_NOTIFY_ORDER") && !form.STORE_ORDER_TEMPLATE.trim()) || (on("STORE_NOTIFY_GUIDE") && !form.STORE_GUIDE_TEMPLATE.trim())) {
      showError("Escribe el nombre de la plantilla aprobada en Meta.");
      return;
    }
    setBusy(true);
    try {
      const res = await saveWaSettings(form);
      const s = pick(res);
      setHasPassword(Boolean(res?.secretsSet?.STORE_SMTP_PASSWORD));
      setSaved(s);
      setForm(s);
      showSuccess("Avisos guardados.");
      getStoreTemplates().then(setTemplates).catch(() => {});
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const sendToMeta = async (t) => {
    const question = t.status === "NO_EXISTE"
      ? "¿Mandar esta plantilla a Meta para aprobación? Suele tardar unos minutos."
      : "¿Mandar el texto nuevo a Meta? Meta lo vuelve a revisar; mientras tanto sigue saliendo el texto aprobado.";
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      setTemplates(await createStoreTemplate(t.key));
      showSuccess("Enviado a Meta. Queda en revisión.");
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const metaState = (flag, template) => {
    const t = (templates || []).find((x) => x.key === TEMPLATE_KEY[flag]);
    if (!t) return null;
    const textKey = TEXT_KEY[flag];
    const [label, color] = STATUS[t.status] || [t.status, "#6b7280"];
    const draft = form[textKey] || t.text;
    const unsaved = form[template] !== saved[template] || form[textKey] !== saved[textKey];
    const exists = !["NO_EXISTE", "SIN_DATOS", "ERROR"].includes(t.status);
    const canSend = t.status === "NO_EXISTE" || (exists && t.differs);
    return (
      <>
        <label htmlFor={`sn-text-${flag}`} style={{ marginTop: 8 }}>Texto del mensaje (borrador)</label>
        <Input id={`sn-text-${flag}`} type="textarea" rows={5} value={draft} maxLength={1024} disabled={busy}
          onChange={(e) => setForm({ ...form, [textKey]: e.target.value })} />
        <span className="wa-hint">
          Puedes usar emojis y *negrita*. Variables: {t.variables.map((v, i) => `{{${i + 1}}} = ${v}`).join(", ")}. Deben ir todas,
          y el texto no puede empezar ni terminar con una variable.
        </span>
        <div style={{ background: "#e7f8ee", border: "1px solid #cdebd8", borderRadius: 8, padding: "8px 12px", marginTop: 6, whiteSpace: "pre-wrap" }}>
          <div className="wa-hint" style={{ marginBottom: 2 }}>Así le llega al cliente</div>
          {preview(draft, EXAMPLE[t.key])}
          {t.button && <div style={{ borderTop: "1px solid #cdebd8", marginTop: 8, paddingTop: 6, textAlign: "center", color: "#0b6bcb", fontWeight: 600 }}>↗ {t.button}</div>}
        </div>
        {t.button && <span className="wa-hint">El botón «{t.button}» lo pone el sistema con el enlace de cada factura; no se escribe en el texto.</span>}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <span style={{ color, fontWeight: 600 }}>● {label}</span>
          {canSend && (
            <button type="button" className="wa-btn" disabled={busy || unsaved || Boolean(t.problem)} onClick={() => sendToMeta(t)}
              title={unsaved ? "Guarda primero el borrador" : undefined}>
              {t.status === "NO_EXISTE" ? "Enviar a Meta para aprobación" : "Enviar el texto nuevo a Meta"}
            </button>
          )}
          {unsaved && canSend && <span className="wa-hint">Guarda el borrador antes de enviarlo.</span>}
          {exists && t.differs && !unsaved && <span className="wa-hint">El borrador es distinto al texto que tiene Meta.</span>}
          {t.detail && <span className="wa-hint">{t.detail}</span>}
        </div>
        {t.problem && !unsaved && <span className="wa-hint" style={{ color: "#b91c1c" }}>{t.problem}</span>}
      </>
    );
  };

  const toggle = (flag) => setForm({ ...form, [flag]: on(flag) ? "false" : "true" });

  // Un aviso por fila: interruptor, cuándo sale y cómo está en Meta. «Editar» abre el nombre y el texto de la plantilla.
  const notice = (flag, template, title, hint) => {
    const t = (templates || []).find((x) => x.key === TEMPLATE_KEY[flag]);
    const [label, color] = t ? (STATUS[t.status] || [t.status, "#6b7280"]) : [null, null];
    const isOpen = open === flag;
    return (
      <div className={`sn-item ${isOpen ? "is-open" : ""}`} key={flag}>
        <div className="sn-head">
          {MANUAL.includes(flag)
            ? <span className="sn-manual">Manual</span>
            : <button type="button" className={`wa-switch ${on(flag) ? "is-on" : ""}`} aria-pressed={on(flag)} aria-label={title}
                disabled={busy} onClick={() => toggle(flag)} />}
          <div className="sn-text">
            <span className="wa-label">{title}</span>
            <span className="wa-hint">{hint}</span>
          </div>
          {label && <span className="sn-status" style={{ color }}>● {label}</span>}
          <button type="button" className="wa-btn sm" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : flag)}>
            {isOpen ? "Cerrar" : "Editar"}
          </button>
        </div>
        {isOpen && (
          <div className="sn-body">
            <div className="wa-field">
              <label htmlFor={`sn-name-${flag}`}>Nombre de la plantilla en Meta</label>
              <Input id={`sn-name-${flag}`} value={form[template]} maxLength={80} disabled={busy}
                onChange={(e) => setForm({ ...form, [template]: e.target.value.trim().toLowerCase() })} />
              {metaState(flag, template)}
            </div>
          </div>
        )}
      </div>
    );
  };

  const saveBar = (
    <div className="st-actions">
      <button type="button" className="wa-btn primary" disabled={busy || !dirty} onClick={save}>Guardar avisos</button>
      <button type="button" className="wa-btn" disabled={busy} onClick={load}>Actualizar estado</button>
      {dirty && <span className="wa-hint">Hay cambios sin guardar.</span>}
    </div>
  );

  return (
    <>
      <div className="wa-card st-form">
        <div>
          <h5>Avisos por WhatsApp al cliente</h5>
          <div className="wa-hint">
            Mensajes automáticos a quien compra en la página. Con «Editar» escribes el texto y lo guardas como borrador; no va a
            Meta hasta que lo envíes a aprobación. Enciende el aviso cuando la plantilla ya esté aprobada.
          </div>
        </div>
        <div className="sn-list">
          {notice("STORE_NOTIFY_ORDER", "STORE_ORDER_TEMPLATE", "Recibimos tu pedido", "Al entrar el pedido.")}
          {notice("STORE_NOTIFY_ASK_CARD", "STORE_ASK_CARD_TEMPLATE", "Pedir el número de autorización",
            "Al entrar un pedido pagado con tarjeta, en lugar de «Recibimos tu pedido». La respuesta aparece en el pedido por confirmar.")}
          {notice("STORE_NOTIFY_ASK_COD", "STORE_ASK_COD_TEMPLATE", "Pedir que confirme su dirección",
            "Al entrar un pedido contra entrega, en lugar de «Recibimos tu pedido».")}
          {notice("STORE_NOTIFY_CONFIRMED", "STORE_CONFIRMED_TEMPLATE", "Tu pedido ha sido confirmado", "Cuando venta en línea confirma el pedido.")}
          {notice("STORE_NOTIFY_GUIDE", "STORE_GUIDE_TEMPLATE", "Tu pedido va en camino", "Cuando el pedido ya tiene guía.")}
          {notice("STORE_NOTIFY_CANCELLED", "STORE_CANCELLED_TEMPLATE", "Tu pedido fue cancelado",
            "Al descartar un pedido por confirmar, o al cancelar o anular su venta.")}
          {notice("STORE_NOTIFY_INVOICE", "STORE_INVOICE_TEMPLATE", "Tu factura electrónica",
            "Al generar la factura FEL de una venta en línea, con botón para verla. Sin plantilla aprobada solo le llega a quien escribió en las últimas 24 horas.")}
          {notice("UNPAID", "STORE_UNPAID_TEMPLATE", "Dejaste tu pedido sin terminar",
            "No sale sola: la envía venta en línea desde la pestaña Sin terminar. Meta la revisa como plantilla de marketing.")}
          {notice("ASK_PAY", "STORE_ASK_PAY_TEMPLATE", "Pedir la boleta o la autorización",
            "No sale sola: la envía venta en línea con el botón del pedido del bot por confirmar, para quien pidió por el chat y no mandó su pago.")}
        </div>
        {saveBar}
      </div>

      <div className="wa-card st-form">
        <div>
          <h5>Avisos por correo al cliente</h5>
          <div className="wa-hint">
            Salen por el buzón de la tienda, aparte del correo de avisos internos de Core, y solo si el cliente escribió su
            correo al comprar. Cada envío queda en la pestaña Correos.
          </div>
        </div>
        <div className="sn-list">
          {EMAILS.map(([flag, title, hint]) => (
            <div className="sn-item" key={flag}>
              <div className="sn-head">
                <button type="button" className={`wa-switch ${on(flag) ? "is-on" : ""}`} aria-pressed={on(flag)} aria-label={title}
                  disabled={busy} onClick={() => toggle(flag)} />
                <div className="sn-text">
                  <span className="wa-label">{title}</span>
                  <span className="wa-hint">{hint}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="sn-section">
          <span className="wa-label">Buzón de salida de la tienda</span>
          <div className="wa-hint">
            El buzón desde el que salen esos correos, por ejemplo pedidos@fossilescorp.com. Los datos los da quien aloja el correo.
          </div>
        </div>
        <div className="st-two">
          <div className="wa-field">
            <label htmlFor="sn-smtp-user">Correo del buzón</label>
            <Input id="sn-smtp-user" type="email" value={form.STORE_SMTP_USER} maxLength={120} disabled={busy} placeholder="pedidos@fossilescorp.com"
              onChange={(e) => setForm({ ...form, STORE_SMTP_USER: e.target.value.trim() })} />
          </div>
          <div className="wa-field">
            <label htmlFor="sn-smtp-pass">Contraseña del buzón</label>
            <Input id="sn-smtp-pass" type="password" autoComplete="new-password" value={form.STORE_SMTP_PASSWORD} maxLength={200} disabled={busy}
              placeholder={hasPassword ? "Ya guardada. Escribe solo para cambiarla" : ""}
              onChange={(e) => setForm({ ...form, STORE_SMTP_PASSWORD: e.target.value })} />
          </div>
          <div className="wa-field">
            <label htmlFor="sn-smtp-host">Servidor de salida (SMTP)</label>
            <Input id="sn-smtp-host" value={form.STORE_SMTP_HOST} maxLength={120} disabled={busy} placeholder="smtp.bizmail.yahoo.com"
              onChange={(e) => setForm({ ...form, STORE_SMTP_HOST: e.target.value.trim() })} />
          </div>
          <div className="wa-field">
            <label htmlFor="sn-smtp-port">Puerto</label>
            <Input id="sn-smtp-port" value={form.STORE_SMTP_PORT} maxLength={5} disabled={busy} placeholder="465"
              onChange={(e) => setForm({ ...form, STORE_SMTP_PORT: e.target.value.replace(/\D/g, "") })} />
            <span className="wa-hint">465 usa SSL; cualquier otro (587) usa STARTTLS.</span>
          </div>
          <div className="wa-field">
            <label htmlFor="sn-smtp-name">Nombre que ve el cliente</label>
            <Input id="sn-smtp-name" value={form.STORE_SMTP_FROM_NAME} maxLength={60} disabled={busy} placeholder="Fossiles"
              onChange={(e) => setForm({ ...form, STORE_SMTP_FROM_NAME: e.target.value })} />
          </div>
        </div>
        {saveBar}
      </div>
    </>
  );
}

export default StoreNotices;
