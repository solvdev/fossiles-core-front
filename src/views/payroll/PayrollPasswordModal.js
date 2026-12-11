import React, { useEffect, useRef, useState } from "react";
import { Button, FormGroup, Input, Label, Modal, ModalBody, ModalFooter, ModalHeader } from "reactstrap";

/** La clave identifica a la cuenta de la sesión y se borra del formulario al enviarla. */
export default function PayrollPasswordModal({ username, title, description, actionLabel, onSubmit, onCancel }) {
  const passwordField = useRef(null);
  const passwordError = useRef(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!error) return;
    passwordField.current?.focus({ preventScroll: true });
    passwordError.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [error]);

  const submit = async (event) => {
    event.preventDefault();
    if (submitting.current || !passwordField.current?.value) return;
    const password = passwordField.current.value;
    passwordField.current.value = "";
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await onSubmit(password);
    } catch (failure) {
      setError(failure.message || "No se pudo verificar la contraseña.");
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal isOpen scrollable trapFocus zIndex={10000} className="pl-password-dialog" toggle={busy ? undefined : onCancel}
      labelledBy="payroll-password-title" modalTransition={{ "aria-modal": true }}
      onOpened={() => passwordField.current?.focus()}>
      <ModalHeader closeAriaLabel="Cerrar" toggle={busy ? undefined : onCancel}>
        <span id="payroll-password-title">{title}</span>
      </ModalHeader>
      <form onSubmit={submit} autoComplete="off" aria-busy={busy}>
        <ModalBody>
          <p>{description}</p>
          <FormGroup>
            <Label htmlFor="payroll-session-user">Usuario</Label>
            <Input id="payroll-session-user" readOnly value={username} />
          </FormGroup>
          <FormGroup>
            <Label htmlFor="payroll-password">Contraseña</Label>
            <Input innerRef={passwordField} id="payroll-password" type="password" autoComplete="off" readOnly={busy}
              aria-describedby={error ? "payroll-password-error" : undefined} required />
            {error && <p ref={passwordError} className="pl-password-error" id="payroll-password-error" role="alert">{error}</p>}
          </FormGroup>
        </ModalBody>
        <ModalFooter>
          <Button type="button" color="secondary" onClick={onCancel} disabled={busy}>Cancelar</Button>
          <Button type="submit" color="primary" disabled={busy}>{busy ? "Verificando…" : actionLabel}</Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
