import React, { useEffect, useState } from "react";
import { FormGroup, Input, Label, Spinner } from "reactstrap";
import { deleteWaBotDocument, extractWaBotDocument, getWaBotDocuments, saveWaBotDocument } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";
import { FAQ, newEntry, parseSaved, SKILL, splitDocument, toMarkdown } from "./waBotDocumentFormat";

const MAX_FILE_MB = 6;

const TEMPLATE = `# Preguntas frecuentes

## ¿Hacen envíos a toda Guatemala?
Sí, enviamos a todo el país.

## ¿El empaque de regalo tiene costo?
No, es gratis. Hay que pedirlo al hacer el pedido.

# Habilidades

## Ayudar a elegir un regalo
Cuándo: el cliente busca un regalo y no sabe qué llevar.
Pasos:
1. Pregunta para quién es y qué presupuesto tiene.
2. Muéstrale opciones con fotos.
3. Ofrécele empaque de regalo.
`;

const blank = (extra = {}) => ({
  key: `new-${Date.now()}-${Math.random()}`,
  id: null,
  title: "",
  entries: [],
  file_name: null,
  active: true,
  dirty: true,
  open: true,
  ...extra,
});

const letters = (n) => Number(n || 0).toLocaleString("es-GT");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const missing = (e) => !e.title.trim() || !e.body.trim();

const fromServer = (d) => ({
  ...d,
  entries: parseSaved(d.content),
  dirty: false,
  savedActive: d.active,
  savedLength: d.content.length,
});

/** Una pregunta con su respuesta, o una habilidad con sus pasos. */
function Entry({ entry, canJoin, open, onToggle, onChange, onRemove, onJoin }) {
  const id = `wa-bde-${entry.key}`;
  const skill = entry.kind === SKILL;
  const incomplete = missing(entry);
  return (
    <div style={{ borderTop: "1px solid var(--wa-line)", padding: "10px 0" }}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="d-flex align-items-center"
        style={{ gap: 8, width: "100%", minHeight: 32, border: 0, padding: 0, background: "none", textAlign: "left", color: "inherit" }}>
        <span aria-hidden="true" style={{ width: 12 }}>{open ? "▾" : "▸"}</span>
        <span style={{ flex: 1, fontWeight: 600, overflowWrap: "anywhere" }}>{entry.title || (skill ? "Habilidad sin nombre" : "Pregunta sin escribir")}</span>
        {incomplete && <span className="wa-pill warn">{!entry.title.trim() ? "Falta el título" : skill ? "Faltan los pasos" : "Falta la respuesta"}</span>}
      </button>
      {open && (
        <div className="wa-stack" style={{ gap: 10, padding: "10px 0 4px 20px" }}>
          <div className="wa-field">
            <label htmlFor={`${id}-t`}>{skill ? "Nombre de la habilidad" : "Pregunta"}</label>
            <Input id={`${id}-t`} value={entry.title} onChange={(e) => onChange({ ...entry, title: e.target.value })}
              placeholder={skill ? "Ayudar a elegir un regalo" : "¿Hacen envíos a toda Guatemala?"} />
          </div>
          <div className="wa-field">
            <label htmlFor={`${id}-b`}>{skill ? "Cuándo usarla y qué pasos seguir" : "Respuesta"}</label>
            <Input id={`${id}-b`} type="textarea" rows={skill ? 6 : 4} value={entry.body}
              onChange={(e) => onChange({ ...entry, body: e.target.value })}
              placeholder={skill ? "Cuándo: el cliente…\nPasos:\n1. …" : "Sí, enviamos a todo el país."} />
          </div>
          <div className="d-flex flex-wrap" style={{ gap: 16 }}>
            <button type="button" className="wa-link" onClick={() => onChange({ ...entry, kind: skill ? FAQ : SKILL })}>
              {skill ? "Pasar a preguntas" : "Pasar a habilidades"}
            </button>
            {canJoin && <button type="button" className="wa-link" onClick={onJoin}>Unir con la anterior</button>}
            <button type="button" className="wa-link danger" onClick={onRemove}>Quitar</button>
          </div>
        </div>
      )}
    </div>
  );
}

