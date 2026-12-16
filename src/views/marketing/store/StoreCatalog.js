import React from "react";
import { Input, Spinner } from "reactstrap";
import { CATEGORIES, NONE, capital, categoryOf, count, money, norm, stateOf } from "./storeHelpers";

const STATUS = [
  ["ALL", "Todos"],
  ["ON", "Publicados"],
  ["READY", "Listos"],
  ["MISSING", "Incompletos"],
];
const MAX_THUMBS = 5;

const hasStatus = (p, status) => status === "ALL"
  || (status === "ON" && p.published)
  || (status === "READY" && !p.published && p.missing.length === 0)
  || (status === "MISSING" && p.missing.length > 0);

/** Grupos categoría + sección en el orden del menú de la web; dentro, el mismo orden que ve el cliente. */
export function groupProducts(products, { category, section, status, search }) {
  const words = norm(search).split(" ").filter(Boolean);
  const shown = products.filter((p) => {
    if (category !== "ALL" && categoryOf(p) !== category) return false;
    if (section && p.section !== section) return false;
    if (!hasStatus(p, status)) return false;
    const text = norm(`${p.code} ${p.name} ${p.webName || ""} ${p.category || ""} ${p.colors.map((c) => c.name).join(" ")}`);
    return words.every((w) => text.includes(w));
  });
  const groups = [];
  const add = (key, title, items) => {
    if (!items.length) return;
    groups.push({ key, title, items: [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "es")) });
  };
  Object.entries(CATEGORIES).forEach(([key, [name, sections]]) => {
    const own = shown.filter((p) => p.department === key);
    sections.forEach((s) => add(`${key}-${s}`, `${name} · ${capital(s)}`, own.filter((p) => p.section === s)));
    add(`${key}-none`, `${name} · Sin sección`, own.filter((p) => !sections.includes(p.section)));
  });
  add(NONE, "Sin categoría", shown.filter((p) => categoryOf(p) === NONE));
  return groups;
}

function ProductCard({ product: p, checked, busy, onCheck, onOpen, onPublish }) {
  const [tone, label] = stateOf(p);
  const name = p.webName || p.name;
  return (
    <article className={`st-card ${p.published ? "on" : ""}`}>
      <input type="checkbox" className="st-card-check" aria-label={`Marcar ${name}`} checked={checked}
        onChange={(e) => onCheck([p.productId], e.target.checked)} />
      <button type="button" className="st-card-open" onClick={() => onOpen(p)}>
        {p.cover
          ? <img className="st-cover" src={p.cover} alt="" loading="lazy" />
          : <span className="st-cover wa-ph-noimg">Sin foto</span>}
        <strong>{name}{p.featured && <span title="Destacado"> ★</span>}</strong>
        <small>{p.code} · {money(p.salePrice ?? p.price)}</small>
        <span className="st-thumbs">
          {p.colors.slice(0, MAX_THUMBS).map((c) => (
            <img key={c.name} src={c.cover} alt={c.name} title={`${c.name}${c.hidden ? " (oculto)" : ""}`} loading="lazy"
              className={c.hidden || !c.known ? "off" : ""} />
          ))}
          {p.colors.length > MAX_THUMBS && <small>+{p.colors.length - MAX_THUMBS}</small>}
          {p.colors.length === 0 && <small>{p.referencePhoto ? "Foto de referencia" : "Sin colores con foto"}</small>}
        </span>
      </button>
      <div className="st-card-foot">
        <span className={`st-state ${tone}`}>{label}</span>
        <button type="button" className={`wa-switch st-switch ${p.published ? "is-on" : ""}`} aria-pressed={p.published}
          aria-label={`Mostrar ${name} en la web`} title={p.published ? "Quitar de la web" : "Mostrar en la web"}
          disabled={busy || (!p.published && p.missing.length > 0)} onClick={() => onPublish([p.productId], !p.published)} />
      </div>
    </article>
  );
}

