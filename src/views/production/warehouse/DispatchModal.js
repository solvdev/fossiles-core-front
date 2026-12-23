import React, { useEffect, useState } from "react";
import {
  Alert, Button, FormGroup, Input, Label, Modal, ModalBody, ModalFooter, ModalHeader, Spinner,
} from "reactstrap";
import { showError, showWarning } from "utils/notificationHelper";

const CARRIERS_WITH_GUIDE = ["FORZA_DELIVERY", "GUATEX"];
// El servidor no deja enviar lo que producción no ha terminado; si bodega lo surte de stock, lo dice en
// el mensaje y hay que confirmarlo aparte.
const FROM_STOCK_HINT = "Surtir de stock";

const DispatchModal = ({
  isOpen,
  sale,
  productionOrderId,
  onClose,
  onSuccess,
  dispatchCustomerShipment,
}) => {
  const [dispatchData, setDispatchData] = useState({ guideNumber: "", shippingCarrier: "" });
  const [dispatching, setDispatching] = useState(false);
  const [notProduced, setNotProduced] = useState("");

  useEffect(() => {
    setNotProduced("");
    if (sale) {
      setDispatchData({
        guideNumber: sale.guideNumber || "",
        shippingCarrier: sale.shippingCarrier || "",
      });
    }
  }, [sale]);

  const handleDispatch = async (fromStock = false) => {
    setDispatching(true);
    try {
      const result = await dispatchCustomerShipment(
        productionOrderId,
        sale.onlineSaleId,
        fromStock ? { ...dispatchData, fromStock: "true" } : dispatchData
      );
      setNotProduced("");
      // El despacho sale igual; el servidor avisa si falta la guía de Forza o Guatex.
      if (result?.warning) showWarning(result.warning);
      if (onSuccess) await onSuccess();
    } catch (err) {
      const message = err.message || "Error al despachar envío";
      if (!fromStock && message.includes(FROM_STOCK_HINT)) {
        setNotProduced(message);
      } else {
        showError(message);
      }
    } finally {
      setDispatching(false);
    }
  };

  return (
    <Modal isOpen={isOpen} toggle={onClose}>
      <ModalHeader toggle={onClose}>
        Despachar envío — {sale?.customerName}
      </ModalHeader>
      <ModalBody>
        <p>
          <strong>Venta:</strong> #{sale?.saleNumber}
          <br />
          <strong>Dirección:</strong> {sale?.address}
          {sale?.observations && (
            <>
              <br />
              <strong>Observaciones:</strong> {sale.observations}
            </>
          )}
        </p>
        <FormGroup>
          <Label>Transporte</Label>
          <Input
            type="select"
            value={dispatchData.shippingCarrier}
            onChange={(e) => setDispatchData((p) => ({ ...p, shippingCarrier: e.target.value }))}
          >
            <option value="">Seleccionar...</option>
            <option value="FORZA_DELIVERY">Forza Delivery</option>
            <option value="GUATEX">Guatex</option>
          </Input>
        </FormGroup>
        <FormGroup>
          <Label>Número de guía{CARRIERS_WITH_GUIDE.includes(dispatchData.shippingCarrier) ? " *" : ""}</Label>
          <Input
            type="text"
            value={dispatchData.guideNumber}
            onChange={(e) => setDispatchData((p) => ({ ...p, guideNumber: e.target.value }))}
            placeholder="Número de guía"
          />
          {CARRIERS_WITH_GUIDE.includes(dispatchData.shippingCarrier) && !dispatchData.guideNumber.trim() && (
            <small className="text-warning">
              Escriba la guía que generó el transportista. Sin ella no se puede conciliar el cobro. El envío sale igual.
            </small>
          )}
        </FormGroup>
        {notProduced && (
          <Alert color="warning" className="mb-0">
            <strong>Esta pieza todavía no se ha producido.</strong>
            <div>{notProduced}</div>
            <div className="mt-2">
              Si la surte de stock, sale de la existencia de bodega y producción ya no la hará.
            </div>
          </Alert>
        )}
      </ModalBody>
      <ModalFooter>
        <Button color="secondary" onClick={onClose}>Cancelar</Button>
        {notProduced ? (
          <Button color="warning" onClick={() => handleDispatch(true)} disabled={dispatching}>
            {dispatching ? <Spinner size="sm" /> : "Surtir de stock y enviar"}
          </Button>
        ) : (
          <Button color="success" onClick={() => handleDispatch(false)} disabled={dispatching}>
            {dispatching ? <Spinner size="sm" /> : "Confirmar despacho"}
          </Button>
        )}
      </ModalFooter>
    </Modal>
  );
};

export default DispatchModal;
