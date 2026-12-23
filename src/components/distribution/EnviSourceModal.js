import React, { useMemo, useState } from "react";
import {
  Button, Col, FormGroup, Input, Label, Modal, ModalBody, ModalFooter, ModalHeader, Row, Spinner, Table,
} from "reactstrap";
import {
  EXTERNAL_PAYMENT_METHODS,
  computeInternalRequestTotal,
  formatQty,
  isExternalRequest,
} from "utils/standaloneInternalShipmentHelper";
import {
  defaultSourceForLine,
  groupLinesForSource,
  hasStockByWarehouse,
  sourceOptionsForLine,
} from "utils/enviSourceHelper";

/**
 * Muestra el stock de cada bodega y pide de dónde sale cada producto antes de autorizar el ENVI.
 * Si la solicitud es de una persona externa, pide además con qué pagó.
 */
function EnviSourceModal({ request, busy, onConfirm, onCancel }) {
  const pickSources = hasStockByWarehouse(request);
  const external = isExternalRequest(request);
  const lines = useMemo(() => groupLinesForSource(request?.lines), [request]);
  const total = useMemo(() => computeInternalRequestTotal(request), [request]);
  const [chosen, setChosen] = useState({});
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentReference, setPaymentReference] = useState("");

  const sourceOf = (line) => chosen[line.key] ?? defaultSourceForLine(line);
  const needsReference = paymentMethod && paymentMethod !== "EFECTIVO";
  const paymentComplete = !external
    || (Boolean(paymentMethod) && (!needsReference || Boolean(paymentReference.trim())));
  const complete = paymentComplete
    && (!pickSources || (lines.length > 0 && lines.every((line) => sourceOf(line))));

  const confirm = () => onConfirm(
    pickSources
      ? lines.map((line) => ({
        productId: line.productId,
        colorId: line.colorId,
        size: line.size,
        source: sourceOf(line),
      }))
      : undefined,
    external
      ? { paymentMethod, paymentReference: paymentReference.trim() || null }
      : undefined
  );

  return (
    <Modal isOpen toggle={busy ? undefined : onCancel} size="lg">
      <ModalHeader toggle={busy ? undefined : onCancel}>
        Autorizar envío · Solicitud #{request.id} de {request.recipientName}
      </ModalHeader>
      <ModalBody>
        {external && (
          <div className="mb-3 p-3" style={{ background: "#f7f9fc", border: "1px solid #dde4ee", borderRadius: 8 }}>
            <div className="d-flex justify-content-between align-items-baseline flex-wrap mb-2">
              <strong>Pago de la persona externa</strong>
              <span>Total a cobrar: <strong>Q {total.toFixed(2)}</strong></span>
            </div>
            <Row>
              <Col md="5">
                <FormGroup className="mb-0">
                  <Label for="envi-ext-pago">Forma de pago *</Label>
                  <Input
                    id="envi-ext-pago"
                    type="select"
                    value={paymentMethod}
                    disabled={busy}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  >
                    <option value="">Seleccione…</option>
                    {EXTERNAL_PAYMENT_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </Input>
                </FormGroup>
              </Col>
              <Col md="7">
                <FormGroup className="mb-0">
                  <Label for="envi-ext-ref">
                    No. de boleta o referencia{needsReference ? " *" : " (opcional)"}
                  </Label>
                  <Input
                    id="envi-ext-ref"
                    value={paymentReference}
                    maxLength={100}
                    disabled={busy}
                    onChange={(e) => setPaymentReference(e.target.value)}
                  />
                </FormGroup>
              </Col>
            </Row>
          </div>
        )}
        <p className="text-muted small mb-2">
          {pickSources
            ? "Elija de qué bodega sale cada producto. Se generará el número ENVI y se despachará."
            : "Se generará el número ENVI y se despachará el producto."}
        </p>
        {pickSources && (
        <Table responsive size="sm" bordered className="mb-0">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Color</th>
              <th>Talla</th>
              <th className="text-right">Cant.</th>
              <th className="text-right">Devoluciones</th>
              <th className="text-right">Bodega PT</th>
              <th style={{ minWidth: 190 }}>Sale de</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.key}>
                <td>{[line.productCode, line.productName].filter(Boolean).join(" · ") || "—"}</td>
                <td>{line.colorName || "—"}</td>
                <td>{line.size || "—"}</td>
                <td className="text-right">{formatQty(line.quantity)}</td>
                <td className="text-right">{formatQty(line.returnsAvailable)}</td>
                <td className="text-right">{formatQty(line.ptAvailable)}</td>
                <td>
                  <Input
                    type="select"
                    bsSize="sm"
                    aria-label={`Bodega de salida de ${line.productCode || line.productName || "producto"}`}
                    value={sourceOf(line)}
                    disabled={busy}
                    onChange={(e) => setChosen((prev) => ({ ...prev, [line.key]: e.target.value }))}
                  >
                    {!defaultSourceForLine(line) && <option value="">Sin stock suficiente</option>}
                    {sourceOptionsForLine(line).map((option) => (
                      <option key={option.value} value={option.value} disabled={!option.enabled}>
                        {option.label}
                      </option>
                    ))}
                  </Input>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        )}
      </ModalBody>
      <ModalFooter>
        <Button color="secondary" outline disabled={busy} onClick={onCancel}>Cancelar</Button>
        <Button color="success" disabled={busy || !complete} onClick={confirm}>
          {busy ? <Spinner size="sm" /> : "Autorizar envío"}
        </Button>
      </ModalFooter>
    </Modal>
  );
}

export default EnviSourceModal;
