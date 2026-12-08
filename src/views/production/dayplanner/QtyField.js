import React, { useEffect, useState } from "react";

/**
 * Cantidad que se confirma al salir del campo o con Enter, para que al escribir «12» no se
 * aplique primero «1». Vacío equivale a 0.
 */
export default function QtyField({ value, max, label, onCommit, className = "dp-qf" }) {
  const [draft, setDraft] = useState(value ? String(value) : "");
  useEffect(() => { setDraft(value ? String(value) : ""); }, [value]);
  const commit = () => {
    let n = Math.max(0, Math.floor(Number(draft) || 0));
    if (max !== undefined) n = Math.min(n, max);
    if (n !== value) onCommit(n);
    else setDraft(value ? String(value) : "");
  };
  return (
    <input
      type="number" min="0" max={max} inputMode="numeric" placeholder="0"
      className={`${className}${value > 0 ? " is-set" : ""}`} aria-label={label}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
    />
  );
}
