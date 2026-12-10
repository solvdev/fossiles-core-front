import React, { useCallback, useEffect, useRef, useState } from "react";
import { Input, Spinner } from "reactstrap";
import {
  addWaProductPhoto,
  deleteWaProductPhoto,
  getWaPhotoSummary,
  getWaProductPhotos,
} from "services/whatsappService";
import { uploadImage } from "services/uploadService";
import { showError, showSuccess } from "utils/notificationHelper";
import { ProductPicker } from "./WaKioskTab";

const GENERAL = "__general__";

const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const norm = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** Una casilla por color: sus fotos, subir desde la compu o pegar un enlace. */
function ColorSlot({ title, hint, photos, busy, onUpload, onLink, onDelete }) {
  const fileRef = useRef(null);
  const [link, setLink] = useState("");
  return (
    <div className="wa-photo-slot">
      <div className="wa-photo-slot-head">
        <strong>{title}</strong>
        <span className={`wa-pill ${photos.length ? "ok" : ""}`}>{photos.length ? `${photos.length} foto${photos.length === 1 ? "" : "s"}` : "sin foto"}</span>
      </div>
      {hint && <div className="wa-hint mb-2">{hint}</div>}
      <div className="wa-photo-thumbs">
        {photos.map((p) => (
          <div key={p.id} className="wa-photo-thumb">
            <a href={p.image_url} target="_blank" rel="noopener noreferrer"><img src={p.image_url} alt={title} loading="lazy" /></a>
            <button type="button" className="wa-link danger" disabled={busy} onClick={() => onDelete(p)}>Quitar</button>
          </div>
        ))}
      </div>
      <div className="wa-photo-actions">
        <input ref={fileRef} type="file" accept="image/*" hidden
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onUpload(f); }} />
        <button type="button" className="wa-btn sm outline" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? "Subiendo…" : "Subir foto"}
        </button>
        <Input bsSize="sm" placeholder="o pega un enlace https://…" value={link} disabled={busy}
          onChange={(e) => setLink(e.target.value)} />
        <button type="button" className="wa-btn sm" disabled={busy || !link.trim()}
          onClick={async () => { if (await onLink(link.trim())) setLink(""); }}>Agregar</button>
      </div>
    </div>
  );
}

/**
 * Marketing > WhatsApp > Fotos por color. Se van subiendo poco a poco: el bot manda la foto de cada color cuando el
 * cliente pide ver los colores; lo que no tenga foto usa la foto de referencia del producto.
 */
