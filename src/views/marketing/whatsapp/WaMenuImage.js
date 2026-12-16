import React, { useEffect, useState } from "react";
import { Spinner } from "reactstrap";
import { getWaMessageMenuImage, previewWaMenuImage } from "services/whatsappService";

/**
 * Menú con fotos del chatbot (una sola imagen con los productos o colores). El back la dibuja: desde la receta
 * (spec, en «Probar el bot») o desde un mensaje ya enviado (messageId, en Conversaciones).
 */
export default function WaMenuImage({ spec, messageId, alt }) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  const specKey = spec ? JSON.stringify(spec) : "";

  useEffect(() => {
    let url = null;
    let alive = true;
    setSrc(null);
    setFailed(false);
    const load = messageId ? getWaMessageMenuImage(messageId) : previewWaMenuImage(JSON.parse(specKey || "null"));
    load
      .then((u) => {
        url = u;
        if (alive) setSrc(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [messageId, specKey]);

  if (failed) return <span className="wa-hint">No se pudo dibujar la imagen del menú.</span>;
  if (!src) return <Spinner size="sm" />;
  return (
    <a className="wa-menu-img" href={src} target="_blank" rel="noopener noreferrer">
      <img src={src} alt={alt || "Menú con fotos"} />
    </a>
  );
}
