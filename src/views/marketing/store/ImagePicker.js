import React, { useRef, useState } from "react";
import { Spinner } from "reactstrap";
import { uploadImage } from "services/uploadService";
import { showError } from "utils/notificationHelper";
import { preparePhoto } from "./photoFile";
import { imageSrc } from "./storeHelpers";

/** Una foto: muestra la actual y deja subir otra (se reduce antes de subir) o quitarla. */
function ImagePicker({ label, value, onChange, disabled, hint, wide, optional }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const r = await uploadImage(await preparePhoto(file, wide ? 2400 : 1600));
      if (!r?.url) throw new Error("No se recibió el enlace de la foto.");
      onChange(r.url);
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wa-field st-image">
      <span className="wa-label">{label}</span>
      <div className={`st-image-box ${wide ? "wide" : ""}`}>
        {value ? <img src={imageSrc(value)} alt="" /> : <span className="wa-hint">Sin foto</span>}
      </div>
      <div className="st-image-actions">
        <button type="button" className="wa-btn sm" disabled={disabled || busy} onClick={() => input.current?.click()}>
          {value ? "Cambiar foto" : "Subir foto"}
        </button>
        {value && optional && (
          <button type="button" className="wa-btn sm" disabled={disabled || busy} onClick={() => onChange("")}>Quitar</button>
        )}
        {busy && <Spinner size="sm" />}
      </div>
      {hint && <span className="wa-hint">{hint}</span>}
      <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
    </div>
  );
}

export default ImagePicker;
