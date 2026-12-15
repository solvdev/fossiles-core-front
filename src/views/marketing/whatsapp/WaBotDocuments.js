import React, { useEffect, useState } from "react";
import { FormGroup, Input, Label, Spinner } from "reactstrap";
import { deleteWaBotDocument, extractWaBotDocument, getWaBotDocuments, saveWaBotDocument } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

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
  content: "",
  file_name: null,
  active: true,
  dirty: true,
  open: true,
  ...extra,
});

const letters = (n) => Number(n || 0).toLocaleString("es-GT");

function BotDocument({ doc, onChange, onSaved, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const ids = `wa-bd-${doc.key}`;

  const save = async () => {
    setBusy(true);
    try {
      const saved = await saveWaBotDocument({
        id: doc.id,
        title: doc.title,
        content: doc.content,
        file_name: doc.file_name,
        active: doc.active,
      });
      onSaved({ ...saved, key: doc.key, dirty: false, open: false, savedActive: saved.active, savedLength: saved.content.length });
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

  return (
    <div className="wa-subcard">
      <div className="wa-field">
        <label htmlFor={`${ids}-t`}>Título</label>
        <Input id={`${ids}-t`} value={doc.title} maxLength={120} placeholder="Preguntas frecuentes"
          onChange={(e) => onChange({ ...doc, title: e.target.value, dirty: true })} />
        <span className="wa-hint">
          {doc.file_name ? `${doc.file_name} · ` : ""}{letters(doc.content.length)} letras{doc.id ? "" : " · sin guardar"}
        </span>
      </div>
      {doc.open ? (
        <div className="wa-field">
          <label htmlFor={`${ids}-c`}>Texto que lee el bot</label>
          <Input id={`${ids}-c`} type="textarea" rows={14} value={doc.content}
            placeholder={"## ¿Pregunta del cliente?\nRespuesta…"}
            onChange={(e) => onChange({ ...doc, content: e.target.value, dirty: true })} />
        </div>
      ) : (
        <button type="button" className="wa-link" style={{ alignSelf: "flex-start" }} onClick={() => onChange({ ...doc, open: true })}>
          Ver y editar el texto
        </button>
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
            disabled={busy || !doc.dirty || !doc.title.trim() || !doc.content.trim()}>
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
        setDocs((r.documents || []).map((d) => ({
          ...d, key: `id-${d.id}`, dirty: false, open: false, savedActive: d.active, savedLength: d.content.length,
        })));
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
        setDocs((list) => [...list, blank(read)]);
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
        Acepta .md, .txt, Word (.docx) y PDF con texto. En uso: {letters(used)} de {letters(data.maxTotal)} letras entre los documentos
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
