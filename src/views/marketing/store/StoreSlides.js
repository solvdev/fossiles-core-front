import React, { useCallback, useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { deleteSlide, getSlides, saveSlide } from "services/storeSiteService";
import { showError, showSuccess } from "utils/notificationHelper";
import ImagePicker from "./ImagePicker";
import { imageSrc } from "./storeHelpers";

const EMPTY = { title: "", subtitle: "", buttonText: "", linkUrl: "", imageUrl: "", mobileImageUrl: "", sortOrder: "0", active: true };
const formOf = (s) => ({ ...EMPTY, ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v ?? EMPTY[k]])), sortOrder: String(s.sortOrder ?? 0) });

/** Carrusel de la portada: fotos que van pasando, cada una con su texto y botón opcionales. */
function StoreSlides() {
  const [slides, setSlides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null);

  const load = useCallback(async () => {
    try {
      setSlides((await getSlides()) || []);
    } catch (e) {
      showError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const save = async () => {
    setBusy(true);
    try {
      await saveSlide({ ...form, sortOrder: Number(form.sortOrder) || 0 });
      showSuccess("Portada guardada.");
      setForm(null);
      await load();
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (slide) => {
    if (!window.confirm("¿Borrar esta foto de la portada?")) return;
    setBusy(true);
    try {
      await deleteSlide(slide.id);
      setForm(null);
      await load();
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="wa-card"><Spinner size="sm" /> Cargando…</div>;

  if (form) {
    return (
      <div className="wa-card st-form st-edit">
        <strong>{form.id ? "Editar foto de la portada" : "Nueva foto de la portada"}</strong>
        <div className="st-two">
          <ImagePicker label="Foto para computadora" value={form.imageUrl} wide disabled={busy}
            hint="Horizontal, de unos 1920 × 800 px." onChange={(imageUrl) => setForm({ ...form, imageUrl })} />
          <ImagePicker label="Foto para celular (opcional)" value={form.mobileImageUrl} optional disabled={busy}
            hint="Vertical o cuadrada. Si no hay, se usa la de computadora." onChange={(mobileImageUrl) => setForm({ ...form, mobileImageUrl })} />
        </div>
        <div className="wa-field">
          <label htmlFor="sl-title">Título (opcional)</label>
          <Input id="sl-title" value={form.title} maxLength={120} disabled={busy} onChange={set("title")} placeholder="Cuero que te acompaña toda la vida" />
        </div>
        <div className="wa-field">
          <label htmlFor="sl-sub">Texto (opcional)</label>
          <Input id="sl-sub" value={form.subtitle} maxLength={250} disabled={busy} onChange={set("subtitle")} />
        </div>
        <div className="st-two">
          <div className="wa-field">
            <label htmlFor="sl-btn">Texto del botón (opcional)</label>
            <Input id="sl-btn" value={form.buttonText} maxLength={40} disabled={busy} onChange={set("buttonText")} placeholder="Ver bolsos" />
          </div>
          <div className="wa-field">
            <label htmlFor="sl-link">Enlace (opcional)</label>
            <Input id="sl-link" value={form.linkUrl} maxLength={300} disabled={busy} onChange={set("linkUrl")} placeholder="/damas/bolsos" />
            <span className="wa-hint">Una página de la tienda (/damas/bolsos) o una dirección https://. Sin botón, toda la foto lleva ahí.</span>
          </div>
        </div>
        <div className="st-two">
          <div className="wa-field">
            <label htmlFor="sl-order">Orden</label>
            <Input id="sl-order" type="number" min="0" value={form.sortOrder} disabled={busy} onChange={set("sortOrder")} />
            <span className="wa-hint">El número más bajo sale primero.</span>
          </div>
          <div className="wa-switch-row">
            <div><span className="wa-label">Se muestra</span><div className="wa-hint">Apágala para guardarla sin que salga.</div></div>
            <button type="button" className={`wa-switch ${form.active ? "is-on" : ""}`} aria-pressed={form.active} aria-label="Se muestra"
              disabled={busy} onClick={() => setForm({ ...form, active: !form.active })} />
          </div>
        </div>
        <div className="st-actions">
          <button type="button" className="wa-btn primary" disabled={busy || !form.imageUrl} onClick={save}>Guardar</button>
          <button type="button" className="wa-btn" disabled={busy} onClick={() => setForm(null)}>Cancelar</button>
          {form.id && <button type="button" className="wa-btn danger" disabled={busy} onClick={() => remove(form)}>Borrar</button>}
          {busy && <Spinner size="sm" />}
        </div>
      </div>
    );
  }

  return (
    <div className="wa-card">
      <div className="st-list-head">
        <div>
          <strong>Carrusel de la portada</strong>
          <div className="wa-hint">Las fotos van pasando solas en el inicio de la página. Sin fotos, sale la de siempre.</div>
        </div>
        <button type="button" className="wa-btn primary" onClick={() => setForm({ ...EMPTY, sortOrder: String((slides.length + 1) * 10) })}>
          Agregar foto
        </button>
      </div>
      {slides.length === 0 ? <div className="wa-empty">Todavía no hay fotos en la portada.</div> : (
        <div className="st-slides">
          {slides.map((s) => (
            <button type="button" key={s.id} className={`st-slide ${s.active ? "" : "off"}`} onClick={() => setForm(formOf(s))}>
              <img src={imageSrc(s.imageUrl)} alt="" />
              <span>
                <strong>{s.title || "Sin título"}</strong>
                <small>{s.active ? `Orden ${s.sortOrder}` : "No se muestra"}{s.linkUrl ? ` · ${s.linkUrl}` : ""}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default StoreSlides;
