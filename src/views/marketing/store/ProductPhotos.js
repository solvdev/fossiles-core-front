import React, { useCallback, useEffect, useRef, useState } from "react";
import { Input, Spinner } from "reactstrap";
import {
  addWaProductPhoto,
  deleteWaProductPhoto,
  getWaProductPhotos,
  reorderWaProductPhotos,
  setWaProductPhotoSide,
} from "services/whatsappService";
import { uploadImage } from "services/uploadService";
import { showError, showSuccess } from "utils/notificationHelper";
import { preparePhoto } from "./photoFile";
import { count, norm } from "./storeHelpers";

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
function ColorPanel({ title, general, web, photos, progress, canMark, busy, onToggleWeb, onFiles, onLink, onSide, onMove, onDelete }) {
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
              : "La portada es la primera que se ve en la web y la que manda el bot. Las demás son los otros lados."}
          </div>
        </div>
        {web && (
          <div className="st-web">
            <span className="wa-hint">
              {web.known
                ? (web.hidden ? "Oculto en la web" : "Se ve en la web")
                : "No está en el catálogo de Colores: la web no lo puede vender"}
            </span>
            {web.known && (
              <button type="button" className={`wa-switch st-switch ${web.hidden ? "" : "is-on"}`} aria-pressed={!web.hidden}
                aria-label={`Mostrar ${title} en la web`} onClick={onToggleWeb} />
            )}
          </div>
        )}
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
 * Colores del producto con sus fotos. Cada color tiene una portada y las fotos de sus otros lados; las fotos se guardan al
 * instante y las usan la web y el bot. Mostrar u ocultar un color en la web se guarda con el resto de la ficha.
 */
function ProductPhotos({ product, hiddenColors, onToggleColor, onChanged }) {
  const { productId } = product;
  const [detail, setDetail] = useState(null);
  const [active, setActive] = useState(null);
  const [extraColors, setExtraColors] = useState([]);
  const [newColor, setNewColor] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);

  const loadDetail = useCallback(async () => {
    try {
      setDetail(await getWaProductPhotos(productId));
    } catch (e) {
      showError(e.message);
    }
  }, [productId]);

  useEffect(() => { loadDetail(); }, [loadDetail]);

  const refresh = () => Promise.all([loadDetail(), onChanged()]);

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
    if (!window.confirm("¿Quitar esta foto? Ya no saldrá en la web ni la mandará el bot.")) return;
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

  const webColor = (c) => product.colors.find((x) => norm(x.name) === norm(c));
  const isHidden = (c) => hiddenColors.some((h) => norm(h) === norm(c));
  const own = color === GENERAL ? null : webColor(color);

  if (!detail) return <Spinner size="sm" />;
  return (
    <>
      {detail.ready === false && <div className="wa-banner warn mb-3">Falta correr el script de WhatsApp (tabla wa_product_photo).</div>}
      {detail.ready !== false && detail.sidesReady === false && (
        <div className="wa-banner warn mb-3">Para marcar qué lado es cada foto falta correr el script 09-fotos-por-lado.sql.</div>
      )}

      {product.referencePhoto && (
        <div className="st-reference">
          <img src={product.cover} alt={`Foto de referencia de ${product.name}`} />
          <div>
            <strong>Usa su foto de referencia</strong>
            <div className="wa-hint">
              Es la foto del producto en Core y sale en la web sin elegir color. Al subir la primera foto aquí abajo, deja de usarse.
            </div>
          </div>
        </div>
      )}

      <div className="st-variants-title">
        <strong>Colores</strong> <span className="wa-hint">Elige uno para ver y cambiar sus fotos.</span>
      </div>
      <div className="wa-ph-colors" role="group" aria-label="Colores">
        {[...colors, GENERAL].map((c) => {
          const mine = photosOf(c);
          const off = c !== GENERAL && mine.length > 0 && (isHidden(c) || webColor(c)?.known === false);
          return (
            <button key={c} type="button" className={`wa-ph-color ${c === color ? "on" : ""} ${off ? "st-off" : ""}`} aria-pressed={c === color}
              disabled={busy} onClick={() => setActive(c)}>
              {mine[0] ? <img src={mine[0].image_url} alt="" loading="lazy" /> : <span className="wa-ph-noimg">Sin foto</span>}
              <span>{c === GENERAL ? "General" : c}</span>
              <small>{mine.length ? `${count(mine.length, "foto", "fotos")}${off ? " · oculto" : ""}` : "Sin fotos"}</small>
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
        web={own && { known: own.known, hidden: isHidden(color) }} onToggleWeb={() => onToggleColor(own.name)}
        photos={list} progress={progress} canMark={detail.sidesReady !== false} busy={busy} onFiles={uploadAll}
        onLink={(url) => { setActive(color); return run(() => addWaProductPhoto({ productId, colorName, imageUrl: url })); }}
        onSide={(photo, side) => run(() => setWaProductPhotoSide(photo.id, side))} onMove={move} onDelete={remove} />
    </>
  );
}

export default ProductPhotos;
