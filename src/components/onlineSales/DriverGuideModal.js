import React, { useEffect, useState } from "react";
import { Alert, Button, Input, Label, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import {
  buildDriverGuidesHtml, GUIDE_SIZES, guidePaymentOf, guideSizeOf, renderDriverGuides,
} from "../../utils/driverGuideLabel";

const SIZE_KEY = "fossiles.driverGuideSize";

const readSize = () => {
  try {
    return guideSizeOf(window.localStorage.getItem(SIZE_KEY)).value;
  } catch (_e) {
    return GUIDE_SIZES[0].value;
  }
};

const isSent = (sale) => sale.status === "ENVIADO" || sale.status === "ENTREGADO";

/** Guías de motorista en etiqueta térmica: una venta (desde su fila) o varias (desde la pestaña Envíos). */
export default function DriverGuideModal({ sales, onClose }) {
  const [size, setSize] = useState(readSize);
  // En lote quedan marcadas las que faltan por salir; las ya enviadas se pueden marcar para reimprimir.
  const [checked, setChecked] = useState(
    () => new Set(sales.filter((s) => sales.length === 1 || !isSent(s)).map((s) => s.id))
  );
  const [preview, setPreview] = useState("");
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState("");

  const chosen = sales.filter((s) => checked.has(s.id));
  const sample = chosen[0] || null;
  const allChecked = chosen.length === sales.length;

  useEffect(() => {
    let alive = true;
    setPreview("");
    if (sample) {
      renderDriverGuides([sample], size)
        .then(([src]) => { if (alive) setPreview(src); })
        .catch((e) => { if (alive) setError(e.message || "No se pudo armar la guía."); });
    }
    return () => { alive = false; };
  }, [sample, size]);

  const changeSize = (value) => {
    setSize(value);
    try {
      window.localStorage.setItem(SIZE_KEY, value);
    } catch (_e) {
      // Sin almacenamiento local solo se pierde el tamaño recordado.
    }
  };

  const toggle = (id) => setChecked((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const print = async () => {
    setError("");
    const win = window.open("", "_blank", "width=700,height=800");
    if (!win) {
      setError("No se pudo abrir la ventana de impresión. Verifique bloqueador de ventanas.");
      return;
    }
    setPrinting(true);
    try {
      const images = await renderDriverGuides(chosen, size);
      win.document.write(buildDriverGuidesHtml(images, size));
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 400);
    } catch (e) {
      win.close();
      setError(e.message || "No se pudieron armar las guías.");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Modal isOpen toggle={onClose} size="lg">
      <ModalHeader toggle={onClose}>Guías de motorista</ModalHeader>
      <ModalBody>
        {error && <Alert color="danger">{error}</Alert>}
        <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 320px", minWidth: 0 }}>
            <Label for="dg-size">Tamaño de etiqueta</Label>
            <Input id="dg-size" type="select" value={size} onChange={(e) => changeSize(e.target.value)}>
              {GUIDE_SIZES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Input>
            <small className="text-muted">Imprima a tamaño real (100 %), con esa misma medida en la impresora.</small>
            {sales.length > 1 && (
              <>
                <label className="ol-check" style={{ display: "flex", marginTop: 12 }}>
                  <input type="checkbox" checked={allChecked}
                    onChange={() => setChecked(allChecked ? new Set() : new Set(sales.map((s) => s.id)))} />
                  Todas ({sales.length})
                </label>
                <div style={{ maxHeight: 300, overflowY: "auto", borderTop: "1px solid #ecebe6" }}>
                  {sales.map((s) => {
                    const pay = guidePaymentOf(s);
                    return (
                      <label key={s.id} className="ol-check" style={{ display: "flex", height: "auto", padding: "6px 0" }}>
                        <input type="checkbox" checked={checked.has(s.id)} onChange={() => toggle(s.id)} />
                        <span style={{ flex: 1, minWidth: 0 }}>
                          {s.shipmentNumber} · {s.customerName || "—"}
                          {isSent(s) && <span className="text-muted"> · ya enviada</span>}
                        </span>
                        <span>{pay.value}</span>
                      </label>
                    );
                  })}
                </div>
              </>
            )}
          </div>
          <div style={{ flex: "0 0 300px", textAlign: "center" }}>
            {preview
              ? <img src={preview} alt={`Guía ${sample?.shipmentNumber || ""}`} style={{ width: 300, border: "1px solid #cfcbc2" }} />
              : sample ? !error && <Spinner color="primary" /> : <span className="text-muted">Marque al menos una guía.</span>}
          </div>
        </div>
      </ModalBody>
      <ModalFooter>
        <Button color="secondary" outline onClick={onClose}>Cerrar</Button>
        <Button color="primary" onClick={print} disabled={printing || chosen.length === 0}>
          {printing ? <Spinner size="sm" /> : `Imprimir ${chosen.length} ${chosen.length === 1 ? "guía" : "guías"}`}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
