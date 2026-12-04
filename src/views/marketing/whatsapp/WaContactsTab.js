import React, { useEffect, useState } from "react";
import { Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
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

const ORIGINS = [
  ["", "Todos"],
  ["KIOSCO", "Kioscos"],
  ["VENTA_LINEA", "En línea"],
];

/** Etiquetas que pone el sistema solo. Las de prefijo se agrupan (KIOSCO_OAK, COMPRO_CINCHOS…). */
const SYSTEM_TAGS = [
  ["KIOSCO", "Compró en un kiosco", (t) => t === "KIOSCO"],
  ["KIOSCO_<código>", "Kiosco donde compró", (t) => t.startsWith("KIOSCO_")],
  ["VENTA_LINEA", "Cliente de venta en línea", (t) => t === "VENTA_LINEA"],
  ["RED_<red>", "Red social de origen", (t) => t.startsWith("RED_")],
  ["COMPRO_<categoría>", "Categoría que compró", (t) => t.startsWith("COMPRO_")],
  ["CAMPANA_<número>", "Recibió esa campaña", (t) => t.startsWith("CAMPANA_")],
  ["REQUIERE_ASESOR", "El bot lo pasó a una persona", (t) => t === "REQUIERE_ASESOR"],
];

/**
 * Contactos y etiquetas. Las etiquetas viven en el sistema (la API de WhatsApp Cloud no expone las etiquetas de la app):
 * KIOSCO, KIOSCO_<código>, VENTA_LINEA, RED_<red>, COMPRO_<categoría>, CAMPANA_<id>, REQUIERE_ASESOR, y las que agreguen.
 */
function WaContactsTab() {
  const [contacts, setContacts] = useState([]);
  const [tags, setTags] = useState([]);
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [origin, setOrigin] = useState("");
  const [optInOnly, setOptInOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null);
  const [importMonths, setImportMonths] = useState(12);
  const [importOptIn, setImportOptIn] = useState(false);
  const [importing, setImporting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [list, tagRows] = await Promise.all([
        getWaContacts({ search, tag: tag || origin, optInOnly: optInOnly || undefined }),
        getWaTags(),
      ]);
      setContacts(list || []);
      setTags(tagRows || []);
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [tag, origin, optInOnly]);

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
      load();
    } catch (err) {
      showError(err.message);
    } finally {
      setImporting(false);
    }
  };

  const tagCount = (match) => tags.filter((t) => match(t.tag)).reduce((sum, t) => sum + Number(t.n || 0), 0);
  const customTags = tags.filter((t) => !SYSTEM_TAGS.some(([, , match]) => match(t.tag)));

  return (
    <div className="wa-split">
      <section className="main">
        <div className="wa-card flush">
          <div className="wa-card-head" style={{ alignItems: "flex-end" }}>
            <div className="wa-row">
              <div className="wa-field" style={{ flex: "1 1 220px" }}>
                <label htmlFor="wa-ct-q">Buscar</label>
                <Input id="wa-ct-q" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()}
                  placeholder="Nombre o celular" />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-ct-tag">Etiqueta</label>
                <Input id="wa-ct-tag" type="select" value={tag} onChange={(e) => setTag(e.target.value)}>
                  <option value="">Todas</option>
                  {tags.map((t) => <option key={t.tag} value={t.tag}>{`${t.tag} (${t.n})`}</option>)}
                </Input>
              </div>
              <div className="wa-field">
                <span className="wa-label">Origen</span>
                <div className="wa-seg" role="group" aria-label="Origen">
                  {ORIGINS.map(([k, l]) => (
                    <button key={l} type="button" className={origin === k ? "is-on" : ""} aria-pressed={origin === k}
                      disabled={Boolean(tag)} onClick={() => setOrigin(k)}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="wa-field">
                <span className="wa-label">Solo con permiso</span>
                <button type="button" className={`wa-switch ${optInOnly ? "is-on" : ""}`} aria-pressed={optInOnly} aria-label="Solo con permiso"
                  onClick={() => setOptInOnly(!optInOnly)} />
              </div>
              <button type="button" className="wa-btn" onClick={load}>{loading ? <Spinner size="sm" /> : "Buscar"}</button>
            </div>
            <span className="wa-hint">{contacts.length} contactos (máx. 1000 en pantalla)</span>
          </div>
          <div className="wa-table-wrap">
            <table className="wa-table">
              <thead>
                <tr>
                  <th>Contacto</th>
                  <th>Celular</th>
                  <th>Etiquetas</th>
                  <th>Permiso</th>
                  <th>Último mensaje</th>
                  <th>Bot</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {contacts.length === 0 && <tr><td colSpan={7} className="empty">Sin contactos con ese filtro.</td></tr>}
                {contacts.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.name || "—"}</strong></td>
                    <td className="text-nowrap">{formatWaPhone(c.phone)}</td>
                    <td><div className="wa-tags">{splitWaTags(c.tags).map((t) => <span key={t} className={`wa-tag ${t === "REQUIERE_ASESOR" ? "alert" : ""}`}>{t}</span>)}</div></td>
                    <td>
                      {c.opt_out_at ? "No · pidió BAJA" : c.opt_in ? "Sí" : "No"}
                      {c.opt_in_source && !c.opt_out_at && <div className="sub">{c.opt_in_source}</div>}
                    </td>
                    <td className="sub text-nowrap">{formatWaDate(c.last_inbound_at) || "—"}</td>
                    <td>{c.bot_paused ? <span className="wa-pill warn">Pausado</span> : <span className="wa-pill ok">Activo</span>}</td>
                    <td>
                      <button type="button" className="wa-link"
                        onClick={() => setEditing({ id: c.id, name: c.name || "", tags: splitWaTags(c.tags).join(", "), optIn: Boolean(c.opt_in && !c.opt_out_at) })}>
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="side">
        <section className="wa-card wa-stack">
          <h2 className="wa-card-title">Etiquetas</h2>
          <div className="wa-help">Las pone el sistema solo; también puedes agregarlas a mano en cada contacto.</div>
          {SYSTEM_TAGS.map(([k, d, match]) => (
            <div key={k} className="wa-tag-row">
              <div>
                <div className="t">{k}</div>
                <div className="d">{d}</div>
              </div>
              <strong>{tagCount(match).toLocaleString("es-GT")}</strong>
            </div>
          ))}
          {customTags.length > 0 && (
            <div className="wa-tag-row">
              <div>
                <div className="t">Manuales</div>
                <div className="d">{customTags.map((t) => t.tag).join(", ")}</div>
              </div>
            </div>
          )}
        </section>

        <section className="wa-card wa-stack">
          <h2 className="wa-card-title">Importar desde ventas</h2>
          <div className="wa-help">
            Crea contactos con las ventas de kiosco y en línea que tengan celular. No envía nada ni borra etiquetas.
          </div>
          <div className="wa-field">
            <label htmlFor="wa-imp-m">Últimos meses</label>
            <Input id="wa-imp-m" type="number" min={1} value={importMonths} onChange={(e) => setImportMonths(e.target.value)} />
          </div>
          <div className="wa-switch-row">
            <span className="wa-help" style={{ color: "inherit" }}>Dar permiso a clientes en línea que compraron escribiendo por WhatsApp</span>
            <button type="button" className={`wa-switch ${importOptIn ? "is-on" : ""}`} aria-pressed={importOptIn}
              aria-label="Dar permiso a clientes en línea de WhatsApp" onClick={() => setImportOptIn(!importOptIn)} />
          </div>
          <button type="button" className="wa-btn outline" onClick={runImport} disabled={importing}>
            {importing ? <Spinner size="sm" /> : "Importar contactos"}
          </button>
        </section>
      </div>

      <Modal isOpen={Boolean(editing)} toggle={() => setEditing(null)} className="wa-center">
        <ModalHeader toggle={() => setEditing(null)}>Contacto</ModalHeader>
        {editing && (
          <ModalBody className="wa-stack">
            <div className="wa-field">
              <label htmlFor="wa-ed-n">Nombre</label>
              <Input id="wa-ed-n" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </div>
            <div className="wa-field">
              <label htmlFor="wa-ed-t">Etiquetas (separadas por coma)</label>
              <Input id="wa-ed-t" type="textarea" rows={2} value={editing.tags} onChange={(e) => setEditing({ ...editing, tags: e.target.value })} />
            </div>
            <div className="wa-switch-row">
              <span>Acepta recibir promociones por WhatsApp</span>
              <button type="button" className={`wa-switch ${editing.optIn ? "is-on" : ""}`} aria-pressed={editing.optIn}
                aria-label="Acepta promociones" onClick={() => setEditing({ ...editing, optIn: !editing.optIn })} />
            </div>
          </ModalBody>
        )}
        <ModalFooter>
          <button type="button" className="wa-btn" onClick={() => setEditing(null)}>Cerrar</button>
          <button type="button" className="wa-btn primary" onClick={save}>Guardar</button>
        </ModalFooter>
      </Modal>
    </div>
  );
}

export default WaContactsTab;