/** Todos los productos, por categoría y sección, con sus colores a la vista. */
function StoreCatalog({ products, groups, loading, busy, filters, onFilters, checked, onChecked, onOpen, onPublish }) {
  const set = (changes) => onFilters({ ...filters, ...changes });
  const inCategory = products.filter((p) => filters.category === "ALL" || categoryOf(p) === filters.category);
  const inSection = inCategory.filter((p) => !filters.section || p.section === filters.section);
  const sections = CATEGORIES[filters.category]?.[1] || [];
  const check = (ids, on) => {
    const next = new Set(checked);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    onChecked(next);
  };
  const tabs = [["ALL", "Todas"], ...Object.entries(CATEGORIES).map(([key, [name]]) => [key, name]), [NONE, "Sin categoría"]];

  return (
    <>
      <nav className="wa-tabs st-tabs" aria-label="Categorías">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" className={`wa-tab ${filters.category === key ? "is-on" : ""}`}
            aria-current={filters.category === key ? "page" : undefined} onClick={() => set({ category: key, section: "" })}>
            {label} <span className="st-n">{products.filter((p) => key === "ALL" || categoryOf(p) === key).length}</span>
          </button>
        ))}
      </nav>

      <div className="st-tools">
        <Input type="search" aria-label="Buscar producto" placeholder="Buscar por nombre, código o color" value={filters.search}
          onChange={(e) => set({ search: e.target.value })} />
        <div className="wa-chips" role="group" aria-label="Estado">
          {STATUS.map(([key, label]) => (
            <button key={key} type="button" className={`wa-chip round ${filters.status === key ? "is-on" : ""}`}
              aria-pressed={filters.status === key} onClick={() => set({ status: key })}>
              {label}<span className="n">{inSection.filter((p) => hasStatus(p, key)).length}</span>
            </button>
          ))}
        </div>
      </div>
      {sections.length > 0 && (
        <div className="wa-chips st-sections" role="group" aria-label="Sección">
          {["", ...sections].map((s) => (
            <button key={s || "all"} type="button" className={`wa-chip accent ${filters.section === s ? "is-on" : ""}`}
              aria-pressed={filters.section === s} onClick={() => set({ section: s })}>
              {s ? capital(s) : "Todas las secciones"}
              {s && <span className="n">{inCategory.filter((p) => p.section === s).length}</span>}
            </button>
          ))}
        </div>
      )}

      {checked.size > 0 && (
        <div className="st-batch">
          <strong>{count(checked.size, "producto marcado", "productos marcados")}</strong>
          <button type="button" className="wa-btn sm primary" disabled={busy} onClick={() => onPublish([...checked], true)}>Publicar</button>
          <button type="button" className="wa-btn sm" disabled={busy} onClick={() => onPublish([...checked], false)}>Quitar de la web</button>
          <button type="button" className="wa-link" disabled={busy} onClick={() => onChecked(new Set())}>Desmarcar</button>
        </div>
      )}

      {loading && <div className="p-4"><Spinner size="sm" /></div>}
      {!loading && groups.length === 0 && <div className="wa-card wa-empty mt-3">No hay productos con ese filtro.</div>}
      {groups.map((g) => (
        <section key={g.key} className="st-group">
          <label className="st-group-head">
            <input type="checkbox" checked={g.items.every((p) => checked.has(p.productId))}
              onChange={(e) => check(g.items.map((p) => p.productId), e.target.checked)} />
            <span className="st-group-title">{g.title}</span>
            <small>
              {count(g.items.length, "producto", "productos")} · {count(g.items.filter((p) => p.published).length, "publicado", "publicados")}
            </small>
          </label>
          <div className="st-cards">
            {g.items.map((p) => (
              <ProductCard key={p.productId} product={p} checked={checked.has(p.productId)} busy={busy} onCheck={check}
                onOpen={onOpen} onPublish={onPublish} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

export default StoreCatalog;
