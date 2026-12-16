import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Input, Spinner } from "reactstrap";
import { getStoreProducts, publishStoreProducts, saveStoreProduct } from "services/productWebService";
import { showError, showSuccess } from "utils/notificationHelper";
import "../whatsapp/WhatsAppCenter.css";
import "./StoreManager.css";

/** Las mismas secciones del menú de la tienda. */
const DEPARTMENTS = {
  DAMAS: ["Dama", ["billeteras", "bolsos", "cinchos", "cosmetiqueras", "monederos", "maletines", "accesorios"]],
  CABALLEROS: ["Caballero", ["cinchos", "billeteras", "portachequeras", "tarjeteros", "maletines", "accesorios"]],
  NINOS: ["Niños", ["bolsos", "cinchos"]],
};
const FILTERS = [
  ["ALL", "Todos"],
  ["ON", "Publicados"],
  ["READY", "Listos"],
  ["MISSING", "Incompletos"],
];

const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const norm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const stateOf = (p) => {
  if (p.published) return p.missing.length ? ["bad", `Publicado, pero falta ${p.missing.join(", ")}`] : ["ok", "Publicado"];
  return p.missing.length ? ["", `Falta ${p.missing.join(", ")}`] : ["ready", "Listo para publicar"];
};
const matches = (p, filter) => filter === "ALL"
  || (filter === "ON" && p.published)
  || (filter === "READY" && !p.published && p.missing.length === 0)
  || (filter === "MISSING" && p.missing.length > 0);

const formOf = (p) => ({
  webName: p.webName || "",
  department: p.department || "",
  section: p.section || "",
  webGroup: p.webGroup || "",
  description: p.description || "",
  sortOrder: String(p.sortOrder ?? 0),
  featured: Boolean(p.featured),
  hiddenColors: p.colors.filter((c) => c.hidden).map((c) => c.name),
});

