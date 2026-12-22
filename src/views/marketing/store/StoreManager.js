import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getStoreProducts, publishStoreProducts, saveStoreProduct } from "services/productWebService";
import { showError, showSuccess } from "utils/notificationHelper";
import StoreCatalog, { groupProducts } from "./StoreCatalog";
import StoreLocations from "./StoreLocations";
import StoreEmails from "./StoreEmails";
import StoreOrders from "./StoreOrders";
import StoreReviews from "./StoreReviews";
import StoreUnpaid from "./StoreUnpaid";
import StoreProduct from "./StoreProduct";
import StoreSectionImages from "./StoreSectionImages";
import StoreSettings from "./StoreSettings";
import StoreSlides from "./StoreSlides";
import { count } from "./storeHelpers";
import "../whatsapp/WhatsAppCenter.css";
import "./StoreManager.css";

const formOf = (p) => ({
  webName: p.webName || "",
  department: p.department || "",
  section: p.section || "",
  webGroup: p.webGroup || "",
  description: p.description || "",
  sortOrder: String(p.sortOrder ?? 0),
  featured: Boolean(p.featured),
  hiddenColors: p.colors.filter((c) => c.hidden).map((c) => c.name).sort(),
  videoUrl: p.videoUrl || "",
  measures: p.measures || "",
  discountPercent: p.discountPercent ? String(Number(p.discountPercent)) : "",
});

const TABS = [
  ["products", "Productos"],
  ["orders", "Pedidos"],
  ["unpaid", "Sin terminar"],
  ["emails", "Correos"],
  ["reviews", "Opiniones"],
  ["slides", "Portada"],
  ["sections", "Fotos de categorías"],
  ["stores", "Tiendas"],
  ["settings", "Ajustes y descuentos"],
];

/**
 * Marketing > Tienda en línea. Catálogo de la página web por categoría y sección; dentro de cada producto, sus colores y fotos.
 * Las fotos (wa_product_photo) son las mismas que manda el bot de WhatsApp.
 */
function StoreManager() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState({ category: "ALL", section: "", status: "ALL", search: "" });
  const [checked, setChecked] = useState(() => new Set());
  const [skipped, setSkipped] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(null);
  // Orden de la lista al abrir un producto: «Siguiente» no salta aunque al guardar cambie de sección o de filtro.
  const [queue, setQueue] = useState([]);
  const [tab, setTab] = useState("products");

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

  const groups = useMemo(() => groupProducts(products, filters), [products, filters]);
  const product = products.find((p) => p.productId === selectedId);
  const dirty = Boolean(product && form && JSON.stringify(form) !== JSON.stringify(formOf(product)));
  const canLeave = () => !dirty || window.confirm("Hay cambios sin guardar en este producto. ¿Salir sin guardarlos?");

  const show = (p) => {
    setSelectedId(p.productId);
    setForm(formOf(p));
  };
  const open = (p) => {
    setQueue(groups.flatMap((g) => g.items.map((i) => i.productId)));
    show(p);
  };
  const step = (by) => {
    const next = products.find((p) => p.productId === queue[queue.indexOf(selectedId) + by]);
    if (next && canLeave()) show(next);
  };

  const save = async (published) => {
    setBusy(true);
    try {
      const saved = await saveStoreProduct(selectedId, { ...form, sortOrder: Number(form.sortOrder) || 0, discountPercent: form.discountPercent === "" ? null : Number(form.discountPercent), published });
      setProducts((list) => list.map((p) => (p.productId === saved.productId ? { ...saved, category: p.category } : p)));
      setForm(formOf(saved));
      showSuccess(published ? "Guardado y publicado en la web." : "Guardado. No se muestra en la web.");
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const publish = async (ids, published) => {
    const n = count(ids.length, "producto", "productos");
    if (ids.length > 1 && !window.confirm(published ? `¿Publicar ${n} en la web?` : `¿Quitar ${n} de la web?`)) return;
    setBusy(true);
    try {
      const result = await publishStoreProducts(ids, published);
      await load();
      if (ids.length > 1) setChecked(new Set());
      setSkipped(result.skipped || []);
      if (result.changed) showSuccess(`${count(result.changed, "producto", "productos")} ${published ? "en la web" : "fuera de la web"}.`);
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
          <div className="wa-subtitle">Todo lo que se ve en la página web: productos, portada, categorías, tiendas y ajustes, y los pedidos que llegan de ahí. El bot de WhatsApp usa las mismas fotos.</div>
        </div>
        {!loading && <span className="wa-badge is-LIVE">{count(products.filter((p) => p.published).length, "publicado", "publicados")}</span>}
      </div>

      <nav className="wa-tabs" aria-label="Secciones de la tienda en línea">
        {TABS.map(([key, label]) => (
          <button type="button" key={key} className={`wa-tab ${tab === key ? "is-on" : ""}`}
            onClick={() => { if (tab === "products" && !canLeave()) return; setTab(key); }}>
            {label}
          </button>
        ))}
      </nav>

      {tab === "orders" && <StoreOrders />}
      {tab === "unpaid" && <StoreUnpaid />}
      {tab === "emails" && <StoreEmails />}
      {tab === "reviews" && <StoreReviews />}
      {tab === "slides" && <StoreSlides />}
      {tab === "sections" && <StoreSectionImages />}
      {tab === "stores" && <StoreLocations />}
      {tab === "settings" && <StoreSettings onDiscounted={load} />}

      {tab === "products" && skipped.length > 0 && (
        <div className="wa-banner warn mb-3">
          <div>
            <strong>{count(skipped.length, "producto no se publicó", "productos no se publicaron")}:</strong>
            <ul className="st-skipped">{skipped.map((s) => <li key={s}>{s}</li>)}</ul>
            <button type="button" className="wa-link" onClick={() => setSkipped([])}>Cerrar</button>
          </div>
        </div>
      )}

      {tab !== "products" ? null : product && form ? (
        <StoreProduct product={product} form={form} dirty={dirty} busy={busy}
          position={{ index: queue.indexOf(selectedId), total: queue.length }} onChange={setForm} onSave={save} onStep={step}
          onBack={() => { if (canLeave()) setSelectedId(null); }} onPhotosChanged={load} />
      ) : (
        <StoreCatalog products={products} groups={groups} loading={loading} busy={busy} filters={filters} onFilters={setFilters}
          checked={checked} onChecked={setChecked} onOpen={open} onPublish={publish} />
      )}
    </div>
  );
}

export default StoreManager;