function BotDocument({ doc, onChange, onSaved, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [openEntry, setOpenEntry] = useState(null);
  const ids = `wa-bd-${doc.key}`;
  const faqs = doc.entries.filter((e) => e.kind === FAQ);
  const skills = doc.entries.filter((e) => e.kind === SKILL);
  const incomplete = doc.entries.filter(missing).length;

  const setEntries = (entries) => onChange({ ...doc, entries, dirty: true });
  const add = (kind) => {
    const entry = newEntry(kind);
    setEntries([...doc.entries, entry]);
    setOpenEntry(entry.key);
  };
  const join = (entry, previous) => {
    const body = [previous.body, entry.title, entry.body].map((t) => t.trim()).filter(Boolean).join("\n");
    setEntries(doc.entries.filter((e) => e.key !== entry.key).map((e) => (e.key === previous.key ? { ...previous, body } : e)));
    setOpenEntry(previous.key);
  };

  const save = async () => {
    setBusy(true);
    try {
      const saved = await saveWaBotDocument({
        id: doc.id,
        title: doc.title,
        content: toMarkdown(doc.entries),
        file_name: doc.file_name,
        active: doc.active,
      });
      onSaved({ ...fromServer(saved), key: doc.key, open: false });
      setOpenEntry(null);
      showSuccess("Documento guardado. El bot lo usa desde ya.");
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (doc.id && !window.confirm(`¿Borrar el documento «${doc.title}»? El bot deja de usarlo.`)) return;
    setBusy(true);
    try {
      if (doc.id) await deleteWaBotDocument(doc.id);
      onDeleted(doc.key);
    } catch (e) {
      showError(e.message);
      setBusy(false);
    }
  };

  const group = (title, list, kind, addLabel) => (
    <div>
      <div className="wa-label" style={{ marginBottom: 6 }}>{title} ({list.length})</div>
      {list.map((e, i) => (
        <Entry key={e.key} entry={e} open={openEntry === e.key} canJoin={i > 0}
          onToggle={() => setOpenEntry(openEntry === e.key ? null : e.key)}
          onChange={(next) => setEntries(doc.entries.map((x) => (x.key === e.key ? next : x)))}
          onRemove={() => setEntries(doc.entries.filter((x) => x.key !== e.key))}
          onJoin={() => join(e, list[i - 1])} />
      ))}
      <button type="button" className="wa-btn sm" style={{ marginTop: 6 }} onClick={() => add(kind)}>{addLabel}</button>
    </div>
  );

  return (
    <div className="wa-subcard">
      <div className="wa-field">
        <label htmlFor={`${ids}-t`}>Título del documento</label>
        <Input id={`${ids}-t`} value={doc.title} maxLength={120} placeholder="Preguntas frecuentes"
          onChange={(e) => onChange({ ...doc, title: e.target.value, dirty: true })} />
        <span className="wa-hint">
          {doc.file_name ? `${doc.file_name} · ` : ""}{plural(faqs.length, "pregunta", "preguntas")} · {plural(skills.length, "habilidad", "habilidades")}
          {" · "}{letters(toMarkdown(doc.entries).length)} letras{doc.id ? "" : " · sin guardar"}
        </span>
      </div>
      {doc.open ? (
        <>
          {group("Preguntas frecuentes", faqs, FAQ, "Agregar pregunta")}
          {group("Habilidades", skills, SKILL, "Agregar habilidad")}
        </>
      ) : (
        <button type="button" className="wa-link" style={{ alignSelf: "flex-start" }} onClick={() => onChange({ ...doc, open: true })}>
          Ver y editar preguntas y habilidades
        </button>
      )}
      {incomplete > 0 && (
        <div className="wa-banner warn">{plural(incomplete, "entrada incompleta", "entradas incompletas")}: complétalas o quítalas para guardar.</div>
      )}
      <div className="d-flex flex-wrap align-items-center" style={{ gap: 16 }}>
        <FormGroup check className="mb-0">
          <Label check>
            <Input type="checkbox" checked={doc.active} onChange={(e) => onChange({ ...doc, active: e.target.checked, dirty: true })} />
            <span className="form-check-sign" /> Activo
          </Label>
        </FormGroup>
        <div className="ms-auto ml-auto d-flex" style={{ gap: 8 }}>
          <button type="button" className="wa-btn" onClick={remove} disabled={busy}>{doc.id ? "Borrar" : "Descartar"}</button>
          <button type="button" className="wa-btn primary" onClick={save}
            disabled={busy || !doc.dirty || !doc.title.trim() || !doc.entries.length || incomplete > 0}>
            {busy ? <Spinner size="sm" /> : doc.dirty ? "Guardar" : "Guardado"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Documentos que el bot recibe como contexto: preguntas frecuentes y habilidades (.md, .txt, Word o PDF). */
export default function WaBotDocuments() {
  const [data, setData] = useState(null);
  const [docs, setDocs] = useState([]);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    getWaBotDocuments()
      .then((r) => {
        setDocs((r.documents || []).map((d) => ({ ...fromServer(d), key: `id-${d.id}`, open: false })));
        setData(r);
      })
      .catch((e) => {
        showError(e.message);
        setData({ failed: true });
      });
  }, []);

  const replace = (key, next) => setDocs((list) => list.map((d) => (d.key === key ? next : d)));

  const addFiles = async (files) => {
    setReading(true);
    for (const f of files) {
      if (f.size > MAX_FILE_MB * 1024 * 1024) {
        showError(`«${f.name}» pesa más de ${MAX_FILE_MB} MB.`);
        continue;
      }
      try {
        const read = await extractWaBotDocument(f);
        setDocs((list) => [...list, blank({ title: read.title, file_name: read.file_name, entries: splitDocument(read.content) })]);
      } catch (e) {
        showError(e.message);
      }
    }
    setReading(false);
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "plantilla-bot.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (data === null) return <Spinner size="sm" />;
  if (data.failed) return <div className="wa-banner bad">No se pudieron cargar los documentos. Recarga la página para intentar de nuevo.</div>;

  const used = docs.reduce((sum, d) => sum + (d.savedActive ? d.savedLength : 0), 0);

  return (
    <div className="wa-stack" style={{ gap: 16 }}>
      {!data.ready && (
        <div className="wa-banner warn">Falta correr scripts/produccion-whatsapp-chatbot/08-documentos-del-bot.sql: no se puede guardar.</div>
      )}
      <div className="d-flex flex-wrap align-items-center" style={{ gap: 8 }}>
        <label className="wa-btn primary mb-0" style={{ cursor: "pointer" }}>
          {reading ? <Spinner size="sm" /> : "Subir documento"}
          <input type="file" accept=".md,.markdown,.txt,.docx,.pdf" multiple hidden disabled={reading || !data.ready}
            onChange={(e) => { const files = Array.from(e.target.files || []); e.target.value = ""; addFiles(files); }} />
        </label>
        <button type="button" className="wa-btn outline" disabled={!data.ready} onClick={() => setDocs((list) => [...list, blank()])}>
          Escribir uno aquí
        </button>
        <button type="button" className="wa-btn" onClick={downloadTemplate}>Descargar plantilla .md</button>
      </div>
      <span className="wa-hint">
        Acepta .md, .txt, Word (.docx) y PDF con texto. Al subirlo se separa en preguntas y habilidades para que las revises antes de guardar;
        con el formato de la plantilla queda exacto. En uso: {letters(used)} de {letters(data.maxTotal)} letras entre los documentos
        activos. El bot los lee en cada respuesta, así que entre más largos, más cuesta la IA.
      </span>
      {docs.length === 0 && <div className="wa-hint">Todavía no hay documentos.</div>}
      {docs.map((d) => (
        <BotDocument key={d.key} doc={d} onChange={(next) => replace(d.key, next)} onSaved={(saved) => replace(d.key, saved)}
          onDeleted={(key) => setDocs((list) => list.filter((x) => x.key !== key))} />
      ))}
    </div>
  );
}
