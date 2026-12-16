import React, { useEffect, useState } from "react";
import { Spinner } from "reactstrap";
import { getWaCatalogStatus, syncWaCatalog } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const BATCH_STATUS = { finished: "terminado", in_progress: "en proceso", started: "en proceso", error: "con error" };

/**
 * Sincronización del catálogo de Meta: el sistema sube los productos (nombre, precio, foto) y Meta los revisa.
 * Aquí se ve cuándo fue la última vez, cuántos quedaron y qué productos rechazó Meta.
 */
export default function WaCatalogSync({ catalogId, dirty }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);

  const check = async () => {
    setChecking(true);
    try {
      setStatus(await getWaCatalogStatus());
    } catch (err) {
      showError(err.message);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!catalogId) return undefined;
    let alive = true;
    getWaCatalogStatus()
      .then((s) => alive && setStatus(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [catalogId]);

  const sync = async () => {
    setBusy(true);
    try {
      const r = await syncWaCatalog();
      if (r?.error) showError(r.error);
      else showSuccess(`Se mandaron ${r.products} productos a Meta${r.removed ? ` y se quitaron ${r.removed}` : ""}. Meta los revisa en unos minutos.`);
      await check();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!catalogId) {
    return <span className="wa-hint">Pega el ID del catálogo y guarda para poder sincronizar.</span>;
  }
  const batches = status?.batches || [];
  const problems = status?.problems || [];
  return (
    <div className="wa-catalog-sync">
      <div className="wa-secret">
        <button type="button" className="wa-btn outline" onClick={sync} disabled={busy || dirty}>
          {busy ? <Spinner size="sm" /> : "Sincronizar ahora"}
        </button>
        <button type="button" className="wa-btn" onClick={check} disabled={checking}>
          {checking ? <Spinner size="sm" /> : "Ver estado en Meta"}
        </button>
      </div>
      {dirty && <span className="wa-hint">Guarda los cambios antes de sincronizar.</span>}
      {status && (
        <div className="wa-hint">
          {status.at ? `Última vez: ${status.at.replace("T", " ")}. ` : "Todavía no se ha sincronizado. "}
          {status.syncedNow > 0 && `${status.syncedNow} productos en el catálogo. `}
          {status.error && <span className="wa-error">{status.error}</span>}
          {batches.map((b, i) => (
            <div key={i}>
              Lote {i + 1}: {b.error || `${BATCH_STATUS[b.status] || b.status || "sin respuesta"}${b.errors ? `, ${b.errors} con error` : ""}`}
            </div>
          ))}
          {problems.length > 0 && (
            <details>
              <summary style={{ cursor: "pointer" }}>Productos que Meta rechazó</summary>
              {problems.map((p) => <div key={p}>{p}</div>)}
            </details>
          )}
        </div>
      )}
    </div>
  );
}
