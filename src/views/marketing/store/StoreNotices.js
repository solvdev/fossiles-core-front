import React, { useCallback, useEffect, useState } from "react";
import { Input } from "reactstrap";
import { createStoreTemplate, getStoreTemplates, getWaSettings, saveWaSettings } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const KEYS = ["STORE_NOTIFY_ORDER", "STORE_ORDER_TEMPLATE", "STORE_NOTIFY_GUIDE", "STORE_GUIDE_TEMPLATE", "STORE_EMAIL_ORDER", "STORE_EMAIL_GUIDE"];
const TEMPLATE_KEY = { STORE_NOTIFY_ORDER: "ORDER", STORE_NOTIFY_GUIDE: "GUIDE" };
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
const pick = (all) => Object.fromEntries(KEYS.map((k) => [k, String(all?.[k] ?? "")]));

/**
 * Avisos por WhatsApp al cliente de la página: «recibimos tu pedido» y «va en camino con guía». Son plantillas que
 * deben estar aprobadas en Meta con ese mismo nombre; salen con el modo de envío de WhatsApp (Apagado / Prueba / En vivo).
 */
function StoreNotices() {
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState(null);

  const load = useCallback(async () => {
    try {
      const s = pick(await getWaSettings());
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
    if ((on("STORE_NOTIFY_ORDER") && !form.STORE_ORDER_TEMPLATE.trim()) || (on("STORE_NOTIFY_GUIDE") && !form.STORE_GUIDE_TEMPLATE.trim())) {
      showError("Escribe el nombre de la plantilla aprobada en Meta.");
      return;
    }
    setBusy(true);
    try {
      await saveWaSettings(form);
      setSaved(form);
      showSuccess("Avisos guardados.");
      getStoreTemplates().then(setTemplates).catch(() => {});
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const createInMeta = async (key) => {
    if (!window.confirm("¿Crear esta plantilla en Meta? Meta la revisa antes de aprobarla; suele tardar unos minutos.")) return;
    setBusy(true);
    try {
      setTemplates(await createStoreTemplate(key));
      showSuccess("Plantilla enviada a Meta. Queda en revisión.");
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const metaState = (flag, template) => {
    const t = (templates || []).find((x) => x.key === TEMPLATE_KEY[flag]);
    if (!t) return null;
    const [label, color] = STATUS[t.status] || [t.status, "#6b7280"];
    const unsaved = form[template] !== saved[template];
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
        <span style={{ color, fontWeight: 600 }}>● {label}</span>
        {t.status === "NO_EXISTE" && (
          <button type="button" className="wa-btn" disabled={busy || unsaved} onClick={() => createInMeta(t.key)}
            title={unsaved ? "Guarda primero el nombre" : undefined}>
            Crear plantilla en Meta
          </button>
        )}
        {t.detail && <span className="wa-hint">{t.detail}</span>}
        {t.status === "NO_EXISTE" && <span className="wa-hint">Texto: «{t.text}»</span>}
      </div>
    );
  };

  const row = (flag, template, title, hint) => (
    <div className="wa-field">
      <label htmlFor={`sn-${flag}`}>
        <input id={`sn-${flag}`} type="checkbox" checked={on(flag)} disabled={busy} style={{ marginRight: 8 }}
          onChange={(e) => setForm({ ...form, [flag]: e.target.checked ? "true" : "false" })} />
        {title}
      </label>
      <Input aria-label={`Plantilla de ${title}`} value={form[template]} maxLength={80} disabled={busy || !on(flag)}
        onChange={(e) => setForm({ ...form, [template]: e.target.value.trim().toLowerCase() })} />
      <span className="wa-hint">{hint}</span>
      {metaState(flag, template)}
    </div>
  );

  return (
    <div className="wa-card st-form">
      <strong>Avisos por WhatsApp al cliente</strong>
      <div className="wa-hint">
        Mensajes automáticos a quien compra en la página. Cada uno necesita su plantilla aprobada en Meta con el nombre que
        escribas aquí; la puedes crear con el botón. Enciende el aviso cuando la plantilla ya esté aprobada.
      </div>
      <div className="st-two">
        {row("STORE_NOTIFY_ORDER", "STORE_ORDER_TEMPLATE", "Recibimos tu pedido",
          "Al entrar el pedido. Variables: nombre, número de pedido y forma de pago.")}
        {row("STORE_NOTIFY_GUIDE", "STORE_GUIDE_TEMPLATE", "Tu pedido va en camino",
          "Cuando el pedido ya tiene guía. Variables: nombre, número de pedido, transporte y guía.")}
      </div>
      <strong style={{ display: "block", marginTop: 16 }}>Avisos por correo al cliente</strong>
      <div className="wa-hint">
        Salen por el correo de salida configurado en Core, solo si el cliente escribió su correo al comprar. Cada envío
        queda en la pestaña Correos.
      </div>
      <div className="st-two">
        {["STORE_EMAIL_ORDER", "STORE_EMAIL_GUIDE"].map((flag) => (
          <div className="wa-field" key={flag}>
            <label htmlFor={`sn-${flag}`}>
              <input id={`sn-${flag}`} type="checkbox" checked={on(flag)} disabled={busy} style={{ marginRight: 8 }}
                onChange={(e) => setForm({ ...form, [flag]: e.target.checked ? "true" : "false" })} />
              {flag === "STORE_EMAIL_ORDER" ? "Recibimos tu pedido" : "Tu pedido va en camino"}
            </label>
            <span className="wa-hint">
              {flag === "STORE_EMAIL_ORDER" ? "Al entrar el pedido, con productos, total y enlace de seguimiento." : "Cuando el pedido ya tiene guía."}
            </span>
          </div>
        ))}
      </div>
      <div className="st-actions">
        <button type="button" className="wa-btn primary" disabled={busy || !dirty} onClick={save}>Guardar avisos</button>
        <button type="button" className="wa-btn" disabled={busy} onClick={load}>Actualizar estado</button>
      </div>
    </div>
  );
}

export default StoreNotices;
