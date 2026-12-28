import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { getWaAds, lookupWaCategories, lookupWaProducts, updateWaAd } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const NETWORK = { WHATSAPP: "WhatsApp", FACEBOOK: "Messenger", INSTAGRAM: "Instagram" };

const day = (value) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("es-GT", { day: "numeric", month: "short" }) : "";
};

/** Un anuncio: miniatura, texto, cuántos chats y ventas trajo, y a qué producto o categoría corresponde. */
function AdRow({ ad, categories, canEdit, onSaved }) {
  const [categoryId, setCategoryId] = useState(ad.category_id ? String(ad.category_id) : "");
  const [productId, setProductId] = useState(ad.product_id ? String(ad.product_id) : "");
  const [note, setNote] = useState(ad.note || "");
  const [products, setProducts] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!categoryId) {
      setProducts([]);
      return undefined;
    }
    lookupWaProducts("", categoryId)
      .then((rows) => alive && setProducts(rows || []))
      .catch(() => alive && setProducts([]));
    return () => {
      alive = false;
    };
  }, [categoryId]);

  const dirty = categoryId !== (ad.category_id ? String(ad.category_id) : "")
    || productId !== (ad.product_id ? String(ad.product_id) : "")
    || note.trim() !== (ad.note || "");

  const save = async () => {
    setBusy(true);
    try {
      onSaved(await updateWaAd(ad.id, { categoryId: categoryId || null, productId: productId || null, note }));
      showSuccess("Anuncio guardado.");
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const title = ad.headline || ad.body || "Anuncio sin título";
  return (
    <div className="wa-ad-row">
      {ad.image_url
        ? <a href={ad.source_url || ad.image_url} target="_blank" rel="noopener noreferrer"><img src={ad.image_url} alt="" /></a>
        : <div className="wa-ad-noimg" aria-hidden="true">Sin imagen</div>}
      <div className="wa-ad-main">
        <strong>{title}</strong>
        {ad.headline && ad.body && <span className="wa-hint">{ad.body}</span>}
        <span className="wa-hint">
          {ad.contacts} {Number(ad.contacts) === 1 ? "chat" : "chats"} · {ad.online_sales}{" "}
          {Number(ad.online_sales) === 1 ? "venta en línea" : "ventas en línea"} · llegó por {NETWORK[ad.platform] || "WhatsApp"} ·
          último {day(ad.last_seen_at)}
          {ad.source_url && <> · <a href={ad.source_url} target="_blank" rel="noopener noreferrer">ver publicación</a></>}
        </span>
        <div className="wa-grid">
          <div className="wa-field">
            <label htmlFor={`wa-ad-c-${ad.id}`}>Categoría</label>
            <Input id={`wa-ad-c-${ad.id}`} type="select" value={categoryId} disabled={!canEdit}
              onChange={(e) => { setCategoryId(e.target.value); setProductId(""); }}>
              <option value="">Sin amarrar (el bot lo busca por el título y la imagen)</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Input>
          </div>
          <div className="wa-field">
            <label htmlFor={`wa-ad-p-${ad.id}`}>Producto</label>
            <Input id={`wa-ad-p-${ad.id}`} type="select" value={productId} disabled={!canEdit || !categoryId}
              onChange={(e) => setProductId(e.target.value)}>
              <option value="">{categoryId ? "Toda la categoría" : "Elige primero la categoría"}</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
            </Input>
          </div>
        </div>
        <div className="wa-field">
          <label htmlFor={`wa-ad-n-${ad.id}`}>Indicación para el bot (opcional)</label>
          <Input id={`wa-ad-n-${ad.id}`} value={note} maxLength={600} disabled={!canEdit}
            placeholder="Ej.: es la promoción de 2 billeteras; ofrece también el empaque de regalo"
            onChange={(e) => setNote(e.target.value)} />
        </div>
        {canEdit && (
          <div>
            <button type="button" className="wa-btn sm" disabled={!dirty || busy} onClick={save}>
              {busy ? "Guardando…" : "Guardar"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Configuración > Anuncios de Meta: los anuncios que han traído clientes y a qué producto corresponde cada uno. */
function WaAds({ canEdit = true }) {
  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    let alive = true;
    getWaAds()
      .then((d) => alive && setData(d || { ready: true, ads: [] }))
      .catch((err) => {
        if (!alive) return;
        setData({ ready: true, ads: [] });
        showError(err.message);
      });
    lookupWaCategories().then((rows) => alive && setCategories(rows || [])).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!data) return <Spinner size="sm" />;
  if (!data.ready) {
    return <div className="wa-hint">Falta correr el script 13 (anuncios de Meta) en la base de datos.</div>;
  }
  if (data.ads.length === 0) {
    return (
      <div className="wa-hint">
        Todavía no ha llegado nadie desde un anuncio. Aparecen aquí solos la primera vez que un cliente toca «Enviar mensaje»
        en un anuncio o publicación con botón de WhatsApp, Messenger o Instagram.
      </div>
    );
  }
  return (
    <div className="wa-stack">
      <span className="wa-hint">
        Las ventas en línea cuentan si el mismo celular compró en los {data.attributionDays} días después de llegar por el anuncio.
      </span>
      {data.ads.map((ad) => (
        <AdRow key={`${ad.id}-${ad.product_id || ""}-${ad.category_id || ""}-${ad.note || ""}`} ad={ad} categories={categories}
          canEdit={canEdit} onSaved={setData} />
      ))}
    </div>
  );
}

export default WaAds;
