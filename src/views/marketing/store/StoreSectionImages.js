import React, { useCallback, useEffect, useState } from "react";
import { Spinner } from "reactstrap";
import { deleteSectionImage, getSectionImages, saveSectionImage } from "services/storeSiteService";
import { showError, showSuccess } from "utils/notificationHelper";
import ImagePicker from "./ImagePicker";
import { CATEGORIES, capital } from "./storeHelpers";

/** Foto de cada categoría (portada de Dama, Caballero, Niños) y de cada sección. Sin foto aquí, la página usa la de siempre. */
function StoreSectionImages() {
  const [images, setImages] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = (await getSectionImages()) || [];
      setImages(Object.fromEntries(list.map((i) => [`${i.department}/${i.section || ""}`, i.imageUrl])));
    } catch (e) {
      showError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const change = async (department, section, imageUrl) => {
    setBusy(true);
    try {
      if (imageUrl) await saveSectionImage({ department, section, imageUrl });
      else await deleteSectionImage(department, section);
      setImages((m) => ({ ...m, [`${department}/${section}`]: imageUrl || undefined }));
      showSuccess(imageUrl ? "Foto guardada." : "Foto quitada: vuelve la de siempre.");
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="wa-card"><Spinner size="sm" /> Cargando…</div>;

  return Object.entries(CATEGORIES).map(([key, [name, sections]]) => (
    <div className="wa-card mb-3" key={key}>
      <strong>{name}</strong>
      <div className="wa-hint mb-2">La portada sale en el inicio y arriba de la categoría; cada sección, en su cuadro.</div>
      <div className="st-tiles">
        <ImagePicker label="Portada de la categoría" value={images[`${key}/`]} optional disabled={busy}
          onChange={(url) => change(key, "", url)} />
        {sections.map((s) => (
          <ImagePicker key={s} label={capital(s)} value={images[`${key}/${s}`]} optional disabled={busy}
            onChange={(url) => change(key, s, url)} />
        ))}
      </div>
    </div>
  ));
}

export default StoreSectionImages;
