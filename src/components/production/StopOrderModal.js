import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner, Table } from "reactstrap";
import { getOrderStopView, resumeOrder, stopOrder } from "services/productionOrderStopService";
import { showError, showSuccess } from "utils/notificationHelper";
import { formatDateGt } from "utils/dateTimeHelper";

const NO_SIZE = "";

const toInt = (value) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Tallas de la línea; una línea sin tallas usa una sola casilla con la talla "". */
const sizeRows = (line) =>
  line.hasSizes ? line.sizes : [{ size: NO_SIZE, ordered: line.ordered, stopped: line.stopped }];

const lineName = (line) =>
  [line.productCode, line.productName, line.colorName].filter(Boolean).join(" · ") || `Línea ${line.itemId}`;

/**
 * Parar una orden y dejar un remanente: por cada línea se escribe cuánto SÍ sigue. Lo demás queda parado y se
 * puede reanudar desde aquí mismo.
 *
 * Props: orderId (null = cerrada), onClose, onChanged (se llama al parar o reanudar),
 * highlight ({ productCode, colorName }) para resaltar la línea desde donde se abrió.
 */
const StopOrderModal = ({ orderId, onClose, onChanged, highlight }) => {
  const [view, setView] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [keep, setKeep] = useState({});
  const [back, setBack] = useState({});
  const [reason, setReason] = useState("");
  const [loadError, setLoadError] = useState("");

  const applyView = useCallback((data) => {
    setView(data);
    setKeep({});
    setBack({});
  }, []);

  useEffect(() => {
    if (!orderId) {
      setView(null);
      return undefined;
    }
    let active = true;
    setLoading(true);
    setLoadError("");
    setReason("");
    getOrderStopView(orderId)
      .then((data) => {
        if (active) applyView(data);
      })
      .catch((e) => {
        if (active) setLoadError(e.message || "No se pudo cargar la orden.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, applyView]);

  const lines = useMemo(() => (view && view.lines) || [], [view]);
  const activeLines = useMemo(() => lines.filter((l) => l.ordered > 0), [lines]);
  const stoppedLines = useMemo(() => lines.filter((l) => l.stopped > 0), [lines]);

  const keepOf = useCallback(
    (line, row) => {
      const typed = keep[`${line.itemId}|${row.size}`];
      return typed === undefined || typed === "" ? row.ordered : Math.min(toInt(typed), row.ordered);
    },
    [keep]
  );

  const summary = useMemo(() => {
    let stopping = 0;
    let belowMinimum = null;
    activeLines.forEach((line) => {
      const rows = sizeRows(line);
      const keepTotal = rows.reduce((sum, row) => sum + keepOf(line, row), 0);
      const lineStop = line.ordered - keepTotal;
      stopping += lineStop;
      if (lineStop > 0 && keepTotal < line.minimumKeep && !belowMinimum) {
        belowMinimum = `${lineName(line)}: deben seguir al menos ${line.minimumKeep}.`;
      }
    });
    const resuming = stoppedLines.reduce(
      (sum, line) =>
        sum + sizeRows(line).reduce((s, row) => s + Math.min(toInt(back[`${line.itemId}|${row.size}`]), row.stopped), 0),
      0
    );
    return { stopping, belowMinimum, resuming };
  }, [activeLines, stoppedLines, keepOf, back]);

  const stopEverything = () => {
    const next = {};
    activeLines.forEach((line) => {
      if (line.locked) return;
      if (!line.hasSizes) {
        next[`${line.itemId}|${NO_SIZE}`] = String(line.minimumKeep);
      } else if (line.minimumKeep === 0) {
        line.sizes.forEach((row) => {
          next[`${line.itemId}|${row.size}`] = "0";
        });
      }
    });
    setKeep(next);
  };

  const reasonOk = reason.trim().length >= 5;

  const submit = async (action) => {
    if (!reasonOk) {
      showError("Escriba el motivo.");
      return;
    }
    setSaving(true);
    try {
      let data;
      if (action === "stop") {
        const payload = activeLines
          .map((line) => {
            const sizes = {};
            let changed = false;
            sizeRows(line).forEach((row) => {
              const stays = keepOf(line, row);
              sizes[row.size] = stays;
              if (stays !== row.ordered) changed = true;
            });
            return changed ? { itemId: line.itemId, keep: sizes } : null;
          })
          .filter(Boolean);
        data = await stopOrder(orderId, reason.trim(), payload);
        showSuccess("Listo: lo marcado quedó parado.");
      } else {
        const payload = stoppedLines
          .map((line) => {
            const sizes = {};
            sizeRows(line).forEach((row) => {
              const qty = Math.min(toInt(back[`${line.itemId}|${row.size}`]), row.stopped);
              if (qty > 0) sizes[row.size] = qty;
            });
            return Object.keys(sizes).length ? { itemId: line.itemId, sizes } : null;
          })
          .filter(Boolean);
        data = await resumeOrder(orderId, reason.trim(), payload);
        showSuccess("Listo: lo marcado volvió a la orden.");
      }
      applyView(data);
      setReason("");
      if (onChanged) onChanged();
    } catch (e) {
      showError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const isHighlighted = (line) =>
    highlight &&
    line.productCode === highlight.productCode &&
    (line.colorName || "") === (highlight.colorName || "");

  const qtyInput = (key, value, max, onChange, disabled) => (
    <Input
      type="number"
      min="0"
      max={max}
      bsSize="sm"
      style={{ width: 76, display: "inline-block" }}
      value={value}
      disabled={disabled || saving}
      onChange={(e) => onChange(key, e.target.value)}
    />
  );

  return (
    <Modal isOpen={!!orderId} toggle={saving ? undefined : onClose} size="xl" scrollable>
      <ModalHeader toggle={saving ? undefined : onClose}>
        Parar orden {view ? view.code : ""}
        {view && view.customerName ? <small className="text-muted"> · {view.customerName}</small> : null}
      </ModalHeader>
      <ModalBody>
        {loadError ? (
          <Alert color="danger">{loadError}</Alert>
        ) : loading || !view ? (
          <div className="text-center py-4">
            <Spinner size="sm" /> Cargando…
          </div>
        ) : (
          <>
            {!view.canStop && <Alert color="warning">{view.blockedReason}</Alert>}
            {view.canStop && (
              <>
                <p className="mb-2">
                  Escriba en <strong>Sigue</strong> cuánto se va a seguir produciendo de cada línea. Lo demás se
                  para y se puede reanudar después. No se puede parar lo ya recibido en bodega ni lo ya empezado.
                </p>
                {(view.warnings || []).map((w) => (
                  <div key={w} className="text-muted small">
                    • {w}
                  </div>
                ))}
                <div className="d-flex justify-content-end my-2">
                  <Button color="secondary" size="sm" outline onClick={stopEverything} disabled={saving}>
                    Parar todo lo que se pueda
                  </Button>
                </div>
                <Table size="sm" responsive hover>
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th className="text-right">Pedido</th>
                      <th className="text-right">Recibido</th>
                      <th className="text-right">Empezado</th>
                      <th className="text-right">Mínimo</th>
                      <th>Sigue</th>
                      <th className="text-right">Se para</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeLines.map((line) => {
                      const rows = sizeRows(line);
                      const keepTotal = rows.reduce((sum, row) => sum + keepOf(line, row), 0);
                      const stops = line.ordered - keepTotal;
                      const bad = stops > 0 && keepTotal < line.minimumKeep;
                      return (
                        <tr key={line.itemId} className={isHighlighted(line) ? "table-warning" : undefined}>
                          <td>
                            {lineName(line)}
                            {line.locked && (
                              <div className="small text-muted">{line.lockedReason}: no se puede parar aquí</div>
                            )}
                          </td>
                          <td className="text-right">{line.ordered}</td>
                          <td className="text-right">{line.received}</td>
                          <td className="text-right">{line.started}</td>
                          <td className="text-right">{line.minimumKeep}</td>
                          <td>
                            {rows.map((row) => {
                              const key = `${line.itemId}|${row.size}`;
                              return (
                                <span key={key} className="mr-2 d-inline-block mb-1">
                                  {row.size !== NO_SIZE && <small className="mr-1">T{row.size}</small>}
                                  {qtyInput(
                                    key,
                                    keep[key] === undefined ? row.ordered : keep[key],
                                    row.ordered,
                                    (k, v) => setKeep((prev) => ({ ...prev, [k]: v })),
                                    line.locked || row.ordered === 0
                                  )}
                                  {row.size !== NO_SIZE && <small className="text-muted ml-1">de {row.ordered}</small>}
                                </span>
                              );
                            })}
                            {bad && <div className="small text-danger">Deben seguir al menos {line.minimumKeep}</div>}
                          </td>
                          <td className="text-right">{stops > 0 ? <strong>{stops}</strong> : "—"}</td>
                        </tr>
                      );
                    })}
                    {activeLines.length === 0 && (
                      <tr>
                        <td colSpan={7} className="text-center text-muted">
                          Esta orden ya no tiene piezas activas.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </Table>
              </>
            )}

            {stoppedLines.length > 0 && (
              <>
                <h5 className="mt-3 mb-1">
                  Parado <Badge color="warning">{view.totalStopped}</Badge>
                </h5>
                <p className="small text-muted mb-2">Escriba cuánto vuelve a la orden.</p>
                <Table size="sm" responsive>
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th className="text-right">Parado</th>
                      <th>Reanudar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stoppedLines.map((line) => (
                      <tr key={line.itemId}>
                        <td>{lineName(line)}</td>
                        <td className="text-right">{line.stopped}</td>
                        <td>
                          {sizeRows(line)
                            .filter((row) => row.stopped > 0)
                            .map((row) => {
                              const key = `${line.itemId}|${row.size}`;
                              return (
                                <span key={key} className="mr-2 d-inline-block mb-1">
                                  {row.size !== NO_SIZE && <small className="mr-1">T{row.size}</small>}
                                  {qtyInput(
                                    key,
                                    back[key] === undefined ? "" : back[key],
                                    row.stopped,
                                    (k, v) => setBack((prev) => ({ ...prev, [k]: v })),
                                    false
                                  )}
                                  <small className="text-muted ml-1">de {row.stopped}</small>
                                </span>
                              );
                            })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </>
            )}

            <div className="mt-2">
              <label className="mb-1" htmlFor="stop-order-reason">
                Motivo
              </label>
              <Input
                id="stop-order-reason"
                type="textarea"
                rows={2}
                maxLength={500}
                value={reason}
                disabled={saving}
                placeholder="Por qué se para o se reanuda"
                onChange={(e) => setReason(e.target.value)}
              />
            </div>

            {(view.movements || []).length > 0 && (
              <div className="mt-3">
                <h5 className="mb-1">Movimientos</h5>
                {view.movements.map((m) => (
                  <div key={m.id} className="small border-top py-1">
                    <strong>{m.kind === "STOP" ? "Se pararon" : "Se reanudaron"} {m.totalUnits}</strong>
                    {" · "}
                    {formatDateGt(m.createdAt)}
                    {m.userName ? ` · ${m.userName}` : ""}
                    <div>{m.reason}</div>
                    <div className="text-muted">{m.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </ModalBody>
      <ModalFooter>
        {summary.belowMinimum && <span className="text-danger small mr-auto">{summary.belowMinimum}</span>}
        <Button color="secondary" outline onClick={onClose} disabled={saving}>
          Cerrar
        </Button>
        {stoppedLines.length > 0 && (
          <Button
            color="info"
            disabled={saving || !reasonOk || summary.resuming === 0}
            onClick={() => submit("resume")}
          >
            Reanudar {summary.resuming || ""}
          </Button>
        )}
        {view && view.canStop && (
          <Button
            color="warning"
            disabled={saving || !reasonOk || summary.stopping === 0 || !!summary.belowMinimum}
            onClick={() => submit("stop")}
          >
            Parar {summary.stopping || ""}
          </Button>
        )}
      </ModalFooter>
    </Modal>
  );
};

export default StopOrderModal;
