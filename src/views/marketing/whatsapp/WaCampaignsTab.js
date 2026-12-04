import React, { useEffect, useState } from "react";
import { Badge, Button, Col, FormGroup, Input, Label, Modal, ModalBody, ModalFooter, ModalHeader, Row, Spinner } from "reactstrap";
import {
  cancelWaCampaign,
  formatWaDate,
  getWaAudience,
  getWaCampaigns,
  getWaTags,
  launchWaCampaign,
  saveWaCampaign,
  scheduleWaCampaign,
  splitWaTags,
} from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const STATUS_COLOR = { BORRADOR: "secondary", PROGRAMADA: "warning", ENVIADA: "success", CANCELADA: "dark" };

const EMPTY = {
  name: "",
  channel: "VENTA_LINEA",
  segmentTags: "VENTA_LINEA",
  segmentMode: "ANY",
  templateName: "",
  templateLang: "es",
  templateParams: "{nombre}\n",
  previewText: "",
  botContext: "",
};

const fromRow = (c) => ({
  id: c.id,
  name: c.name || "",
  channel: c.channel || "VENTA_LINEA",
  segmentTags: splitWaTags(c.segment_tags).join(", "),
  segmentMode: c.segment_mode || "ANY",
  templateName: c.template_name || "",
  templateLang: c.template_lang || "es",
  templateParams: (() => {
    try {
      return JSON.parse(c.template_params || "[]").join("\n");
    } catch (e) {
      return "";
    }
  })(),
  previewText: c.preview_text || "",
  botContext: c.bot_context || "",
  status: c.status,
});

/**
 * Campañas de venta en línea: plantilla aprobada en Meta + segmento por etiquetas. Cuando el cliente contesta,
 * el chatbot usa el «contexto para el bot» de la campaña para responder sobre la promoción.
 */
