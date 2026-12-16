import React from "react";
import { Input, Spinner } from "reactstrap";
import ProductPhotos from "./ProductPhotos";
import { CATEGORIES, capital, money, norm, stateOf } from "./storeHelpers";

/** Un producto: a la izquierda sus colores con fotos, a la derecha dónde sale y qué dice en la web. */
function StoreProduct({ product, form, dirty, busy, position, onChange, onSave, onBack, onStep, onPhotosChanged }) {
  const set = (field) => (e) => onChange({ ...form, [field]: e.target.value });
  const sections = CATEGORIES[form.department]?.[1] || [];
  const [tone, label] = stateOf(product);
  const toggleColor = (name) => {
    const others = form.hiddenColors.filter((c) => norm(c) !== norm(name));
    onChange({ ...form, hiddenColors: (others.length < form.hiddenColors.length ? others : [...others, name]).sort() });
  };

  return (
    <>
      <div className="st-nav">
        <button type="button" className="wa-btn sm" onClick={onBack}>‹ Volver al catálogo</button>
        {position.total > 1 && (
          <span>
            <button type="button" className="wa-btn sm" disabled={busy || position.index <= 0} onClick={() => onStep(-1)}>Anterior</button>
            <small>{position.index + 1} de {position.total}</small>
            <button type="button" className="wa-btn sm" disabled={busy || position.index >= position.total - 1}
              onClick={() => onStep(1)}>Siguiente</button>
          </span>
        )}
      </div>
      <div className="st-product">
        <div className="wa-card">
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
          <ProductPhotos key={product.productId} product={product} hiddenColors={form.hiddenColors} onToggleColor={toggleColor}
            onChanged={onPhotosChanged} />
        </div>

        <div className="wa-card st-form">
          <strong>En la página web</strong>
          <div className="wa-field">
            <label htmlFor="st-cat">Categoría</label>
            <Input id="st-cat" type="select" value={form.department} disabled={busy}
              onChange={(e) => {
                const department = e.target.value;
                const keep = CATEGORIES[department]?.[1].includes(form.section);
                onChange({ ...form, department, section: keep ? form.section : "" });
              }}>
              <option value="">Elige…</option>
              {Object.entries(CATEGORIES).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}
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
            <label htmlFor="st-style">Estilo (filtro de la web)</label>
            <Input id="st-style" value={form.webGroup} maxLength={80} placeholder="Casual, Formal, Reversible…" disabled={busy}
              onChange={set("webGroup")} />
          </div>
          <div className="wa-field">
            <label htmlFor="st-desc">Descripción</label>
            <Input id="st-desc" type="textarea" rows={6} maxLength={5000} value={form.description} disabled={busy}
              placeholder="Una característica por línea" onChange={set("description")} />
            {!form.description.trim() && <span className="wa-hint">Se puede publicar sin descripción, pero ayuda a vender.</span>}
          </div>
          <div className="wa-field">
            <label htmlFor="st-measures">Medidas</label>
            <Input id="st-measures" type="textarea" rows={3} maxLength={2000} value={form.measures} disabled={busy}
              placeholder="Alto 9 cm · Ancho 11 cm (una por línea)" onChange={set("measures")} />
          </div>
          <div className="wa-field">
            <label htmlFor="st-video">Video</label>
            <Input id="st-video" value={form.videoUrl} maxLength={2000} disabled={busy}
              placeholder="Enlace de YouTube o Vimeo, o el iframe completo" onChange={set("videoUrl")} />
            <span className="wa-hint">Sale debajo de las fotos del producto. En YouTube: Compartir › copiar enlace.</span>
          </div>
          <div className="wa-field">
            <label htmlFor="st-discount">Descuento web (%)</label>
            <Input id="st-discount" type="number" min="0" max="90" value={form.discountPercent} disabled={busy}
              placeholder="Sin descuento" onChange={set("discountPercent")} />
            <span className="wa-hint">Solo en la página. Vacío = usa la rebaja de Productos, si tiene.</span>
          </div>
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
      </div>
    </>
  );
}

export default StoreProduct;