function WaPhotosTab() {
  const [product, setProduct] = useState(null);
  const [detail, setDetail] = useState(null);
  const [summary, setSummary] = useState([]);
  const [busyKey, setBusyKey] = useState(null);
  const [extraColor, setExtraColor] = useState("");
  const [extraColors, setExtraColors] = useState([]);

  const loadSummary = useCallback(async () => {
    try {
      setSummary((await getWaPhotoSummary()) || []);
    } catch (e) {
      setSummary([]);
    }
  }, []);

  const loadDetail = useCallback(async (id) => {
    if (!id) {
      setDetail(null);
      return;
    }
    try {
      setDetail(await getWaProductPhotos(id));
    } catch (e) {
      showError(e.message);
    }
  }, []);

  useEffect(() => { loadSummary(); }, [loadSummary]);
  useEffect(() => { setExtraColors([]); loadDetail(product?.id); }, [product, loadDetail]);

  const save = async (key, colorName, imageUrl) => {
    setBusyKey(key);
    try {
      await addWaProductPhoto({ productId: product.id, colorName, imageUrl });
      showSuccess("Foto guardada.");
      await loadDetail(product.id);
      loadSummary();
      return true;
    } catch (e) {
      showError(e.message);
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  const upload = async (key, colorName, file) => {
    setBusyKey(key);
    try {
      const r = await uploadImage(file);
      if (!r?.url) throw new Error("No se recibió el enlace de la foto.");
      return await save(key, colorName, r.url);
    } catch (e) {
      showError(e.message);
      setBusyKey(null);
      return false;
    }
  };

  const remove = async (photo) => {
    if (!window.confirm("¿Quitar esta foto? El bot ya no la mandará.")) return;
    try {
      await deleteWaProductPhoto(photo.id);
      await loadDetail(product.id);
      loadSummary();
    } catch (e) {
      showError(e.message);
    }
  };

  // Colores: los que se fabrican + los que ya tienen foto + los que se agreguen a mano.
  const photos = detail?.photos || [];
  const colorNames = [];
  const seen = new Set();
  [...(detail?.colors || []), ...photos.map((p) => p.color_name).filter(Boolean), ...extraColors].forEach((c) => {
    if (!seen.has(norm(c))) { seen.add(norm(c)); colorNames.push(c); }
  });
  const photosOf = (color) => photos.filter((p) => (color === GENERAL ? !p.color_name : norm(p.color_name) === norm(color)));

  return (
    <div>
      <div className="wa-card">
        <div className="wa-card-head">
          <div>
            <h5>Fotos por color</h5>
            <div className="wa-hint">
              Cuando un cliente pide ver un producto y sus colores, el bot manda la foto de cada color que esté aquí.
              Los colores sin foto usan la foto de referencia del producto. Se pueden ir agregando poco a poco.
            </div>
          </div>
        </div>
        <div style={{ maxWidth: 520 }}>
          <ProductPicker value={product} label={product ? `${product.code} · ${product.name}` : ""} onChange={setProduct} />
        </div>
      </div>

      {product && !detail && <Spinner size="sm" />}

      {product && detail && (
        <div className="wa-card">
          <div className="wa-photo-product">
            {detail.image_url ? <img src={detail.image_url} alt={detail.name} /> : <div className="wa-photo-none">Sin foto de referencia</div>}
            <div>
              <div className="wa-card-title">{detail.name}</div>
              <div className="wa-hint">{detail.code} · {detail.category} · {money(detail.sale_price)}</div>
              <div className="wa-hint mt-1">
                {detail.colors?.length ? `Se fabrica en: ${detail.colors.join(", ")}` : "No tiene colores en su receta; agrega el color a mano."}
              </div>
              {detail.ready === false && <div className="wa-banner warn mt-2">Falta correr el script de WhatsApp (tabla wa_product_photo).</div>}
            </div>
          </div>

          <div className="wa-photo-slots">
            {colorNames.map((c) => (
              <ColorSlot key={c} title={c} photos={photosOf(c)} busy={busyKey === c}
                onUpload={(f) => upload(c, c, f)} onLink={(url) => save(c, c, url)} onDelete={remove} />
            ))}
            <ColorSlot title="General (sin color)" hint="Otras vistas del producto: interior, detalle, en uso."
              photos={photosOf(GENERAL)} busy={busyKey === GENERAL}
              onUpload={(f) => upload(GENERAL, null, f)} onLink={(url) => save(GENERAL, null, url)} onDelete={remove} />
          </div>

          <div className="d-flex align-items-center mt-3" style={{ gap: 8, maxWidth: 420 }}>
            <Input bsSize="sm" placeholder="Otro color (p. ej. Vino)" value={extraColor} onChange={(e) => setExtraColor(e.target.value)} />
            <button type="button" className="wa-btn sm" disabled={!extraColor.trim()}
              onClick={() => { setExtraColors([...extraColors, extraColor.trim()]); setExtraColor(""); }}>Agregar color</button>
          </div>
        </div>
      )}

      <div className="wa-card">
        <div className="wa-card-head"><h5>Productos con fotos por color</h5></div>
        {summary.length === 0 ? (
          <div className="wa-empty">Todavía no hay fotos por color. Busca un producto arriba para empezar.</div>
        ) : (
          <div className="wa-table-wrap">
            <table className="wa-table">
              <thead><tr><th>Producto</th><th className="num">Colores con foto</th><th className="num">Fotos</th><th /></tr></thead>
              <tbody>
                {summary.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}<div className="sub">{s.code}</div></td>
                    <td className="num">{s.colors}</td>
                    <td className="num">{s.photos}</td>
                    <td><button type="button" className="wa-link" onClick={() => setProduct({ id: s.id, code: s.code, name: s.name })}>Ver</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default WaPhotosTab;
