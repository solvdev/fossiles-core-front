import React, { useEffect, useRef, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { deleteWaQuickReply, getWaQuickReplies, saveWaQuickReply, uploadWaQuickReplyPhoto } from "services/whatsappService";
import { showError, showSuccess, showWarning } from "utils/notificationHelper";
import { prepareImage } from "./waImages";

const MAX_BODY = 4096;
/** Igual que en el servidor (WaQuickReplyService.MAX_PHOTOS). */
const MAX_PHOTOS = 5;
const BLANK = { id: null, shortcut: "", body: "", photos: [] };
const VARS = [["{nombre}", "Nombre del cliente"], ["{codigo}", "Código de cliente"]];
/** Datos de ejemplo para la vista previa. */
const SAMPLE = { name: "María", code: "FOS-1234" };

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

const photoCount = (n) => (n === 1 ? "1 foto" : `${n} fotos`);

/** Crear, editar y borrar las respuestas rápidas del equipo. Se usa en Configuración y en la ventana del chat. */
function WaQuickReplies({ onChanged }) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [saved, setSaved] = useState(BLANK); // lo último guardado, para saber si hay cambios sin guardar
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [confirming, setConfirming] = useState(null); // id de la respuesta que pide confirmar el borrado
  const bodyRef = useRef(null);
  const nameRef = useRef(null);
  const fileRef = useRef(null);
  const formRef = useRef(form);
  formRef.current = form;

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
  const taken = shortcut && (list || []).some((r) => r.shortcut === shortcut && r.id !== form.id);
  const dirty = form.shortcut !== saved.shortcut || form.body !== saved.body || form.photos.join("\n") !== saved.photos.join("\n");
  const ready = shortcut && !taken && (form.body.trim() || form.photos.length > 0) && uploading === 0;

  /** Abre una respuesta (o una nueva) en el editor; si hay cambios sin guardar, pregunta antes de perderlos. */
  const edit = (row) => {
    if (dirty && !window.confirm("Hay cambios sin guardar en esta respuesta. ¿Descartarlos?")) return;
    const next = row ? { id: row.id, shortcut: row.shortcut, body: row.body || "", photos: row.photos || [] } : BLANK;
    setForm(next);
    setSaved(next);
    setConfirming(null);
    requestAnimationFrame(() => {
      const target = row ? bodyRef.current : nameRef.current;
      if (target) target.focus();
    });
  };

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      changed(await saveWaQuickReply({ id: form.id, shortcut, body: form.body, photos: form.photos }));
      showSuccess(`Respuesta /${shortcut} guardada.`);
      setForm(BLANK);
      setSaved(BLANK);
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row) => {
    setBusy(true);
    try {
      changed(await deleteWaQuickReply(row.id));
      if (form.id === row.id) {
        setForm(BLANK);
        setSaved(BLANK);
      }
    } catch (err) {
      showError(err.message);
    } finally {
      setConfirming(null);
      setBusy(false);
    }
  };

  /** La variable entra donde está el cursor (o reemplaza lo seleccionado), no al final. */
  const insertVar = (token) => {
    const box = bodyRef.current;
    const start = box ? box.selectionStart : form.body.length;
    const end = box ? box.selectionEnd : form.body.length;
    setForm({ ...form, body: (form.body.slice(0, start) + token + form.body.slice(end)).slice(0, MAX_BODY) });
    requestAnimationFrame(() => {
      if (!box) return;
      const at = Math.min(start + token.length, MAX_BODY);
      box.focus();
      box.setSelectionRange(at, at);
    });
  };

  /** Sube las fotos elegidas, pegadas o arrastradas y las deja en la respuesta, en el orden en que salen. */
  const addPhotos = async (files) => {
    const images = (files || []).filter((f) => f && String(f.type).startsWith("image/"));
    if (images.length < (files || []).length) showWarning("Solo se pueden agregar fotos (JPG o PNG).");
    const room = MAX_PHOTOS - formRef.current.photos.length;
    if (images.length > room) showWarning(`Cada respuesta lleva hasta ${MAX_PHOTOS} fotos.`);
    const batch = images.slice(0, Math.max(0, room));
    if (batch.length === 0) return;
    setUploading((n) => n + batch.length);
    for (const file of batch) {
      try {
        const { url } = await uploadWaQuickReplyPhoto(await prepareImage(file));
        if (url) setForm((f) => (f.photos.includes(url) || f.photos.length >= MAX_PHOTOS ? f : { ...f, photos: [...f.photos, url] }));
      } catch (err) {
        showError(err.message || "No se pudo subir una foto. Prueba con un JPG o PNG.");
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const removePhoto = (url) => setForm({ ...form, photos: form.photos.filter((p) => p !== url) });

  /** Mueve una foto un lugar a la izquierda o a la derecha: así se decide cuál sale primero. */
  const movePhoto = (index, step) => {
    const photos = [...form.photos];
    const to = index + step;
    if (to < 0 || to >= photos.length) return;
    [photos[index], photos[to]] = [photos[to], photos[index]];
    setForm({ ...form, photos });
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      save();
    }
  };

  const onPaste = (e) => {
    const files = Array.from(e.clipboardData?.files || []).filter((f) => String(f.type).startsWith("image/"));
    if (files.length === 0) return;
    e.preventDefault();
    addPhotos(files);
  };

  const wanted = search.trim().toLowerCase();
  const rows = (list || []).filter((r) => !wanted || r.shortcut.includes(wanted.replace(/^\/+/, "")) || (r.body || "").toLowerCase().includes(wanted));
  const preview = fillQuickReply(form.body, SAMPLE).trim();
  const full = form.photos.length + uploading >= MAX_PHOTOS;

  return (
    <div className="wa-qr">
      <div className="wa-qr-list">
        <div className="wa-qr-tools">
          <label htmlFor="wa-qr-search" className="wa-sr">Buscar respuesta</label>
          <Input id="wa-qr-search" type="search" value={search} placeholder="Buscar por nombre o texto" onChange={(e) => setSearch(e.target.value)} />
          <button type="button" className="wa-btn outline" onClick={() => edit(null)} disabled={busy}>Nueva</button>
        </div>
        {list !== null && list.length > 0 && (
          <span className="wa-hint">
            {wanted ? `${rows.length} de ${list.length}` : list.length === 1 ? "1 respuesta" : `${list.length} respuestas`} · toca una para editarla
          </span>
        )}
        {list === null && <div className="wa-empty"><Spinner size="sm" /></div>}
        {list !== null && rows.length === 0 && (
          <div className="wa-empty">
            {wanted ? "Ninguna coincide con la búsqueda." : "Todavía no hay respuestas. Crea la primera con el formulario."}
          </div>
        )}
        <div className="wa-qr-rows">
          {rows.map((r) => (
            <div key={r.id} className={`wa-qr-row ${form.id === r.id ? "is-on" : ""}`}>
              <button type="button" className="main" onClick={() => edit(r)} disabled={busy} aria-label={`Editar /${r.shortcut}`}>
                <span className="name">/{r.shortcut}</span>
                {r.body && <span className="body">{r.body}</span>}
                {(r.photos || []).length > 0 && (
                  <span className="thumbs">
                    {r.photos.slice(0, 4).map((url) => <img key={url} src={url} alt="" loading="lazy" />)}
                    <em>{photoCount(r.photos.length)}</em>
                  </span>
                )}
              </button>
              {confirming === r.id ? (
                <div className="confirm" role="alert">
                  <span>¿Borrarla? La dejan de ver todos los asesores.</span>
                  <button type="button" className="wa-link danger" onClick={() => remove(r)} disabled={busy}>Sí, borrar</button>
                  <button type="button" className="wa-link" onClick={() => setConfirming(null)} disabled={busy}>No</button>
                </div>
              ) : (
                <button type="button" className="del" onClick={() => setConfirming(r.id)} disabled={busy}
                  aria-label={`Borrar /${r.shortcut}`} title="Borrar">×</button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className={`wa-qr-form ${dragging ? "is-drag" : ""}`} onKeyDown={onKeyDown} onPaste={onPaste}
        onDragOver={(e) => {
          if (!Array.from(e.dataTransfer?.types || []).includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
        }}
        onDrop={(e) => {
          if (!Array.from(e.dataTransfer?.types || []).includes("Files")) return;
          e.preventDefault();
          setDragging(false);
          addPhotos(Array.from(e.dataTransfer.files || []));
        }}>
        <div className="wa-qr-head">
          <div className="wa-card-title">{form.id ? `Editar /${saved.shortcut}` : "Nueva respuesta"}</div>
          {dirty && <span className="wa-pill warn">Sin guardar</span>}
        </div>

        <div className="wa-field">
          <label htmlFor="wa-qr-shortcut">1. Nombre corto</label>
          <div className={`wa-qr-name ${taken ? "is-bad" : ""}`}>
            <span aria-hidden="true">/</span>
            <input id="wa-qr-shortcut" ref={nameRef} value={form.shortcut} maxLength={40} placeholder="envio" autoComplete="off"
              aria-invalid={taken ? "true" : undefined} aria-describedby="wa-qr-shortcut-hint"
              onChange={(e) => setForm({ ...form, shortcut: e.target.value.replace(/^\/+/, "") })} />
          </div>
          <span id="wa-qr-shortcut-hint" className={`wa-hint ${taken ? "bad" : ""}`}>
            {taken
              ? <>Ya hay una respuesta <b>/{shortcut}</b>. Usa otro nombre o edita esa.</>
              : shortcut
                ? <>En el chat se escribe <b>/{shortcut}</b>.</>
                : "Es lo que el asesor escribe después de la diagonal. Corto y fácil de recordar."}
          </span>
        </div>

        <div className="wa-field">
          <div className="wa-qr-label">
            <label htmlFor="wa-qr-body">2. Mensaje</label>
            <span className={`wa-hint ${form.body.length > MAX_BODY - 200 ? "bad" : ""}`}>{form.body.length} / {MAX_BODY}</span>
          </div>
          <textarea id="wa-qr-body" ref={bodyRef} className="form-control" rows={6} maxLength={MAX_BODY} value={form.body}
            placeholder="Hola {nombre}, el envío tarda de 2 a 3 días hábiles…"
            onChange={(e) => setForm({ ...form, body: e.target.value })} />
          <div className="wa-qr-vars">
            <span className="wa-hint">Insertar:</span>
            {VARS.map(([token, label]) => (
              <button key={token} type="button" className="wa-chip" onClick={() => insertVar(token)}>{label}</button>
            ))}
          </div>
        </div>

        <div className="wa-field">
          <div className="wa-qr-label">
            <span className="wa-label">3. Fotos (opcional)</span>
            <span className="wa-hint">{form.photos.length} / {MAX_PHOTOS}</span>
          </div>
          <div className="wa-qr-photos">
            {form.photos.map((url, i) => (
              <div key={url} className="wa-qr-photo">
                <img src={url} alt={`Foto ${i + 1}`} />
                <button type="button" className="x" onClick={() => removePhoto(url)} aria-label={`Quitar la foto ${i + 1}`} title="Quitar">×</button>
                {form.photos.length > 1 && (
                  <div className="order">
                    <button type="button" onClick={() => movePhoto(i, -1)} disabled={i === 0} aria-label={`Mover la foto ${i + 1} antes`} title="Antes">‹</button>
                    <span>{i + 1}</span>
                    <button type="button" onClick={() => movePhoto(i, 1)} disabled={i === form.photos.length - 1} aria-label={`Mover la foto ${i + 1} después`} title="Después">›</button>
                  </div>
                )}
              </div>
            ))}
            {Array.from({ length: uploading }).map((_, i) => (
              <div key={`up-${i}`} className="wa-qr-photo is-loading"><Spinner size="sm" /></div>
            ))}
            {!full && (
              <button type="button" className="wa-qr-add" onClick={() => fileRef.current && fileRef.current.click()}>
                <span aria-hidden="true">+</span>
                Agregar fotos
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden
            onChange={(e) => {
              addPhotos(Array.from(e.target.files || []));
              e.target.value = "";
            }} />
          <span className="wa-hint">
            {dragging
              ? "Suelta las fotos aquí."
              : "JPG o PNG. También puedes arrastrarlas o pegarlas aquí. Al usar la respuesta quedan adjuntas en el chat: salen una por mensaje y el texto va con la primera."}
          </span>
        </div>

        {(preview || form.photos.length > 0) && (
          <div className="wa-field">
            <span className="wa-label">Así lo ve el cliente</span>
            <div className="wa-qr-preview">
              {form.photos.length === 0 && <div className="wa-qr-bubble"><span>{preview}</span></div>}
              {form.photos.map((url, i) => (
                <div key={url} className="wa-qr-bubble">
                  <img src={url} alt="" />
                  {i === 0 && preview && <span>{preview}</span>}
                </div>
              ))}
            </div>
            {/\{(nombre|codigo)\}/i.test(form.body) && (
              <span className="wa-hint">Ejemplo con {SAMPLE.name} y el código {SAMPLE.code}; en el chat se llena con los datos de cada cliente.</span>
            )}
          </div>
        )}

        <div className="wa-qr-actions">
          <button type="button" className="wa-btn primary" onClick={save} disabled={!ready || busy}>
            {busy ? <Spinner size="sm" /> : uploading > 0 ? "Subiendo fotos…" : form.id ? "Guardar cambios" : "Crear respuesta"}
          </button>
          {(form.id || dirty) && (
            <button type="button" className="wa-btn" onClick={() => edit(null)} disabled={busy}>{form.id ? "Cancelar" : "Limpiar"}</button>
          )}
          <span className="wa-hint">Ctrl + Enter guarda</span>
        </div>
      </div>
    </div>
  );
}

export default WaQuickReplies;
