import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Input, Spinner } from "reactstrap";
import {
  addWaProductPhoto,
  deleteWaProductPhoto,
  getWaPhotoSummary,
  getWaProductPhotos,
  reorderWaProductPhotos,
  setWaProductPhotoSide,
} from "services/whatsappService";
import { uploadImage } from "services/uploadService";
import { showError, showSuccess } from "utils/notificationHelper";
import { preparePhoto } from "./waPhotoFile";

const GENERAL = "__general__";
const MAX_PER_COLOR = 10;
const SIDES = [
  ["FRENTE", "Frente"],
  ["ATRAS", "Atrás"],
  ["LADO", "De lado"],
  ["DENTRO", "Por dentro"],
  ["DETALLE", "Detalle"],
  ["USO", "En uso"],
];
const FILTERS = [
  ["ALL", "Todos"],
  ["MISSING", "Sin fotos"],
  ["DONE", "Con fotos"],
];

const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const norm = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Lista de productos que ofrece el bot, con buscador y avance de fotos. */
function ProductList({ products, loading, selectedId, onSelect }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const shown = useMemo(() => {
    const words = norm(search).split(/\s+/).filter(Boolean);
    return products.filter((p) => {
      if (filter === "MISSING" && Number(p.photos) > 0) return false;
      if (filter === "DONE" && Number(p.photos) === 0) return false;
      const text = norm(`${p.code} ${p.name} ${p.category}`);
      return words.every((w) => text.includes(w));
    });
  }, [products, search, filter]);

  return (
    <div className="wa-card wa-ph-list">
      <Input bsSize="sm" type="search" aria-label="Buscar producto" placeholder="Buscar por nombre, código o categoría"
        value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="wa-ph-filters" role="group" aria-label="Filtrar productos">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" className={filter === key ? "on" : ""} aria-pressed={filter === key}
            onClick={() => setFilter(key)}>{label}</button>
        ))}
      </div>
      <div className="wa-hint mb-1">{count(shown.length, "producto", "productos")}</div>
      <div className="wa-ph-rows">
        {loading && <div className="p-3"><Spinner size="sm" /></div>}
        {!loading && shown.length === 0 && <div className="wa-empty">No hay productos con ese filtro.</div>}
        {shown.map((p) => (
          <button key={p.id} type="button" className={`wa-ph-row ${p.id === selectedId ? "on" : ""}`} onClick={() => onSelect(p.id)}>
            {p.cover ? <img src={p.cover} alt="" loading="lazy" /> : <span className="wa-ph-noimg">Sin foto</span>}
            <span className="wa-ph-row-text">
              <strong>{p.name}</strong>
              <small>{p.code}</small>
              <small className={Number(p.photos) ? "ok" : ""}>
                {Number(p.photos)
                  ? `${count(Number(p.colors), "color", "colores")} · ${count(Number(p.photos), "foto", "fotos")}`
                  : "Sin fotos por color"}
              </small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Una foto del color: si es la portada, qué lado muestra y moverla o quitarla. */
function PhotoTile({ photo, index, total, title, canMark, busy, onSide, onMove, onDelete }) {
  return (
    <div className={`wa-ph-tile ${index === 0 ? "cover" : ""}`}>
      <a href={photo.image_url} target="_blank" rel="noopener noreferrer" title="Ver grande">
        <img src={photo.image_url} alt={`${title}, foto ${index + 1}`} loading="lazy" />
        {index === 0 && <span className="wa-ph-badge">Portada</span>}
      </a>
      <Input type="select" bsSize="sm" aria-label={`Lado de la foto ${index + 1}`} value={photo.side || ""}
        disabled={busy || !canMark} onChange={(e) => onSide(photo, e.target.value || null)}>
        <option value="">Sin marcar</option>
        {SIDES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </Input>
      <div className="wa-ph-tile-actions">
        {total > 1 && (
          <span>
            <button type="button" className="wa-ph-icon" disabled={busy || index === 0} aria-label="Mover antes" title="Mover antes"
              onClick={() => onMove(index, index - 1)}>‹</button>
            <button type="button" className="wa-ph-icon" disabled={busy || index === total - 1} aria-label="Mover después"
              title="Mover después" onClick={() => onMove(index, index + 1)}>›</button>
          </span>
        )}
        {index > 0 && <button type="button" className="wa-link" disabled={busy} onClick={() => onMove(index, 0)}>Usar de portada</button>}
        <button type="button" className="wa-link danger" disabled={busy} onClick={() => onDelete(photo)}>Quitar</button>
      </div>
    </div>
  );
}

/** Las fotos del color elegido y dónde soltar las nuevas (varias a la vez). */
function ColorPanel({ title, general, photos, progress, canMark, busy, onFiles, onLink, onSide, onMove, onDelete }) {
  const fileRef = useRef(null);
  const [link, setLink] = useState("");
  const [over, setOver] = useState(false);
  const full = photos.length >= MAX_PER_COLOR;
  const drop = (e) => {
    e.preventDefault();
    setOver(false);
    if (!busy && !full) onFiles([...e.dataTransfer.files]);
  };
  return (
    <div>
      <div className="wa-ph-panel-head">
        <div>
          <strong>{title}</strong>
          <div className="wa-hint">
            {general
              ? "Sirven para cualquier color: por dentro, un detalle o el producto en uso."
              : "La portada sale cuando piden ver los colores. Las demás, cuando piden verlo por dentro, por atrás o más fotos."}
          </div>
        </div>
        <span className="wa-hint">{photos.length} de {MAX_PER_COLOR}</span>
      </div>
      <div className="wa-ph-grid">
        {photos.map((p, i) => (
          <PhotoTile key={p.id} photo={p} index={i} total={photos.length} title={title} canMark={canMark} busy={busy}
            onSide={onSide} onMove={onMove} onDelete={onDelete} />
        ))}
        {!full && (
          <button type="button" className={`wa-ph-drop ${over ? "over" : ""}`} disabled={busy} onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
            {progress ? <><Spinner size="sm" /><span>Subiendo {progress.done + 1} de {progress.total}…</span></> : (
              <><span className="plus" aria-hidden="true">+</span><strong>Subir fotos</strong><small>Elige varias o arrástralas aquí</small></>
            )}
          </button>
        )}
      </div>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden
        onChange={(e) => { const files = [...e.target.files]; e.target.value = ""; onFiles(files); }} />
      {!full && (
        <details className="wa-ph-link">
          <summary>Agregar con un enlace</summary>
          <div>
            <Input bsSize="sm" aria-label="Enlace de la foto" placeholder="https://…" value={link} disabled={busy}
              onChange={(e) => setLink(e.target.value)} />
            <button type="button" className="wa-btn sm outline" disabled={busy || !link.trim()}
              onClick={async () => { if (await onLink(link.trim())) setLink(""); }}>Agregar</button>
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * Marketing > WhatsApp > Fotos por color. Cada color tiene una portada y las fotos de sus otros lados. Cuando piden ver los
 * colores el bot manda la portada de cada uno; cuando piden verlo por dentro o más fotos, manda los otros lados.
 */
function WaPhotosTab({ initialProductId = null }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [productId, setProductId] = useState(initialProductId);
  const [detail, setDetail] = useState(null);
  const [active, setActive] = useState(null);
  const [extraColors, setExtraColors] = useState([]);
  const [newColor, setNewColor] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const current = useRef(initialProductId);

  const loadProducts = useCallback(async () => {
    try {
      setProducts((await getWaPhotoSummary()) || []);
    } catch (e) {
      showError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Si cambian de producto mientras carga otro, se descarta la respuesta que ya no toca.
  const loadDetail = useCallback(async (id) => {
    try {
      const d = await getWaProductPhotos(id);
      if (current.current === id) setDetail(d);
    } catch (e) {
      showError(e.message);
    }
  }, []);

  useEffect(() => { loadProducts(); }, [loadProducts]);

  // Desde «Tienda en línea» se llega con el producto ya elegido.
  useEffect(() => { if (initialProductId) loadDetail(initialProductId); }, [initialProductId, loadDetail]);

  const select = (id) => {
    if (busy || id === productId) return;
    current.current = id;
    setProductId(id);
    setDetail(null);
    setActive(null);
    setExtraColors([]);
    loadDetail(id);
  };

  const refresh = () => Promise.all([loadDetail(productId), loadProducts()]);

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
      await refresh();
      return true;
    } catch (e) {
      showError(e.message);
      return false;
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  // Colores: los que se fabrican + los que ya tienen foto + los que se agreguen a mano. Primero los que ya tienen fotos.
  const photos = detail?.photos || [];
  const photosOf = (color) => photos.filter((p) => (color === GENERAL ? !p.color_name : norm(p.color_name) === norm(color)));
  const colors = [];
  const seen = new Set();
  [...photos.map((p) => p.color_name).filter(Boolean), ...(detail?.colors || []), ...extraColors].forEach((c) => {
    if (!seen.has(norm(c))) { seen.add(norm(c)); colors.push(c); }
  });
  const color = active ?? colors[0] ?? GENERAL;
  const list = photosOf(color);
  const colorName = color === GENERAL ? null : color;

  const uploadAll = async (files) => {
    const images = files.filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    if (!images.length) {
      if (files.length) showError("Elige fotos (JPG o PNG).");
      return;
    }
    const room = MAX_PER_COLOR - list.length;
    const batch = images.slice(0, room);
    const failed = [];
    setActive(color);
    await run(async () => {
      for (let i = 0; i < batch.length; i++) {
        setProgress({ done: i, total: batch.length });
        try {
          const r = await uploadImage(await preparePhoto(batch[i]));
          if (!r?.url) throw new Error("No se recibió el enlace de la foto.");
          await addWaProductPhoto({ productId, colorName, imageUrl: r.url });
        } catch (e) {
          failed.push(e.message);
        }
      }
    });
    const saved = batch.length - failed.length;
    if (saved) showSuccess(`${count(saved, "foto guardada", "fotos guardadas")}.`);
    if (failed.length) showError(`${count(failed.length, "foto no se subió", "fotos no se subieron")}: ${failed[0]}`);
    if (images.length > room) showError(`Solo caben ${MAX_PER_COLOR} fotos por color; ${images.length - room} quedaron fuera.`);
  };

  const move = (from, to) => {
    const ids = list.map((p) => p.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    return run(() => reorderWaProductPhotos(ids));
  };

  const remove = (photo) => {
    if (!window.confirm("¿Quitar esta foto? El bot ya no la mandará.")) return;
    setActive(color);
    run(() => deleteWaProductPhoto(photo.id));
  };

  const addColor = () => {
    const name = newColor.trim();
    if (!name) return;
    const existing = colors.find((c) => norm(c) === norm(name));
    if (!existing) setExtraColors([...extraColors, name]);
    setActive(existing || name);
    setNewColor("");
  };

  return (
    <div className="wa-ph">
      <ProductList products={products} loading={loading} selectedId={productId} onSelect={select} />

      <div className="wa-card wa-ph-detail">
        {!productId && (
          <div className="wa-empty">
            <strong>Elige un producto de la lista</strong>
            <div>Verás sus colores y las fotos de cada lado que manda el bot.</div>
          </div>
        )}
        {productId && !detail && <Spinner size="sm" />}
        {detail && (
          <>
            <div className="wa-ph-title">
              <h5>{detail.name}</h5>
              <div className="wa-hint">{detail.code} · {detail.category} · {money(detail.sale_price)}</div>
            </div>
            {detail.ready === false && <div className="wa-banner warn mb-3">Falta correr el script de WhatsApp (tabla wa_product_photo).</div>}
            {detail.ready !== false && detail.sidesReady === false && (
              <div className="wa-banner warn mb-3">Para marcar qué lado es cada foto falta correr el script 09-fotos-por-lado.sql.</div>
            )}

            <div className="wa-ph-colors" role="group" aria-label="Colores">
              {[...colors, GENERAL].map((c) => {
                const own = photosOf(c);
                return (
                  <button key={c} type="button" className={`wa-ph-color ${c === color ? "on" : ""}`} aria-pressed={c === color}
                    disabled={busy} onClick={() => setActive(c)}>
                    {own[0] ? <img src={own[0].image_url} alt="" loading="lazy" /> : <span className="wa-ph-noimg">Sin foto</span>}
                    <span>{c === GENERAL ? "General" : c}</span>
                    <small>{own.length ? count(own.length, "foto", "fotos") : "—"}</small>
                  </button>
                );
              })}
            </div>
            <form className="wa-ph-newcolor" onSubmit={(e) => { e.preventDefault(); addColor(); }}>
              <Input bsSize="sm" aria-label="Otro color" placeholder="Otro color (p. ej. Vino)" value={newColor} maxLength={80}
                onChange={(e) => setNewColor(e.target.value)} />
              <button type="submit" className="wa-btn sm outline" disabled={busy || !newColor.trim()}>Agregar color</button>
            </form>

            <ColorPanel key={`${productId}-${color}`} title={color === GENERAL ? "General (sin color)" : color} general={color === GENERAL}
              photos={list} progress={progress} canMark={detail.sidesReady !== false} busy={busy} onFiles={uploadAll}
              onLink={(url) => { setActive(color); return run(() => addWaProductPhoto({ productId, colorName, imageUrl: url })); }}
              onSide={(photo, side) => run(() => setWaProductPhotoSide(photo.id, side))} onMove={move} onDelete={remove} />
          </>
        )}
      </div>
    </div>
  );
}

export default WaPhotosTab;
