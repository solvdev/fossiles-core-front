import React, { useEffect, useState } from "react";
import { FormGroup, Input, Label, Spinner } from "reactstrap";
import { deleteWaInfoTopic, getWaInfoTopics, saveWaInfoTopic } from "services/whatsappService";
import { uploadImage } from "services/uploadService";
import { showError, showSuccess } from "utils/notificationHelper";

const MAX_IMAGES = 6;

const EXAMPLES = [
  { title: "Guía de tallas", when_to_use: "Preguntan qué talla pedir o cómo medirse un cincho" },
  { title: "Cuentas para depósito", when_to_use: "Va a pagar por depósito o transferencia", send_on_order: true },
  { title: "Términos y condiciones", when_to_use: "Preguntan por cambios, devoluciones o garantía" },
];

const blank = (extra = {}) => ({
  key: `new-${Date.now()}-${Math.random()}`,
  id: null,
  title: "",
  when_to_use: "",
  body: "",
  images: [],
  send_on_order: false,
  active: true,
  dirty: true,
  ...extra,
});

function Topic({ topic, onChange, onSaved, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = (field) => (e) => onChange({ ...topic, [field]: e.target.value, dirty: true });
  const toggle = (field) => (e) => onChange({ ...topic, [field]: e.target.checked, dirty: true });

  const addImages = async (files) => {
    const list = Array.from(files || []).slice(0, MAX_IMAGES - topic.images.length);
    if (!list.length) return;
    setUploading(true);
    try {
      const urls = [];
      for (const f of list) {
        if (!f.type.startsWith("image/")) {
          showError(`«${f.name}» no es una imagen.`);
          continue;
        }
        const r = await uploadImage(f);
        if (r?.url) urls.push(r.url);
      }
      onChange({ ...topic, images: [...topic.images, ...urls], dirty: true });
    } catch (e) {
      showError(e.message || "No se pudo subir la foto.");
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      const saved = await saveWaInfoTopic({
        id: topic.id,
        title: topic.title,
        when_to_use: topic.when_to_use,
        body: topic.body,
        images: topic.images,
        send_on_order: topic.send_on_order,
        active: topic.active,
      });
      onSaved({ ...saved, key: topic.key, dirty: false });
      showSuccess("Tema guardado.");
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (topic.id && !window.confirm(`¿Borrar el tema «${topic.title}»?`)) return;
    setBusy(true);
    try {
      if (topic.id) await deleteWaInfoTopic(topic.id);
      onDeleted(topic.key);
    } catch (e) {
      showError(e.message);
      setBusy(false);
    }
  };

  const ids = `wa-it-${topic.key}`;
  return (
    <div className="wa-subcard">
      <div className="wa-grid">
        <div className="wa-field">
          <label htmlFor={`${ids}-t`}>Título</label>
          <Input id={`${ids}-t`} value={topic.title} onChange={set("title")} placeholder="Guía de tallas" maxLength={120} />
        </div>
        <div className="wa-field">
          <label htmlFor={`${ids}-w`}>Cuándo usarlo</label>
          <Input id={`${ids}-w`} value={topic.when_to_use || ""} onChange={set("when_to_use")}
            placeholder="Preguntan qué talla pedir" maxLength={500} />
        </div>
      </div>
      <div className="wa-field">
        <label htmlFor={`${ids}-b`}>Texto</label>
        <Input id={`${ids}-b`} type="textarea" rows={4} value={topic.body || ""} onChange={set("body")}
          placeholder="Lo que el bot puede decir de este tema (opcional si hay fotos)" />
      </div>
      <div className="wa-field">
        <span className="wa-label">Fotos ({topic.images.length}/{MAX_IMAGES})</span>
        {topic.images.length > 0 && (
          <div className="wa-photos">
            {topic.images.map((url) => (
              <div key={url} style={{ position: "relative" }}>
                <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={topic.title || "Foto del tema"} /></a>
                <button type="button" className="wa-btn sm" aria-label="Quitar foto"
                  style={{ position: "absolute", top: 4, right: 4, padding: "0 6px" }}
                  onClick={() => onChange({ ...topic, images: topic.images.filter((u) => u !== url), dirty: true })}>
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        {topic.images.length < MAX_IMAGES && (
          <label className="wa-btn outline sm" style={{ alignSelf: "flex-start", cursor: "pointer", marginTop: 6 }}>
            {uploading ? <Spinner size="sm" /> : "Subir fotos"}
            <input type="file" accept="image/*" multiple hidden disabled={uploading}
              onChange={(e) => { addImages(e.target.files); e.target.value = ""; }} />
          </label>
        )}
      </div>
      <div className="d-flex flex-wrap align-items-center" style={{ gap: 16 }}>
        <FormGroup check className="mb-0">
          <Label check>
            <Input type="checkbox" checked={topic.send_on_order} onChange={toggle("send_on_order")} />
            <span className="form-check-sign" /> Mandarlo al registrar un pedido
          </Label>
        </FormGroup>
        <FormGroup check className="mb-0">
          <Label check>
            <Input type="checkbox" checked={topic.active} onChange={toggle("active")} />
            <span className="form-check-sign" /> Activo
          </Label>
        </FormGroup>
        <div className="ms-auto ml-auto d-flex" style={{ gap: 8 }}>
          <button type="button" className="wa-btn" onClick={remove} disabled={busy}>Borrar</button>
          <button type="button" className="wa-btn primary" onClick={save} disabled={busy || uploading || !topic.dirty}>
            {busy ? <Spinner size="sm" /> : topic.dirty ? "Guardar" : "Guardado"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function WaInfoTopics({ tablesReady, bare = false }) {
  const [topics, setTopics] = useState(null);

  useEffect(() => {
    getWaInfoTopics()
      .then((list) => setTopics(list.map((t) => ({ ...t, key: `id-${t.id}`, images: t.images || [], dirty: false }))))
      .catch((e) => {
        showError(e.message);
        setTopics([]);
      });
  }, []);

  const replace = (key, next) => setTopics((list) => list.map((t) => (t.key === key ? next : t)));
  const missing = topics ? EXAMPLES.filter((ex) => !topics.some((t) => t.title.trim().toLowerCase() === ex.title.toLowerCase())) : [];

  const content =
    topics === null ? (
      <Spinner size="sm" />
    ) : (
      <>
        {topics.length === 0 && <div className="wa-hint">Todavía no hay temas.</div>}
        {topics.map((t) => (
          <Topic key={t.key} topic={t} onChange={(next) => replace(t.key, next)} onSaved={(saved) => replace(t.key, saved)}
            onDeleted={(key) => setTopics((list) => list.filter((x) => x.key !== key))} />
        ))}
        <div className="d-flex flex-wrap" style={{ gap: 8 }}>
          <button type="button" className="wa-btn outline" disabled={!tablesReady}
            onClick={() => setTopics((list) => [...list, blank()])}>
            Agregar tema
          </button>
          {missing.map((ex) => (
            <button key={ex.title} type="button" className="wa-btn sm" disabled={!tablesReady}
              onClick={() => setTopics((list) => [...list, blank(ex)])}>
              + {ex.title}
            </button>
          ))}
        </div>
      </>
    );

  // bare: sin tarjeta ni título, para meterlo dentro de un grupo de la configuración.
  if (bare) return <div className="wa-stack" style={{ gap: 16 }}>{content}</div>;

  return (
    <section className="wa-card wa-stack">
      <div>
        <h2 className="wa-card-title">Temas de la tienda</h2>
        <div className="wa-help">
          Guía de tallas, términos y condiciones, cuentas para depósito… El bot usa el texto y manda las fotos cuando le
          preguntan por el tema. Los marcados «Mandarlo al registrar un pedido» se mandan solos al cerrar una venta.
        </div>
      </div>
      {content}
    </section>
  );
}
