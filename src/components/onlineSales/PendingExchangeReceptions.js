import React, { useState } from "react";
import {
  Alert, Button, Card, CardBody, CardHeader, FormGroup, Input, Label, Modal, ModalBody, ModalFooter, ModalHeader,
  Spinner, Table,
} from "reactstrap";
import { closeReturnNotReceived, receiveReturn } from "../../services/onlineSaleService";

const daysSince = (iso) => {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 86400000)) : null;
};

const daysLabel = (days) => (days === 0 ? "hoy" : days === 1 ? "hace 1 día" : `hace ${days} días`);

const variantOf = (l) => [l.colorName, l.size].filter(Boolean).join(" / ");

const toInt = (value) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? Math.max(n, 0) : 0;
};

/** Pide un motivo antes de cerrar o corregir una recepción. */
export function ReceptionReasonModal({ title, text, confirmLabel, required, onConfirm, onClose }) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const confirm = async () => {
    try {
      setSaving(true);
      setError("");
      await onConfirm(reason.trim());
    } catch (e) {
      setError(e.message || "No se pudo guardar.");
      setSaving(false);
    }
  };

  return (
    <Modal isOpen toggle={onClose}>
      <ModalHeader toggle={onClose}>{title}</ModalHeader>
      <ModalBody>
        {error && <Alert color="danger">{error}</Alert>}
        <p>{text}</p>
        <FormGroup>
          <Label for="reception-reason">Motivo{required ? " *" : ""}</Label>
          <Input id="reception-reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
        </FormGroup>
      </ModalBody>
      <ModalFooter>
        <Button color="secondary" onClick={onClose}>Cancelar</Button>
        <Button color="primary" onClick={confirm} disabled={saving || (required && !reason.trim())}>
          {saving ? <><Spinner size="sm" /> Guardando...</> : confirmLabel}
        </Button>
      </ModalFooter>
    </Modal>
  );
}

