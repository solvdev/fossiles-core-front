import React from "react";

const FALLBACK_HELP = "Sin recepciones de este cuero: el costo usa el promedio de lista de proveedores.";

/** Insignia cuando el back costea el cuero con promedio de lista. */
export default function LeatherCostSourceBadge({ costSource, className = "cst-flag cst-flag--mid" }) {
  if (costSource !== "LIST_AVG_FALLBACK") return null;
  return (
    <span className={className} title={FALLBACK_HELP}>
      Promedio de lista
    </span>
  );
}
