import { useEffect, useState } from "react";
import { getLeatherRequisitionMode } from "../services/leatherInventoryService";

/**
 * Modo de entrega de cuero. Con {@code byMaterials} el cuero de las tareas solo lo entrega Materiales
 * (Entrega de Materiales → Cuero por entregar) y las pantallas de producción ya no ofrecen entregarlo.
 * {@code canDeliver}: el usuario tiene el permiso de Materiales (o es admin).
 */
export default function useLeatherByMaterials() {
  const [mode, setMode] = useState({ byMaterials: false, canDeliver: true });
  useEffect(() => {
    let alive = true;
    getLeatherRequisitionMode().then((m) => {
      if (alive) {
        setMode({ byMaterials: Boolean(m?.materialsOwnsLeather), canDeliver: m?.canDeliver !== false });
      }
    });
    return () => {
      alive = false;
    };
  }, []);
  return mode;
}