function WaCampaignsTab() {
  const [campaigns, setCampaigns] = useState([]);
  const [tags, setTags] = useState([]);
  const [form, setForm] = useState(null);
  const [audience, setAudience] = useState(null);
  const [scheduleAt, setScheduleAt] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [list, tagList] = await Promise.all([getWaCampaigns(), getWaTags()]);
      setCampaigns(list || []);
      setTags(tagList || []);
    } catch (err) {
      showError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!form) return undefined;
    const timer = setTimeout(async () => {
      try {
        setAudience(await getWaAudience(form.segmentTags, form.segmentMode));
      } catch (e) {
        setAudience(null);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [form?.segmentTags, form?.segmentMode]);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const save = async () => {
    setBusy(true);
    try {
      const saved = await saveWaCampaign(form.id, form);
      setForm(fromRow(saved));
      showSuccess("Campaña guardada.");
      load();
      return saved;
    } catch (err) {
      showError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const launch = async () => {
    const saved = await save();
    if (!saved) return;
    if (!window.confirm(`¿Enviar ahora a ${audience?.withOptIn ?? "los"} contactos con permiso?`)) return;
    setBusy(true);
    try {
      const result = await launchWaCampaign(saved.id);
      showSuccess(`Campaña en cola para ${result.total_recipients} contactos.`);
      setForm(null);
      load();
    } catch (err) {
      showError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const schedule = async () => {
    if (!scheduleAt) {
      showError("Elija fecha y hora.");
      return;
    }
    const saved = await save();
    if (!saved) return;
    try {
      await scheduleWaCampaign(saved.id, scheduleAt);
      showSuccess("Campaña programada.");
      setForm(null);
      load();
    } catch (err) {
      showError(err.message);
    }
  };

  const cancel = async (c) => {
    if (!window.confirm(`¿Cancelar «${c.name}»? Lo que esté en cola no saldrá.`)) return;
    try {
      await cancelWaCampaign(c.id);
      load();
    } catch (err) {
      showError(err.message);
    }
  };

  const editable = !form?.status || ["BORRADOR", "PROGRAMADA"].includes(form.status);

  return (
    <div>
      <div className="wa-card d-flex justify-content-between align-items-center flex-wrap" style={{ gap: 8 }}>
        <div>
          <h5>Campañas de venta en línea</h5>
          <div className="wa-help mb-0">
            Las campañas salen por el número/PBX de venta en línea con una plantilla aprobada por Meta, solo a contactos con
            permiso. Las respuestas las contesta el chatbot.
          </div>
        </div>
        <Button color="primary" size="sm" onClick={() => { setForm({ ...EMPTY }); setScheduleAt(""); }}>
          + Nueva campaña
        </Button>
      </div>

      <div className="wa-card">
        <div className="table-responsive">
          <table className="wa-table">
            <thead>
              <tr>
                <th>Campaña</th>
                <th>Segmento</th>
                <th>Plantilla</th>
                <th>Estado</th>
                <th className="text-right">Destinatarios</th>
                <th className="text-right">Enviados</th>
                <th className="text-right">Leídos</th>
                <th className="text-right">Respondieron</th>
                <th className="text-right">Fallidos</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {campaigns.length === 0 && (
                <tr>
                  <td colSpan={10} className="text-muted">Sin campañas.</td>
                </tr>
              )}
              {campaigns.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.name}</strong>
                    <div className="small text-muted">
                      {c.channel === "KIOSCO" ? "Número kioscos" : "Número venta en línea"} ·{" "}
                      {c.status === "PROGRAMADA" ? `programada ${formatWaDate(c.scheduled_at)}` : formatWaDate(c.launched_at || c.created_at)}
                    </div>
                  </td>
                  <td>
                    {splitWaTags(c.segment_tags).map((t) => <span key={t} className="wa-tag">{t}</span>)}
                    <span className="small text-muted">{c.segment_mode === "ALL" ? "todas" : "cualquiera"}</span>
                  </td>
                  <td>{c.template_name}</td>
                  <td><Badge color={STATUS_COLOR[c.status] || "secondary"}>{c.status}</Badge></td>
                  <td className="num">{c.total_recipients || 0}</td>
                  <td className="num">{c.sent}</td>
                  <td className="num">{c.read_count}</td>
                  <td className="num">{c.replied}</td>
                  <td className="num">{c.failed}</td>
                  <td className="text-nowrap">
                    <Button size="sm" color="link" className="p-0 mr-2" onClick={() => { setForm(fromRow(c)); setScheduleAt(""); }}>
                      {["BORRADOR", "PROGRAMADA"].includes(c.status) ? "Editar" : "Contexto bot"}
                    </Button>
                    {["BORRADOR", "PROGRAMADA", "ENVIADA"].includes(c.status) && (
                      <Button size="sm" color="link" className="p-0 text-danger" onClick={() => cancel(c)}>
                        Cancelar
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={Boolean(form)} toggle={() => setForm(null)} size="lg">
        <ModalHeader toggle={() => setForm(null)}>{form?.id ? "Campaña" : "Nueva campaña"}</ModalHeader>
        {form && (
          <ModalBody>
            <Row>
              <Col md={8}>
                <FormGroup>
                  <Label>Nombre</Label>
                  <Input value={form.name} onChange={set("name")} disabled={!editable} placeholder="Ej. Black Friday cinchos" />
                </FormGroup>
              </Col>
              <Col md={4}>
                <FormGroup>
                  <Label>Sale por</Label>
                  <Input type="select" value={form.channel} onChange={set("channel")} disabled={!editable}>
                    <option value="VENTA_LINEA">Número / PBX venta en línea</option>
                    <option value="KIOSCO">Número kioscos</option>
                  </Input>
                </FormGroup>
              </Col>
              <Col md={8}>
                <FormGroup>
                  <Label>Segmento (etiquetas separadas por coma)</Label>
                  <Input value={form.segmentTags} onChange={set("segmentTags")} disabled={!editable} list="wa-tag-list" />
                  <datalist id="wa-tag-list">
                    {tags.map((t) => <option key={t.tag} value={t.tag}>{`${t.tag} (${t.n})`}</option>)}
                  </datalist>
                  <div className="mt-1">
                    {tags.slice(0, 14).map((t) => (
                      <span
                        key={t.tag}
                        className="wa-tag"
                        style={{ cursor: editable ? "pointer" : "default" }}
                        onClick={() => editable && setForm({
                          ...form,
                          segmentTags: [...new Set([...form.segmentTags.split(",").map((x) => x.trim()).filter(Boolean), t.tag])].join(", "),
                        })}
                      >
                        {t.tag} · {t.n}
                      </span>
                    ))}
                  </div>
                </FormGroup>
              </Col>
              <Col md={4}>
                <FormGroup>
                  <Label>El contacto debe tener</Label>
                  <Input type="select" value={form.segmentMode} onChange={set("segmentMode")} disabled={!editable}>
                    <option value="ANY">Cualquiera de las etiquetas</option>
                    <option value="ALL">Todas las etiquetas</option>
                  </Input>
                  {audience && (
                    <div className="small mt-2">
                      <strong>{audience.withOptIn}</strong> con permiso de {audience.total} contactos del segmento
                    </div>
                  )}
                </FormGroup>
              </Col>
              <Col md={6}>
                <FormGroup>
                  <Label>Plantilla aprobada en Meta</Label>
                  <Input value={form.templateName} onChange={set("templateName")} disabled={!editable} placeholder="promo_cinchos_dic" />
                </FormGroup>
              </Col>
              <Col md={2}>
                <FormGroup>
                  <Label>Idioma</Label>
                  <Input value={form.templateLang} onChange={set("templateLang")} disabled={!editable} />
                </FormGroup>
              </Col>
              <Col md={4}>
                <FormGroup>
                  <Label>Variables {"{{1}}, {{2}}…"} (una por línea)</Label>
                  <Input type="textarea" rows={3} value={form.templateParams} onChange={set("templateParams")} disabled={!editable} />
                  <small className="text-muted">{"{nombre}"} = primer nombre del cliente</small>
                </FormGroup>
              </Col>
              <Col md={12}>
                <FormGroup>
                  <Label>Texto de la plantilla (para la conversación y el bot)</Label>
                  <Input type="textarea" rows={2} value={form.previewText} onChange={set("previewText")} disabled={!editable}
                    placeholder="Hola {nombre}, esta semana los cinchos de cuero tienen 20% de descuento…" />
                </FormGroup>
              </Col>
              <Col md={12}>
                <FormGroup>
                  <Label>Contexto para el chatbot</Label>
                  <Input type="textarea" rows={4} value={form.botContext} onChange={set("botContext")}
                    placeholder="Qué incluye la promo, precios, vigencia, condiciones, cómo se compra. El bot lo usa al contestar a quienes respondan." />
                  <small className="text-muted">Se puede ajustar aunque la campaña ya se haya enviado.</small>
                </FormGroup>
              </Col>
            </Row>
          </ModalBody>
        )}
        <ModalFooter className="d-flex justify-content-between">
          <div className="d-flex align-items-center" style={{ gap: 6 }}>
            {editable && (
              <>
                <Input type="datetime-local" bsSize="sm" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} style={{ width: 210 }} />
                <Button size="sm" color="warning" className="m-0" onClick={schedule} disabled={busy}>Programar</Button>
              </>
            )}
          </div>
          <div>
            <Button color="secondary" outline className="mr-2" onClick={save} disabled={busy}>
              {busy ? <Spinner size="sm" /> : "Guardar"}
            </Button>
            {editable && (
              <Button color="success" onClick={launch} disabled={busy}>Enviar ahora</Button>
            )}
          </div>
        </ModalFooter>
      </Modal>
    </div>
  );
}

export default WaCampaignsTab;
