import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { deleteWaQuickReply, getWaQuickReplies, saveWaQuickReply } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const MAX_BODY = 4096;
const BLANK = { id: null, shortcut: "", body: "" };

/** «/Envío a casa» → «envio-a-casa», igual que lo guarda el servidor (WaQuickReplyService.shortcut). */
export const quickReplyShortcut = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/^\/+/, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 30);

/**
 * Llena {nombre} (primer nombre) y {codigo} con los datos del cliente. Sin nombre, el saludo queda limpio; sin código se
 * deja {codigo} a la vista para que el asesor lo note antes de mandarlo.
 */
export const fillQuickReply = (body, { name, code } = {}) => {
  const first = String(name || "").trim().split(/\s+/)[0] || "";
  const text = first
    ? String(body || "").replace(/\{nombre\}/gi, first)
    : String(body || "").replace(/[ \t]*\{nombre\}/gi, "");
  return code ? text.replace(/\{codigo\}/gi, code) : text;
};

/** Crear, editar y borrar las respuestas rápidas del equipo. Se usa en Configuración y en la ventana del chat. */
function WaQuickReplies({ onChanged }) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getWaQuickReplies()
      .then((rows) => alive && setList(rows || []))
      .catch((err) => {
        if (!alive) return;
        setList([]);
        showError(err.message);
      });
    return () => {
      alive = false;
    };
  }, []);

  const changed = (rows) => {
    setList(rows || []);
    if (onChanged) onChanged(rows || []);
  };

  const shortcut = quickReplyShortcut(form.shortcut);
  const ready = shortcut && form.body.trim();

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      changed(await saveWaQuickReply({ id: form.id, shortcut, body: form.body }));
      showSuccess(`Respuesta /${shortcut} guardada.`);
      setForm(BLANK);
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row) => {
    if (!window.confirm(`¿Borrar la respuesta /${row.shortcut}? La dejan de ver todos los asesores.`)) return;
    setBusy(true);
    try {
      changed(await deleteWaQuickReply(row.id));
      if (form.id === row.id) setForm(BLANK);
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const wanted = search.trim().toLowerCase();
  const rows = (list || []).filter((r) => !wanted || r.shortcut.includes(wanted) || r.body.toLowerCase().includes(wanted));

  return (
    <div className="wa-qr">
      <div className="wa-qr-form">
        <div className="wa-card-title">{form.id ? `Editar /${shortcut || "…"}` : "Nueva respuesta"}</div>
        <div className="wa-field">
          <label htmlFor="wa-qr-shortcut">Nombre corto</label>
          <div className="wa-qr-name">
            <span aria-hidden="true">/</span>
            <Input id="wa-qr-shortcut" value={form.shortcut} maxLength={40} placeholder="envio" autoComplete="off"
              onChange={(e) => setForm({ ...form, shortcut: e.target.value.replace(/^\/+/, "") })} />
          </div>
          <span className="wa-hint">
            {shortcut ? <>En el chat se escribe <b>/{shortcut}</b>.</> : "Sin espacios ni tildes; algo fácil de recordar."}
          </span>
        </div>
        <div className="wa-field">
          <label htmlFor="wa-qr-body">Mensaje</label>
          <Input id="wa-qr-body" type="textarea" rows={7} maxLength={MAX_BODY} value={form.body}
            placeholder="Hola {nombre}, el envío tarda de 2 a 3 días hábiles…"
            onChange={(e) => setForm({ ...form, body: e.target.value })} />
          <div className="wa-qr-vars">
            <span className="wa-hint">Agregar:</span>
            {[["{nombre}", "Nombre del cliente"], ["{codigo}", "Código de cliente"]].map(([v, label]) => (
              <button key={v} type="button" className="wa-chip" onClick={() => setForm({ ...form, body: `${form.body}${v}` })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="d-flex" style={{ gap: 8 }}>
          <button type="button" className="wa-btn primary" onClick={save} disabled={!ready || busy}>
            {busy ? <Spinner size="sm" /> : form.id ? "Guardar cambios" : "Crear respuesta"}
          </button>
          {(form.id || form.shortcut || form.body) && (
            <button type="button" className="wa-btn" onClick={() => setForm(BLANK)} disabled={busy}>Cancelar</button>
          )}
        </div>
      </div>

      <div className="wa-qr-list">
        <label htmlFor="wa-qr-search" className="wa-sr">Buscar respuesta</label>
        <Input id="wa-qr-search" value={search} placeholder="Buscar respuesta" onChange={(e) => setSearch(e.target.value)} />
        {list === null && <div className="wa-empty"><Spinner size="sm" /></div>}
        {list !== null && rows.length === 0 && (
          <div className="wa-empty">{wanted ? "Ninguna coincide." : "Todavía no hay respuestas. Crea la primera."}</div>
        )}
        {rows.map((r) => (
          <div key={r.id} className={`wa-qr-row ${form.id === r.id ? "is-on" : ""}`}>
            <div className="top">
              <b>/{r.shortcut}</b>
              <span>
                <button type="button" className="wa-link" onClick={() => setForm({ id: r.id, shortcut: r.shortcut, body: r.body })}>Editar</button>
                <button type="button" className="wa-link danger" onClick={() => remove(r)} disabled={busy}>Borrar</button>
              </span>
            </div>
            <div className="body">{r.body}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default WaQuickReplies;