function ReceiveModal({ exchange, onDone, onClose }) {
  const pendingLines = exchange.lines.filter((l) => l.pending > 0);
  const [counts, setCounts] = useState(() =>
    Object.fromEntries(pendingLines.map((l) => [l.lineId, { good: l.pending, damaged: 0 }])));
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const arriving = pendingLines.reduce((sum, l) => sum + counts[l.lineId].good + counts[l.lineId].damaged, 0);
  const pending = pendingLines.reduce((sum, l) => sum + l.pending, 0);
  const tooMany = pendingLines.some((l) => counts[l.lineId].good + counts[l.lineId].damaged > l.pending);

  const setCount = (line, field, value) =>
    setCounts((prev) => ({ ...prev, [line.lineId]: { ...prev[line.lineId], [field]: toInt(value) } }));

  const save = async () => {
    try {
      setSaving(true);
      setError("");
      await receiveReturn(exchange.returnId, {
        notes: notes.trim(),
        lines: pendingLines.map((l) => ({
          lineId: l.lineId,
          goodQuantity: counts[l.lineId].good,
          damagedQuantity: counts[l.lineId].damaged,
        })),
      });
      onDone(arriving === pending
        ? "Producto recibido: ya está en inventario."
        : `Se recibieron ${arriving} de ${pending} unidades. El resto sigue por recibir.`);
    } catch (e) {
      setError(e.message || "No se pudo recibir el producto.");
      setSaving(false);
    }
  };

  return (
    <Modal isOpen toggle={onClose} size="lg">
      <ModalHeader toggle={onClose}>Recibir producto del cambio</ModalHeader>
      <ModalBody>
        {error && <Alert color="danger">{error}</Alert>}
        <p>
          Cuente lo que tiene en la mano de <strong>{exchange.customerName || "—"}</strong>
          {" "}(envío original {exchange.relatedShipmentNumber || "—"}). Lo bueno entra a Devoluciones; lo dañado o usado
          va a Devoluciones no aptas y no se vuelve a despachar.
        </p>
        <Table bordered size="sm">
          <thead className="text-primary">
            <tr>
              <th>Producto</th>
              <th style={{ width: 80 }}>Faltan</th>
              <th style={{ width: 100 }}>Buenas</th>
              <th style={{ width: 100 }}>Dañadas</th>
            </tr>
          </thead>
          <tbody>
            {pendingLines.map((l) => (
              <tr key={l.lineId}>
                <td><strong>{l.productCode || "—"}</strong> {l.productName} {variantOf(l) && `· ${variantOf(l)}`}</td>
                <td className="text-center">{l.pending}</td>
                <td>
                  <Input type="number" min={0} max={l.pending} bsSize="sm" value={counts[l.lineId].good}
                    aria-label={`Buenas de ${l.productCode || l.productName}`}
                    onChange={(e) => setCount(l, "good", e.target.value)} />
                </td>
                <td>
                  <Input type="number" min={0} max={l.pending} bsSize="sm" value={counts[l.lineId].damaged}
                    aria-label={`Dañadas de ${l.productCode || l.productName}`}
                    onChange={(e) => setCount(l, "damaged", e.target.value)} />
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        {tooMany && <Alert color="warning">Buenas más dañadas no puede pasar de lo que falta.</Alert>}
        <FormGroup>
          <Label for="reception-notes">Notas</Label>
          <Input id="reception-notes" value={notes} maxLength={200} onChange={(e) => setNotes(e.target.value)} />
        </FormGroup>
      </ModalBody>
      <ModalFooter>
        <Button color="secondary" onClick={onClose}>Cancelar</Button>
        <Button color="primary" onClick={save} disabled={saving || arriving === 0 || tooMany}>
          {saving ? <><Spinner size="sm" /> Guardando...</> : `Recibir ${arriving} ${arriving === 1 ? "unidad" : "unidades"}`}
        </Button>
      </ModalFooter>
    </Modal>
  );
}

/** Cambios registrados cuyo producto aún no llega. Hasta recibirlo aquí no existe en inventario. */
export default function PendingExchangeReceptions({ rows, error, onChanged }) {
  const [receiving, setReceiving] = useState(null);
  const [closing, setClosing] = useState(null);

  const done = (message) => {
    setReceiving(null);
    setClosing(null);
    onChanged(message);
  };

  return (
    <Card className="os-card mb-3">
      <CardHeader>
        <div className="ol-head" style={{ marginBottom: 0 }}>
          <div>
            <h4>Por recibir</h4>
            <div className="sub">
              Cambios registrados cuyo producto aún no llega. No está en inventario hasta que lo reciba aquí.
            </div>
          </div>
        </div>
      </CardHeader>
      <CardBody>
        {error && <div className="ol-alert err" role="alert">{error}</div>}
        {!error && rows.length === 0 && <p className="ol-note mb-0">No hay productos de cambios por recibir.</p>}
        {rows.length > 0 && (
          <Table bordered responsive size="sm" className="mb-0">
            <thead className="text-primary">
              <tr>
                <th>Registrado</th>
                <th>Cliente</th>
                <th>Envío original</th>
                <th>Envío del cambio</th>
                <th>Producto que devuelve</th>
                <th style={{ width: 220 }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const days = daysSince(r.createdAt);
                const exchangeVoided = ["ANULADA", "CANCELADO"].includes(r.exchangeStatus);
                return (
                  <tr key={r.returnId}>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {String(r.createdAt || "").slice(0, 10) || "—"}
                      {days !== null && <div className="ol-note">{daysLabel(days)}</div>}
                    </td>
                    <td>{r.customerName || "—"}{r.phone && <div className="ol-note">{r.phone}</div>}</td>
                    <td>{r.relatedShipmentNumber || "—"}<div className="ol-note">Pedido #{r.saleNumber || r.onlineSaleId}</div></td>
                    <td>
                      {r.exchangeShipmentNumber || "—"}
                      {exchangeVoided && <div><span className="ol-st void">Cambio anulado</span></div>}
                    </td>
                    <td>
                      {r.lines.map((l) => (
                        <div key={l.lineId} style={{ fontSize: 12 }}>
                          <strong>{l.productCode || "—"}</strong> {l.productName} {variantOf(l) && `· ${variantOf(l)}`}
                          {" "}x{l.quantity}{l.received > 0 && ` (faltan ${l.pending})`}
                        </div>
                      ))}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button type="button" className="ol-btn primary sm mr-1" onClick={() => setReceiving(r)}>Recibir</button>
                      <button type="button" className="ol-btn quiet sm" onClick={() => setClosing(r)}>No llegará</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </CardBody>

      {receiving && (
        <ReceiveModal key={receiving.returnId} exchange={receiving} onDone={done} onClose={() => setReceiving(null)} />
      )}
      {closing && (
        <ReceptionReasonModal
          title="El producto no llegará"
          text="Lo que falta se queda con el cliente: sale de esta lista y no entra a inventario."
          confirmLabel="Cerrar sin recibir"
          required
          onClose={() => setClosing(null)}
          onConfirm={async (reason) => {
            await closeReturnNotReceived(closing.returnId, reason);
            done("Cambio cerrado sin recibir el producto.");
          }}
        />
      )}
    </Card>
  );
}
