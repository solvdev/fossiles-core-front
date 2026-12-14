import React, { useState, useEffect, useRef } from "react";
import {
  Button,
  Label,
  FormGroup,
  Input,
  Alert,
  Modal,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Row,
  Col,
} from "reactstrap";
import {
  getSupplierById,
  createSupplier,
  updateSupplier,
  getNextSupplierCode,
  normalizeSupplierCode,
} from "services/supplierService";
import { enterMovesNext, Kbd } from "hooks/useKeyboard";
import { lookupTaxpayerByNit } from "services/kioskPosService";
import { formatFelCustomerName, isValidGuatemalaNit, normalizeNit } from "views/kiosks/pos/posUtils";

const EMPTY = {
  code: "",
  name: "",
  nit: "",
  phone: "",
  email: "",
  address: "",
  status: "active",
  payeeName: "",
  creditDays: "30",
  credit: true,
};

function SuppliersForm({ supplierId, isOpen, toggle, onSuccess, suppliers = [] }) {
  const [formData, setFormData] = useState(EMPTY);
  const [suggestedCode, setSuggestedCode] = useState("");
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Consulta del NIT en FEL (la misma que usan Clientes y el POS): trae el nombre fiscal.
  const [nitLookup, setNitLookup] = useState({ loading: false, nit: "", name: "", message: "" });
  const nameRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    setError("");
    if (supplierId) {
      loadSupplier(supplierId);
    } else {
      setFormData(EMPTY);
      getNextSupplierCode()
        .then((code) => {
          setSuggestedCode(code);
          setFormData((prev) => (prev.code ? prev : { ...prev, code }));
        })
        .catch(() => setSuggestedCode(""));
    }
    // El foco va al nombre: el código ya viene puesto.
    const t = setTimeout(() => nameRef.current?.focus(), 150);
    return () => clearTimeout(t);
  }, [isOpen, supplierId]);

  const loadSupplier = async (id) => {
    try {
      setLoading(true);
      const supplier = await getSupplierById(id);
      setSuggestedCode("");
      setFormData({
        code: supplier.code || "",
        name: supplier.name || "",
        nit: supplier.nit || "",
        phone: supplier.phone || "",
        email: supplier.email || "",
        address: supplier.address || "",
        status: supplier.status || "active",
        payeeName: supplier.payeeName || "",
        creditDays: String(supplier.creditDays ?? 30),
        credit: supplier.credit !== false,
      });
    } catch (err) {
      setError(err.message || "Error al cargar el proveedor");
    } finally {
      setLoading(false);
    }
  };

  const set = (field) => (e) => setFormData({ ...formData, [field]: e.target.value });

  /** Consulta el NIT y pone el nombre fiscal en Nombre y en Nombre en el cheque si están vacíos. */
  const lookupNit = async ({ quiet = false } = {}) => {
    const nit = normalizeNit(formData.nit);
    if (!nit || nit === "CF") {
      if (!quiet) setNitLookup({ loading: false, nit: "", name: "", message: "Ingrese el NIT del proveedor." });
      return;
    }
    if (quiet && nit === nitLookup.nit) return;
    if (!isValidGuatemalaNit(nit)) {
      setNitLookup({ loading: false, nit, name: "", message: "El NIT ingresado no es válido." });
      return;
    }
    setNitLookup({ loading: true, nit, name: "", message: "" });
    try {
      const result = await lookupTaxpayerByNit(nit);
      const satName = formatFelCustomerName(result?.customerName || "");
      const resolvedNit = normalizeNit(result?.taxId || nit) || nit;
      setNitLookup({ loading: false, nit: resolvedNit, name: satName, message: satName ? "" : "El NIT no devolvió nombre." });
      if (satName) {
        setFormData((prev) => ({
          ...prev,
          nit: resolvedNit,
          name: prev.name.trim() ? prev.name : satName,
          payeeName: prev.payeeName.trim() ? prev.payeeName : satName,
        }));
      }
    } catch (err) {
      setNitLookup({ loading: false, nit, name: "", message: err.message || "No se pudo consultar el NIT." });
    }
  };

  const codeProblem = (raw) => {
    if (!raw.trim()) return "";
    const code = normalizeSupplierCode(raw);
    if (!code) return "Use PV seguido de números, por ejemplo PV013.";
    const holder = suppliers.find((s) => s.code === code && s.id !== supplierId);
    return holder ? `${code} ya es de ${holder.name}.` : "";
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.name.trim()) newErrors.name = "El nombre es requerido";
    if (!formData.nit.trim()) newErrors.nit = "El NIT es requerido";
    if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = "El email no es válido";
    }
    const codeError = codeProblem(formData.code);
    if (codeError) newErrors.code = codeError;
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    try {
      setLoading(true);
      setError("");
      const days = Number(formData.creditDays);
      const payload = {
        ...formData,
        code: normalizeSupplierCode(formData.code) || (supplierId ? undefined : ""),
        creditDays: Number.isInteger(days) && days >= 0 ? days : 30,
      };
      if (supplierId) {
        await updateSupplier(supplierId, payload);
      } else {
        await createSupplier(payload);
      }
      onSuccess();
      toggle();
      setFormData(EMPTY);
    } catch (err) {
      setError(err.message || "Error al guardar el proveedor");
    } finally {
      setLoading(false);
    }
  };

  const normalizedCode = normalizeSupplierCode(formData.code);

  return (
    <Modal isOpen={isOpen} toggle={toggle} size="lg">
      <ModalHeader toggle={toggle}>
        {supplierId ? "Editar Proveedor" : "Nuevo Proveedor"}
      </ModalHeader>
      <form onSubmit={handleSubmit} onKeyDown={enterMovesNext}>
        <ModalBody>
          {error && <Alert color="danger">{error}</Alert>}
          <Row>
            <Col md="3">
              <FormGroup>
                <Label for="sup-code">Código</Label>
                <Input
                  id="sup-code"
                  type="text"
                  maxLength={10}
                  value={formData.code}
                  onChange={set("code")}
                  onBlur={() => normalizedCode && setFormData((prev) => ({ ...prev, code: normalizedCode }))}
                  invalid={!!errors.code}
                  autoComplete="off"
                  style={{ fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 600 }}
                />
                {errors.code ? (
                  <div className="text-danger small">{errors.code}</div>
                ) : (
                  <small className="text-muted">
                    {!supplierId && formData.code === suggestedCode && suggestedCode
                      ? "Siguiente disponible"
                      : "Ej.: PV013 o 13"}
                  </small>
                )}
              </FormGroup>
            </Col>
            <Col md="9">
              <FormGroup>
                <Label for="sup-name">Nombre *</Label>
                <Input id="sup-name" innerRef={nameRef} type="text" value={formData.name} onChange={set("name")} invalid={!!errors.name} />
                {errors.name && <div className="text-danger small">{errors.name}</div>}
              </FormGroup>
            </Col>
          </Row>
          <Row>
            <Col md="6">
              <FormGroup>
                <Label for="sup-nit">NIT *</Label>
                <div className="d-flex" style={{ gap: 6 }}>
                  <Input
                    id="sup-nit"
                    type="text"
                    value={formData.nit}
                    onChange={(e) => {
                      setNitLookup((cur) => ({ ...cur, name: "", message: "" }));
                      setFormData({ ...formData, nit: e.target.value });
                    }}
                    onBlur={() => lookupNit({ quiet: true })}
                    invalid={!!errors.nit}
                  />
                  <Button
                    type="button"
                    color="info"
                    className="m-0"
                    style={{ whiteSpace: "nowrap" }}
                    disabled={loading || nitLookup.loading}
                    onClick={() => lookupNit()}
                  >
                    {nitLookup.loading ? "Consultando…" : "Consultar"}
                  </Button>
                </div>
                {errors.nit && <div className="text-danger small">{errors.nit}</div>}
                {nitLookup.message && <div className="text-danger small">{nitLookup.message}</div>}
                {nitLookup.name && (
                  <small className="text-muted d-block">
                    Nombre en SAT: <strong>{nitLookup.name}</strong>
                    {formData.name.trim() !== nitLookup.name && (
                      <>
                        {" · "}
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 align-baseline"
                          onClick={() => setFormData((prev) => ({ ...prev, name: nitLookup.name }))}
                        >
                          Usar este nombre
                        </button>
                      </>
                    )}
                  </small>
                )}
                {!nitLookup.name && !nitLookup.message && !errors.nit && (
                  <small className="text-muted d-block">Al salir del campo se consulta el NIT y se pone el nombre.</small>
                )}
              </FormGroup>
            </Col>
            <Col md="6">
              <FormGroup>
                <Label for="sup-phone">Teléfono</Label>
                <Input id="sup-phone" type="text" value={formData.phone} onChange={set("phone")} />
              </FormGroup>
            </Col>
          </Row>
          <Row>
            <Col md="6">
              <FormGroup>
                <Label for="sup-email">Email</Label>
                <Input id="sup-email" type="email" value={formData.email} onChange={set("email")} invalid={!!errors.email} />
                {errors.email && <div className="text-danger small">{errors.email}</div>}
              </FormGroup>
            </Col>
            <Col md="6">
              <FormGroup>
                <Label for="sup-status">Estado</Label>
                <Input id="sup-status" type="select" value={formData.status} onChange={set("status")}>
                  <option value="active">Activo</option>
                  <option value="inactive">Inactivo</option>
                </Input>
              </FormGroup>
            </Col>
          </Row>
          <FormGroup>
            <Label for="sup-address">Dirección</Label>
            <Input id="sup-address" type="textarea" rows="2" value={formData.address} onChange={set("address")} />
          </FormGroup>
          <Row>
            <Col md="5">
              <FormGroup>
                <Label for="sup-payee">Cheque a nombre de</Label>
                <Input
                  id="sup-payee"
                  type="text"
                  maxLength={200}
                  placeholder="Si es distinto del nombre del proveedor"
                  value={formData.payeeName}
                  onChange={set("payeeName")}
                />
              </FormGroup>
            </Col>
            <Col md="4">
              <FormGroup>
                <Label for="sup-terms">Tipo de proveedor</Label>
                <Input
                  id="sup-terms"
                  type="select"
                  value={formData.credit ? "CREDIT" : "CASH"}
                  onChange={(e) => setFormData({ ...formData, credit: e.target.value === "CREDIT" })}
                >
                  <option value="CREDIT">A crédito</option>
                  <option value="CASH">De contado</option>
                </Input>
              </FormGroup>
            </Col>
            <Col md="3">
              <FormGroup>
                <Label for="sup-days">Días de crédito</Label>
                <Input
                  id="sup-days"
                  type="number"
                  min="0"
                  max="365"
                  value={formData.creditDays}
                  onChange={set("creditDays")}
                  disabled={!formData.credit}
                />
              </FormGroup>
            </Col>
          </Row>
        </ModalBody>
        <ModalFooter className="d-flex justify-content-between">
          <span className="kbd-bar">
            <span><Kbd>Enter</Kbd> siguiente campo</span>
            <span><Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> guardar</span>
            <span><Kbd>Esc</Kbd> cerrar</span>
          </span>
          <span>
            <Button color="secondary" onClick={toggle} disabled={loading} className="mr-2">
              Cancelar
            </Button>
            <Button color="primary" type="submit" disabled={loading}>
              {loading ? "Guardando..." : supplierId ? "Actualizar" : "Crear"}
            </Button>
          </span>
        </ModalFooter>
      </form>
    </Modal>
  );
}

export default SuppliersForm;