/** Lista con buscador, filtros y casillas para publicar o quitar varios a la vez. */
function ProductList({ products, loading, busy, selectedId, checked, onCheck, onSelect, onPublish }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const shown = useMemo(() => {
    const words = norm(search).split(/\s+/).filter(Boolean);
    return products.filter((p) => {
      const text = norm(`${p.code} ${p.name} ${p.webName || ""} ${p.category || ""} ${p.section || ""}`);
      return matches(p, filter) && words.every((w) => text.includes(w));
    });
  }, [products, search, filter]);
  const allChecked = shown.length > 0 && shown.every((p) => checked.has(p.productId));
  const toggle = (ids, on) => {
    const next = new Set(checked);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    onCheck(next);
  };

  return (
    <div className="wa-card wa-ph-list">
      <Input bsSize="sm" type="search" aria-label="Buscar producto" placeholder="Buscar por nombre, código o sección"
        value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="wa-ph-filters" role="group" aria-label="Filtrar productos">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" className={filter === key ? "on" : ""} aria-pressed={filter === key}
            onClick={() => setFilter(key)}>
            {label} <small>{products.filter((p) => matches(p, key)).length}</small>
          </button>
        ))}
      </div>
      <label className="st-all">
        <input type="checkbox" checked={allChecked} disabled={!shown.length}
          onChange={(e) => toggle(shown.map((p) => p.productId), e.target.checked)} />
        Marcar los {shown.length} de la lista
      </label>
      {checked.size > 0 && (
        <div className="st-batch">
          <strong>{count(checked.size, "marcado", "marcados")}</strong>
          <button type="button" className="wa-btn sm primary" disabled={busy} onClick={() => onPublish(true)}>Publicar</button>
          <button type="button" className="wa-btn sm" disabled={busy} onClick={() => onPublish(false)}>Quitar de la web</button>
          <button type="button" className="wa-link" disabled={busy} onClick={() => onCheck(new Set())}>Desmarcar</button>
        </div>
      )}
      <div className="wa-ph-rows">
        {loading && <div className="p-3"><Spinner size="sm" /></div>}
        {!loading && shown.length === 0 && <div className="wa-empty">No hay productos con ese filtro.</div>}
        {shown.map((p) => {
          const [tone, label] = stateOf(p);
          return (
            <div key={p.productId} className="st-row">
              <input type="checkbox" aria-label={`Marcar ${p.name}`} checked={checked.has(p.productId)}
                onChange={(e) => toggle([p.productId], e.target.checked)} />
              <button type="button" className={`wa-ph-row ${p.productId === selectedId ? "on" : ""}`} onClick={() => onSelect(p)}>
                {p.cover ? <img src={p.cover} alt="" loading="lazy" /> : <span className="wa-ph-noimg">Sin foto</span>}
                <span className="wa-ph-row-text">
                  <strong>{p.webName || p.name}{p.featured && <span title="Destacado"> ★</span>}</strong>
                  <small>{p.code} · {money(p.salePrice ?? p.price)}</small>
                  <small className={`st-state ${tone}`}>{label}</small>
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Ficha del producto en la web: dónde sale, qué texto lleva y qué colores se ven. */
function ProductForm({ product, form, dirty, busy, onChange, onSave, onPhotos }) {
  const set = (field) => (e) => onChange({ ...form, [field]: e.target.value });
  const sections = DEPARTMENTS[form.department]?.[1] || [];
  const [tone, label] = stateOf(product);
  const isHidden = (name) => form.hiddenColors.includes(name);
  const toggleColor = (name) => onChange({
    ...form,
    hiddenColors: isHidden(name) ? form.hiddenColors.filter((c) => c !== name) : [...form.hiddenColors, name],
  });

  return (
    <div className="wa-card wa-ph-detail">
      <div className="st-head">
        <div className="wa-ph-title">
          <h5>{product.name}</h5>
          <div className="wa-hint">
            {product.code} · {product.salePrice != null
              ? <><s>{money(product.price)}</s> {money(product.salePrice)}</>
              : money(product.price)}
          </div>
        </div>
        <span className={`st-state ${tone}`}>{label}</span>
      </div>

      <div className="wa-ph-panel-head">
        <div>
          <strong>Colores en la web</strong>
          <div className="wa-hint">Toca un color para mostrarlo u ocultarlo. Las fotos son las mismas que manda el bot.</div>
        </div>
        <button type="button" className="wa-link" onClick={onPhotos}>Cambiar fotos</button>
      </div>
      {product.colors.length === 0 && (
        <div className="wa-hint mb-3">
          {product.generalPhotos
            ? "Solo tiene fotos generales: en la web sale sin elegir color."
            : "Todavía no tiene fotos. Súbelas en «Cambiar fotos» para poder publicarlo."}
        </div>
      )}
      <div className="wa-ph-colors">
        {product.colors.map((c) => {
          const on = c.known && !isHidden(c.name);
          return (
            <button key={c.name} type="button" className={`wa-ph-color ${on ? "on" : "st-off"}`} aria-pressed={on}
              disabled={busy || !c.known} onClick={() => toggleColor(c.name)}
              title={c.known ? undefined : "Este color no existe en el catálogo de colores y no se puede vender en la web."}>
              <img src={c.cover} alt="" loading="lazy" />
              <span>{c.name}</span>
              <small>{c.known ? (on ? "Se muestra" : "Oculto") : "No está en Colores"}</small>
            </button>
          );
        })}
      </div>

      <div className="wa-grid st-fields">
        <div className="wa-field">
          <label htmlFor="st-dep">Departamento</label>
          <Input id="st-dep" type="select" value={form.department} disabled={busy}
            onChange={(e) => {
              const department = e.target.value;
              const keep = DEPARTMENTS[department]?.[1].includes(form.section);
              onChange({ ...form, department, section: keep ? form.section : "" });
            }}>
            <option value="">Elige…</option>
            {Object.entries(DEPARTMENTS).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}
          </Input>
        </div>
        <div className="wa-field">
          <label htmlFor="st-sec">Sección</label>
          <Input id="st-sec" type="select" value={form.section} disabled={busy || !form.department} onChange={set("section")}>
            <option value="">Elige…</option>
            {sections.map((s) => <option key={s} value={s}>{capital(s)}</option>)}
          </Input>
        </div>
        <div className="wa-field">
          <label htmlFor="st-name">Nombre en la web</label>
          <Input id="st-name" value={form.webName} maxLength={150} placeholder={product.name} disabled={busy} onChange={set("webName")} />
        </div>
        <div className="wa-field">
          <label htmlFor="st-group">Estilo (filtro de la web)</label>
          <Input id="st-group" value={form.webGroup} maxLength={80} placeholder="Casual, Formal, Reversible…" disabled={busy}
            onChange={set("webGroup")} />
        </div>
      </div>
      <div className="wa-field st-fields">
        <label htmlFor="st-desc">Descripción</label>
        <Input id="st-desc" type="textarea" rows={5} maxLength={5000} value={form.description} disabled={busy}
          placeholder="Una característica por línea" onChange={set("description")} />
        {!form.description.trim() && <span className="wa-hint">Se puede publicar sin descripción, pero ayuda a vender.</span>}
      </div>
      <div className="wa-grid st-fields">
        <div className="wa-field">
          <label htmlFor="st-order">Orden en su sección</label>
          <Input id="st-order" type="number" min="0" max="100000" value={form.sortOrder} disabled={busy} onChange={set("sortOrder")} />
          <span className="wa-hint">El número más bajo sale primero.</span>
        </div>
        <div className="wa-switch-row">
          <div>
            <span className="wa-label">Destacado</span>
            <div className="wa-hint">Sale primero en el inicio de la tienda.</div>
          </div>
          <button type="button" className={`wa-switch ${form.featured ? "is-on" : ""}`} aria-pressed={form.featured}
            aria-label="Destacado" disabled={busy} onClick={() => onChange({ ...form, featured: !form.featured })} />
        </div>
      </div>

      <div className="st-actions">
        {product.published ? (
          <>
            <button type="button" className="wa-btn primary" disabled={busy || !dirty} onClick={() => onSave(true)}>Guardar cambios</button>
            <button type="button" className="wa-btn danger" disabled={busy} onClick={() => onSave(false)}>Quitar de la web</button>
          </>
        ) : (
          <>
            <button type="button" className="wa-btn primary" disabled={busy} onClick={() => onSave(true)}>Guardar y publicar</button>
            <button type="button" className="wa-btn" disabled={busy || !dirty} onClick={() => onSave(false)}>Guardar sin publicar</button>
          </>
        )}
        {busy && <Spinner size="sm" />}
      </div>
    </div>
  );
}

/** Marketing > Tienda en línea. Los cambios se ven en la web en unos minutos, cuando vuelve a pedir el catálogo. */
function StoreManager() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(null);
  const [checked, setChecked] = useState(() => new Set());
  const [skipped, setSkipped] = useState([]);

  const load = useCallback(async () => {
    try {
      setProducts((await getStoreProducts()) || []);
    } catch (e) {
      showError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const product = products.find((p) => p.productId === selectedId);
  const dirty = Boolean(product && form && JSON.stringify(form) !== JSON.stringify(formOf(product)));
  const canLeave = () => !dirty || window.confirm("Hay cambios sin guardar en este producto. ¿Salir sin guardarlos?");

  const select = (p) => {
    if (busy || p.productId === selectedId || !canLeave()) return;
    setSelectedId(p.productId);
    setForm(formOf(p));
  };

  const save = async (published) => {
    setBusy(true);
    try {
      const saved = await saveStoreProduct(selectedId, { ...form, sortOrder: Number(form.sortOrder) || 0, published });
      setProducts((list) => list.map((p) => (p.productId === saved.productId ? { ...saved, category: p.category } : p)));
      setForm(formOf(saved));
      showSuccess(published ? "Guardado y publicado en la web." : "Guardado. No se muestra en la web.");
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const publishMany = async (published) => {
    if (!canLeave()) return;
    const n = count(checked.size, "producto", "productos");
    if (!window.confirm(published ? `¿Publicar ${n} en la web?` : `¿Quitar ${n} de la web?`)) return;
    setBusy(true);
    try {
      const result = await publishStoreProducts([...checked], published);
      const list = (await getStoreProducts()) || [];
      setProducts(list);
      const current = list.find((p) => p.productId === selectedId);
      if (current) setForm(formOf(current));
      setChecked(new Set());
      setSkipped(result.skipped || []);
      showSuccess(`${count(result.changed, "producto", "productos")} ${published ? "en la web" : "fuera de la web"}.`);
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="content wa-center">
      <div className="wa-head">
        <div>
          <div className="wa-eyebrow">Marketing</div>
          <h1 className="wa-title">Tienda en línea</h1>
          <div className="wa-subtitle">Elige qué productos y colores se ven en la página web.</div>
        </div>
        {!loading && <span className="wa-badge is-LIVE">{count(products.filter((p) => p.published).length, "publicado", "publicados")}</span>}
      </div>

      {skipped.length > 0 && (
        <div className="wa-banner warn mb-3">
          <div>
            <strong>{count(skipped.length, "producto no se publicó", "productos no se publicaron")}:</strong>
            <ul className="st-skipped">{skipped.map((s) => <li key={s}>{s}</li>)}</ul>
            <button type="button" className="wa-link" onClick={() => setSkipped([])}>Cerrar</button>
          </div>
        </div>
      )}

      <div className="wa-ph">
        <ProductList products={products} loading={loading} busy={busy} selectedId={selectedId} checked={checked}
          onCheck={setChecked} onSelect={select} onPublish={publishMany} />
        {product && form ? (
          <ProductForm product={product} form={form} dirty={dirty} busy={busy} onChange={setForm} onSave={save}
            onPhotos={() => { if (canLeave()) navigate("/admin/whatsapp", { state: { waTab: "photos", waProductId: product.productId } }); }} />
        ) : (
          <div className="wa-card wa-ph-detail">
            <div className="wa-empty">
              <strong>Elige un producto de la lista</strong>
              <div>O marca varios con la casilla para publicarlos juntos.</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default StoreManager;
