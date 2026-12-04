import React, { useEffect, useState } from "react";
import { Button, CustomInput, Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import {
  formatWaDate,
  formatWaPhone,
  getWaContacts,
  getWaTags,
  importWaContacts,
  splitWaTags,
  updateWaContact,
} from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

/**
 * Contactos y etiquetas. Las etiquetas viven en el sistema (la API de WhatsApp Cloud no expone las etiquetas de la app):
 * KIOSCO, KIOSCO_<código>, VENTA_LINEA, RED_WHATSAPP, COMPRO_<categoría>, CAMPANA_<id>, REQUIERE_ASESOR, y las que agreguen.
 */
function WaContactsTab() {
  const [contacts, setContacts] = useState([]);
  const [tags, setTags] = useState([]);
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [optInOnly, setOptInOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importMonths, setImportMonths] = useState(12);
  const [importOptIn, setImportOptIn] = useState(false);
  const [importing, setImporting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [list, tagList] = await Promise.all([getWaContacts({ search, tag, optInOnly: optInOnly || undefined }), getWaTags()]);
      setContacts(list || []);
      setTags(tagList || []);
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [tag, optInOnly]);

  const save = async () => {
    try {
      await updateWaContact(editing.id, { name: editing.name, tags: editing.tags, optIn: editing.optIn });
      setEditing(null);
      showSuccess("Contacto guardado.");
      load();
    } catch (err) {
      showError(err.message);
    }
  };

  const runImport = async () => {
    setImporting(true);
    try {
      const r = await importWaContacts(importMonths, importOptIn);
      showSuccess(`Importados: ${r.kioskRows} ventas de kioscos y ${r.onlineRows} ventas en línea.`);
      setImportOpen(false);
      load();
    } catch (err) {
      showError(err.message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div>
      <div className="wa-card d-flex flex-wrap align-items-end justify-content-between" style={{ gap: 8 }}>
        <div className="d-flex flex-wrap align-items-end" style={{ gap: 8 }}>
          <div>
            <small className="text-muted d-block">Buscar</small>
            <Input bsSize="sm" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()}
              placeholder="Nombre o teléfono" />
          </div>
          <div>
            <small className="text-muted d-block">Etiqueta</small>
            <Input bsSize="sm" type="select" value={tag} onChange={(e) => setTag(e.target.value)}>
              <option value="">Todas</option>
              {tags.map((t) => <option key={t.tag} value={t.tag}>{`${t.tag} (${t.n})`}</option>)}
            </Input>
          </div>
          <CustomInput id="wa-optin-only" type="switch" label="Solo con permiso" checked={optInOnly}
            onChange={(e) => setOptInOnly(e.target.checked)} />
          <Button size="sm" color="secondary" outline className="m-0" onClick={load}>
            {loading ? <Spinner size="sm" /> : "Buscar"}
          </Button>
        </div>
        <Button size="sm" color="primary" className="m-0" onClick={() => setImportOpen(true)}>
          Importar desde ventas
        </Button>
      </div>

      <div className="wa-card">
        <div className="small text-muted mb-2">{contacts.length} contactos (máx. 1000 en pantalla)</div>
        <div className="table-responsive">
          <table className="wa-table">
            <thead>
              <tr>
                <th>Contacto</th>
                <th>Etiquetas</th>
                <th>Permiso promociones</th>
                <th>Último mensaje del cliente</th>
                <th className="text-right">Mensajes</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {contacts.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.name || "—"}</strong>
                    <div className="small text-muted">{formatWaPhone(c.phone)}</div>
                  </td>
                  <td>{splitWaTags(c.tags).map((t) => <span key={t} className={`wa-tag ${t === "REQUIERE_ASESOR" ? "alert" : ""}`}>{t}</span>)}</td>
                  <td>
                    {c.opt_in && !c.opt_out_at ? (
                      <span className="text-success">Sí</span>
                    ) : c.opt_out_at ? (
                      <span className="text-danger">Pidió baja</span>
                    ) : (
                      <span className="text-muted">No</span>
                    )}
                    {c.opt_in_source && <div className="small text-muted">{c.opt_in_source}</div>}
                  </td>
                  <td>{formatWaDate(c.last_inbound_at)}</td>
                  <td className="num">{c.messages}</td>
                  <td>
                    <Button size="sm" color="link" className="p-0"
                      onClick={() => setEditing({ id: c.id, name: c.name || "", tags: splitWaTags(c.tags).join(", "), optIn: Boolean(c.opt_in && !c.opt_out_at) })}>
                      Editar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={Boolean(editing)} toggle={() => setEditing(null)}>
        <ModalHeader toggle={() => setEditing(null)}>Contacto</ModalHeader>
        {editing && (
          <ModalBody>
            <small className="text-muted">Nombre</small>
            <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="mb-2" />
            <small className="text-muted">Etiquetas (separadas por coma)</small>
            <Input type="textarea" rows={2} value={editing.tags} onChange={(e) => setEditing({ ...editing, tags: e.target.value })} className="mb-2" />
            <CustomInput id="wa-edit-optin" type="switch" label="Acepta recibir promociones por WhatsApp"
              checked={editing.optIn} onChange={(e) => setEditing({ ...editing, optIn: e.target.checked })} />
          </ModalBody>
        )}
        <ModalFooter>
          <Button color="secondary" outline onClick={() => setEditing(null)}>Cerrar</Button>
          <Button color="primary" onClick={save}>Guardar</Button>
        </ModalFooter>
      </Modal>

      <Modal isOpen={importOpen} toggle={() => setImportOpen(false)}>
        <ModalHeader toggle={() => setImportOpen(false)}>Importar contactos desde ventas</ModalHeader>
        <ModalBody>
          <p className="small">
            Toma los teléfonos de ventas de kioscos (etiqueta KIOSCO y KIOSCO_código) y de ventas en línea (VENTA_LINEA y
            RED_red social). No borra ni cambia etiquetas existentes.
          </p>
          <small className="text-muted">Meses hacia atrás</small>
          <Input type="number" min={1} value={importMonths} onChange={(e) => setImportMonths(e.target.value)} className="mb-3" />
          <CustomInput id="wa-import-optin" type="switch"
            label="Dar permiso de promociones a quienes compraron en línea escribiendo por WhatsApp"
            checked={importOptIn} onChange={(e) => setImportOptIn(e.target.checked)} />
          <small className="text-muted d-block mt-2">
            Los clientes de kioscos solo quedan con permiso si lo aceptaron en el POS.
          </small>
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" outline onClick={() => setImportOpen(false)}>Cerrar</Button>
          <Button color="primary" onClick={runImport} disabled={importing}>{importing ? <Spinner size="sm" /> : "Importar"}</Button>
        </ModalFooter>
      </Modal>
    </div>
  );
}

export default WaContactsTab;
