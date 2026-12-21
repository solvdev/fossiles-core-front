import React, { useCallback, useEffect, useState } from "react";
import { Input } from "reactstrap";
import { getWaSettings, saveWaSettings } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const KEYS = ["STORE_NOTIFY_ORDER", "STORE_ORDER_TEMPLATE", "STORE_NOTIFY_GUIDE", "STORE_GUIDE_TEMPLATE"];
const pick = (all) => Object.fromEntries(KEYS.map((k) => [k, String(all?.[k] ?? "")]));

/**
 * Avisos por WhatsApp al cliente de la página: «recibimos tu pedido» y «va en camino con guía». Son plantillas que
 * deben estar aprobadas en Meta con ese mismo nombre; salen con el modo de envío de WhatsApp (Apagado / Prueba / En vivo).
 */
function StoreNotices() {
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = pick(await getWaSettings());
      setSaved(s);
      setForm(s);
    } catch (e) {
      // Sin acceso a WhatsApp el recuadro simplemente no aparece.
      setForm(null);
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
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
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
    </div>
  );

  return (
    <div className="wa-card st-form">
      <strong>Avisos por WhatsApp al cliente</strong>
      <div className="wa-hint">
        Mensajes automáticos a quien compra en la página. Cada uno necesita su plantilla aprobada en Meta con el nombre que
        escribas aquí; si la plantilla no existe, el mensaje queda con error en la cola de WhatsApp y el pedido no se afecta.
      </div>
      <div className="st-two">
        {row("STORE_NOTIFY_ORDER", "STORE_ORDER_TEMPLATE", "Recibimos tu pedido",
          "Al entrar el pedido. Variables: nombre, número de pedido y forma de pago.")}
        {row("STORE_NOTIFY_GUIDE", "STORE_GUIDE_TEMPLATE", "Tu pedido va en camino",
          "Cuando el pedido ya tiene guía. Variables: nombre, número de pedido, transporte y guía.")}
      </div>
      <div className="st-actions">
        <button type="button" className="wa-btn primary" disabled={busy || !dirty} onClick={save}>Guardar avisos</button>
      </div>
    </div>
  );
}

export default StoreNotices;
