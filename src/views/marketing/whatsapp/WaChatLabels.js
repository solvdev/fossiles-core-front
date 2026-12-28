import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { deleteWaChatLabel, getWaChatLabels, saveWaChatLabel } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const COLORS = [
  ["gray", "Gris"], ["green", "Verde"], ["blue", "Azul"], ["yellow", "Amarillo"], ["red", "Rojo"], ["purple", "Morado"], ["orange", "Naranja"],
];

function ColorDots({ value, onChange, disabled }) {
  return (
    <span className="wa-color-dots" role="group" aria-label="Color">
      {COLORS.map(([key, text]) => (
        <button key={key} type="button" disabled={disabled} title={text} aria-label={text} aria-pressed={value === key}
          className={`wa-color-dot c-${key} ${value === key ? "is-on" : ""}`} onClick={() => onChange(key)} />
      ))}
    </span>
  );
}

/** Una etiqueta del equipo: se le cambia el nombre o el color, o se borra (se quita de todos los chats). */
function LabelRow({ label, onSaved }) {
  const [name, setName] = useState(label.name);
  const [color, setColor] = useState(label.color || "gray");
  const [busy, setBusy] = useState(false);
  const dirty = name.trim() !== label.name || color !== (label.color || "gray");

  const run = async (action, done) => {
    setBusy(true);
    try {
      onSaved(await action());
      showSuccess(done);
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    if (!window.confirm(`¿Borrar la etiqueta «${label.name}»? Se quita de todos los chats que la tienen.`)) return;
    run(() => deleteWaChatLabel(label.id), "Etiqueta borrada.");
  };

  return (
    <div className="wa-label-row">
      <span className={`wa-lbl c-${color}`}>{name.trim() || "Etiqueta"}</span>
      <Input bsSize="sm" value={name} maxLength={24} aria-label="Nombre de la etiqueta" onChange={(e) => setName(e.target.value)} />
      <ColorDots value={color} onChange={setColor} disabled={busy} />
      <span className="grow" />
      {dirty && (
        <button type="button" className="wa-btn sm primary" disabled={busy || !name.trim()}
          onClick={() => run(() => saveWaChatLabel({ id: label.id, name, color }), "Etiqueta guardada.")}>
          {busy ? <Spinner size="sm" /> : "Guardar"}
        </button>
      )}
      <button type="button" className="wa-link danger" disabled={busy} onClick={remove}>Borrar</button>
    </div>
  );
}

/** Configuración › Etiquetas del chat: las fijas del sistema (solo se ven) y las que crea el equipo. */
export default function WaChatLabels() {
  const [labels, setLabels] = useState(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("blue");
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    getWaChatLabels().then((rows) => setLabels(rows || [])).catch((err) => {
      setLabels([]);
      showError(err.message);
    });
  }, []);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      setLabels(await saveWaChatLabel({ name, color }));
      setName("");
      setMissing(false);
      showSuccess("Etiqueta creada.");
    } catch (err) {
      if (String(err.message).includes("script 11")) setMissing(true);
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (labels === null) return <Spinner size="sm" />;
  const fixed = labels.filter((l) => l.fixed);
  const team = labels.filter((l) => !l.fixed);

  return (
    <div>
      {missing && (
        <div className="wa-banner warn">
          Todavía no se pueden crear etiquetas: falta correr en la base de datos el script 11 de WhatsApp (notificaciones y etiquetas del chat).
        </div>
      )}
      <div className="wa-label-row" style={{ borderTop: 0 }}>
        <Input bsSize="sm" value={name} maxLength={24} placeholder="Nombre de la etiqueta nueva" aria-label="Nombre de la etiqueta nueva"
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} />
        <ColorDots value={color} onChange={setColor} disabled={busy} />
        <button type="button" className="wa-btn sm primary" disabled={busy || !name.trim()} onClick={create}>
          {busy ? <Spinner size="sm" /> : "Crear etiqueta"}
        </button>
      </div>
      {team.length === 0 && <div className="wa-hint">Aún no hay etiquetas del equipo. Crea la primera, por ejemplo «Mayorista» o «Reclamo».</div>}
      {team.map((l) => <LabelRow key={l.id} label={l} onSaved={setLabels} />)}
      <div className="wa-label-row">
        <span className="wa-hint">Etiquetas fijas del sistema (no se cambian):</span>
        {fixed.map((l) => <span key={l.tag} className={`wa-lbl c-${l.color || "gray"}`}>{l.name}</span>)}
      </div>
    </div>
  );
}
