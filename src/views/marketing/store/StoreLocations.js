import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { deleteLocation, getLocations, saveLocation } from "services/storeSiteService";
import { showError, showSuccess } from "utils/notificationHelper";
import ImagePicker from "./ImagePicker";
import { count, imageSrc, norm } from "./storeHelpers";

const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const EMPTY = { name: "", address: "", department: "Guatemala", phone: "", mapUrl: "", photoUrl: "", logoUrl: "",
  hours: DAYS.map((d) => `${d}: 10:00 - 20:00`).join("\n"), sortOrder: "0", active: true };
const formOf = (s) => ({ ...EMPTY, ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v ?? EMPTY[k]])), sortOrder: String(s.sortOrder ?? 0) });

/** Tiendas físicas de la página /tiendas: dirección, teléfono, horario, mapa y fotos. */
function StoreLocations() {
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    try {
      setStores((await getLocations()) || []);
    } catch (e) {
      showError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    const q = norm(search);
    return q ? stores.filter((s) => norm(`${s.name} ${s.address} ${s.department}`).includes(q)) : stores;
  }, [stores, search]);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const save = async () => {
    setBusy(true);
    try {
      await saveLocation({ ...form, sortOrder: Number(form.sortOrder) || 0 });
      showSuccess("Tienda guardada.");
      setForm(null);
      await load();
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`¿Borrar «${form.name}» de la página? Si solo cerró por un tiempo, mejor apágala.`)) return;
    setBusy(true);
    try {
      await deleteLocation(form.id);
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
        <strong>{form.id ? form.name : "Nueva tienda"}</strong>
        <div className="st-two">
          <div className="wa-field">
            <label htmlFor="lo-name">Nombre</label>
            <Input id="lo-name" value={form.name} maxLength={120} disabled={busy} onChange={set("name")} placeholder="Fossiles Pacific Center" />
          </div>
          <div className="wa-field">
            <label htmlFor="lo-dep">Departamento</label>
            <Input id="lo-dep" value={form.department} maxLength={60} disabled={busy} onChange={set("department")} />
          </div>
        </div>
        <div className="wa-field">
          <label htmlFor="lo-addr">Dirección</label>
          <Input id="lo-addr" value={form.address} maxLength={300} disabled={busy} onChange={set("address")} />
        </div>
        <div className="st-two">
          <div className="wa-field">
            <label htmlFor="lo-phone">Teléfono</label>
            <Input id="lo-phone" value={form.phone} maxLength={40} disabled={busy} onChange={set("phone")} />
          </div>
          <div className="wa-field">
            <label htmlFor="lo-map">Enlace de Google Maps</label>
            <Input id="lo-map" value={form.mapUrl} maxLength={600} disabled={busy} onChange={set("mapUrl")} placeholder="https://maps.app.goo.gl/…" />
          </div>
        </div>
        <div className="wa-field">
          <label htmlFor="lo-hours">Horario</label>
          <Input id="lo-hours" type="textarea" rows={7} maxLength={1000} value={form.hours} disabled={busy} onChange={set("hours")} />
          <span className="wa-hint">Un día por línea, como sale en la página.</span>
        </div>
        <div className="st-two">
          <ImagePicker label="Foto de la tienda" value={form.photoUrl} optional disabled={busy} onChange={(photoUrl) => setForm({ ...form, photoUrl })} />
          <ImagePicker label="Logo del centro comercial" value={form.logoUrl} optional disabled={busy} onChange={(logoUrl) => setForm({ ...form, logoUrl })} />
        </div>
        <div className="st-two">
          <div className="wa-field">
            <label htmlFor="lo-order">Orden</label>
            <Input id="lo-order" type="number" min="0" value={form.sortOrder} disabled={busy} onChange={set("sortOrder")} />
          </div>
          <div className="wa-switch-row">
            <div><span className="wa-label">Se muestra</span><div className="wa-hint">Apágala si cerró por un tiempo.</div></div>
            <button type="button" className={`wa-switch ${form.active ? "is-on" : ""}`} aria-pressed={form.active} aria-label="Se muestra"
              disabled={busy} onClick={() => setForm({ ...form, active: !form.active })} />
          </div>
        </div>
        <div className="st-actions">
          <button type="button" className="wa-btn primary" disabled={busy || !form.name.trim()} onClick={save}>Guardar</button>
          <button type="button" className="wa-btn" disabled={busy} onClick={() => setForm(null)}>Cancelar</button>
          {form.id && <button type="button" className="wa-btn danger" disabled={busy} onClick={remove}>Borrar</button>}
          {busy && <Spinner size="sm" />}
        </div>
      </div>
    );
  }

  return (
    <div className="wa-card">
      <div className="st-list-head">
        <div>
          <strong>Tiendas</strong>
          <div className="wa-hint">{count(stores.filter((s) => s.active).length, "tienda se muestra", "tiendas se muestran")} en la página.</div>
        </div>
        <div className="st-list-tools">
          <Input value={search} placeholder="Buscar…" onChange={(e) => setSearch(e.target.value)} />
          <button type="button" className="wa-btn primary" onClick={() => setForm({ ...EMPTY, sortOrder: String((stores.length + 1) * 10) })}>
            Agregar tienda
          </button>
        </div>
      </div>
      <div className="st-stores">
        {shown.map((s) => (
          <button type="button" key={s.id} className={`st-store ${s.active ? "" : "off"}`} onClick={() => setForm(formOf(s))}>
            {s.photoUrl ? <img src={imageSrc(s.photoUrl)} alt="" /> : <span className="st-store-ph" />}
            <span>
              <strong>{s.name}</strong>
              <small>{s.active ? s.department || "" : "No se muestra"}{s.phone ? ` · ${s.phone}` : ""}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default StoreLocations;
