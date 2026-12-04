import React, { useEffect, useState } from "react";
import { Alert, Button, Col, CustomInput, FormGroup, Input, Label, Row, Spinner } from "reactstrap";
import { clearWaSecret, getWaSettings, saveWaSettings, waTestBot, waTestSend } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const MODEL_HINT = {
  OPENAI: "Ej. ft:gpt-4o-mini-2024-07-18:fossiles::abc123 (modelo afinado) o gpt-4o-mini",
  ANTHROPIC: "Ej. claude-opus-5-5 (por defecto) o claude-sonnet-5-5",
  OPENAI_COMPATIBLE: "Nombre del modelo en ese proveedor",
};

function Secret({ k, label, values, secretsSet, onChange, onClear, help }) {
  return (
    <FormGroup>
      <Label>{label}</Label>
      <div className="wa-secret">
        <Input
          type="password"
          autoComplete="new-password"
          value={values[k] || ""}
          placeholder={secretsSet[k] ? "Guardado — escriba para reemplazar" : "Pegar aquí"}
          onChange={(e) => onChange(k, e.target.value)}
        />
        {secretsSet[k] && (
          <Button size="sm" color="link" className="text-danger m-0" onClick={() => onClear(k)}>quitar</Button>
        )}
      </div>
      {help && <small className="text-muted">{help}</small>}
    </FormGroup>
  );
}

/** Configuración: Meta (WhatsApp Cloud API), números kiosco / venta en línea (PBX), plantillas e IA. */
function WaSettingsTab() {
  const [data, setData] = useState(null);
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [testPhone, setTestPhone] = useState("");
  const [testTemplate, setTestTemplate] = useState("");
  const [testChannel, setTestChannel] = useState("KIOSCO");
  const [botConversation, setBotConversation] = useState([]);
  const [botInput, setBotInput] = useState("");
  const [botPhone, setBotPhone] = useState("");
  const [botBusy, setBotBusy] = useState(false);
  const [botPrompt, setBotPrompt] = useState("");

  const apply = (res) => {
    setData(res);
    const v = { ...(res?.values || {}) };
    Object.keys(res?.secretsSet || {}).forEach((k) => {
      v[k] = "";
    });
    setValues(v);
  };

  const load = async () => {
    try {
      apply(await getWaSettings());
    } catch (err) {
      showError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const change = (k, v) => setValues((prev) => ({ ...prev, [k]: v }));
  const bind = (k) => ({ value: values[k] ?? "", onChange: (e) => change(k, e.target.value) });
  const flag = (k) => ({ checked: String(values[k]) === "true", onChange: (e) => change(k, e.target.checked ? "true" : "false") });

  const save = async () => {
    setSaving(true);
    try {
      apply(await saveWaSettings(values));
      showSuccess("Configuración guardada.");
    } catch (err) {
      showError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const clear = async (k) => {
    if (!window.confirm("¿Quitar este secreto?")) return;
    try {
      apply(await clearWaSecret(k));
    } catch (err) {
      showError(err.message);
    }
  };

  const sendTest = async () => {
    try {
      const r = await waTestSend({
        phone: testPhone,
        channel: testChannel,
        templateName: testTemplate || null,
        text: testTemplate ? null : "Prueba de conexión desde el sistema Fossiles.",
      });
      if (r.ok) showSuccess(`Enviado. Id de Meta: ${r.messageId}`);
      else showError(r.error || "No se pudo enviar.");
    } catch (err) {
      showError(err.message);
    }
  };

  const askBot = async () => {
    if (!botInput.trim()) return;
    const conversation = [...botConversation, { role: "user", content: botInput.trim() }];
    setBotConversation(conversation);
    setBotInput("");
    setBotBusy(true);
    try {
      const r = await waTestBot({ conversation, phone: botPhone || null });
      setBotPrompt(r.systemPrompt || "");
      if (r.ok) {
        setBotConversation([...conversation, { role: "assistant", content: r.reply }]);
      } else {
        setBotConversation([...conversation, { role: "assistant", content: `⚠ ${r.error}`, error: true }]);
      }
    } catch (err) {
      showError(err.message);
    } finally {
      setBotBusy(false);
    }
  };

  if (!data) return <Spinner size="sm" />;
  const secretsSet = data.secretsSet || {};
  const base = String(values.WA_PUBLIC_BASE_URL || "").replace(/\/$/, "");
  const webhookUrl = `${base || "https://<back-publico>"}${data.webhookPath}`;
  const provider = values.AI_PROVIDER || "OPENAI";

  return (
    <div>
      {!data.tablesReady && (
        <Alert color="warning">Falta correr scripts/migration-whatsapp-remarketing-chatbot.sql: no se puede guardar.</Alert>
      )}

      <div className="wa-card">
        <h5>Envío</h5>
        <div className="wa-help">
          En pruebas (fosstest) use TEST: la base tiene clientes reales copiados de producción y solo se les escribe a los
          números de prueba.
        </div>
        <Row>
          <Col md={4}>
            <FormGroup>
              <Label>Modo</Label>
              <Input type="select" {...bind("WA_SEND_MODE")}>
                <option value="OFF">OFF — no sale nada (la cola espera)</option>
                <option value="TEST">TEST — solo números de prueba</option>
                <option value="LIVE">LIVE — clientes reales</option>
              </Input>
            </FormGroup>
          </Col>
          <Col md={8}>
            <FormGroup>
              <Label>Números de prueba (separados por coma)</Label>
              <Input {...bind("WA_TEST_PHONES")} placeholder="55551234, 50244443333" />
            </FormGroup>
          </Col>
        </Row>
      </div>

      <div className="wa-card">
        <h5>Meta — WhatsApp Cloud API</h5>
        <div className="wa-help">
          Datos de developers.facebook.com → su app → WhatsApp → Configuración de la API. Cada número tiene su Phone Number ID.
        </div>
        <Row>
          <Col md={6}>
            <Secret k="WA_ACCESS_TOKEN" label="Token de acceso (permanente, de usuario del sistema)" values={values}
              secretsSet={secretsSet} onChange={change} onClear={clear} />
          </Col>
          <Col md={6}>
            <Secret k="WA_APP_SECRET" label="App Secret (valida la firma del webhook)" values={values}
              secretsSet={secretsSet} onChange={change} onClear={clear} help="Vacío = no se valida la firma (solo para pruebas)." />
          </Col>
          <Col md={4}>
            <FormGroup>
              <Label>WhatsApp Business Account ID</Label>
              <Input {...bind("WA_BUSINESS_ACCOUNT_ID")} />
            </FormGroup>
          </Col>
          <Col md={4}>
            <FormGroup>
              <Label>Versión Graph API</Label>
              <Input {...bind("WA_GRAPH_VERSION")} />
            </FormGroup>
          </Col>
          <Col md={4}>
            <FormGroup>
              <Label>Verify token del webhook</Label>
              <Input {...bind("WA_VERIFY_TOKEN")} placeholder="cualquier texto secreto" />
            </FormGroup>
          </Col>
          <Col md={3}>
            <FormGroup>
              <Label>Kioscos: Phone Number ID</Label>
              <Input {...bind("WA_KIOSK_PHONE_NUMBER_ID")} />
            </FormGroup>
          </Col>
          <Col md={3}>
            <FormGroup>
              <Label>Kioscos: número visible</Label>
              <Input {...bind("WA_KIOSK_DISPLAY_PHONE")} placeholder="+502 …" />
            </FormGroup>
          </Col>
          <Col md={3}>
            <FormGroup>
              <Label>Venta en línea / PBX: Phone Number ID</Label>
              <Input {...bind("WA_ONLINE_PHONE_NUMBER_ID")} />
            </FormGroup>
          </Col>
          <Col md={3}>
            <FormGroup>
              <Label>Venta en línea / PBX: número visible</Label>
              <Input {...bind("WA_ONLINE_DISPLAY_PHONE")} placeholder="+502 …" />
            </FormGroup>
          </Col>
          <Col md={6}>
            <FormGroup>
              <Label>URL pública del back</Label>
              <Input {...bind("WA_PUBLIC_BASE_URL")} placeholder="https://api.fossilescorp.com" />
              <small className="text-muted">Para el enlace de factura/garantía y el webhook.</small>
            </FormGroup>
          </Col>
          <Col md={6}>
            <FormGroup>
              <Label>URL del webhook (pegar en Meta, campo «messages»)</Label>
              <Input readOnly value={webhookUrl} onFocus={(e) => e.target.select()} />
            </FormGroup>
          </Col>
        </Row>
        <div className="d-flex flex-wrap align-items-end" style={{ gap: 8 }}>
          <div>
            <small className="text-muted d-block">Enviar prueba a</small>
            <Input bsSize="sm" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="55551234" />
          </div>
          <div>
            <small className="text-muted d-block">Desde</small>
            <Input bsSize="sm" type="select" value={testChannel} onChange={(e) => setTestChannel(e.target.value)}>
              <option value="KIOSCO">Número kioscos</option>
              <option value="VENTA_LINEA">Número venta en línea</option>
            </Input>
          </div>
          <div>
            <small className="text-muted d-block">Plantilla (vacío = texto, requiere ventana 24 h)</small>
            <Input bsSize="sm" value={testTemplate} onChange={(e) => setTestTemplate(e.target.value)} placeholder="hello_world" />
          </div>
          <Button size="sm" color="secondary" outline className="m-0" onClick={sendTest}>Enviar prueba</Button>
        </div>
      </div>

      <div className="wa-grid-2">
        <div className="wa-card">
          <h5>Kioscos: factura + garantía</h5>
          <CustomInput id="wa-inv-en" type="switch" label="Enviar factura y garantía al certificar" {...flag("INVOICE_ENABLED")} />
          <Row className="mt-2">
            <Col md={6}>
              <FormGroup>
                <Label>Plantilla (utility)</Label>
                <Input {...bind("INVOICE_TEMPLATE")} />
              </FormGroup>
            </Col>
            <Col md={3}>
              <FormGroup>
                <Label>Idioma</Label>
                <Input {...bind("INVOICE_TEMPLATE_LANG")} />
              </FormGroup>
            </Col>
            <Col md={3}>
              <FormGroup>
                <Label>Garantía (meses)</Label>
                <Input type="number" min={0} {...bind("WARRANTY_MONTHS")} />
              </FormGroup>
            </Col>
          </Row>
        </div>
        <div className="wa-card">
          <h5>Kioscos: remarketing</h5>
          <CustomInput id="wa-cs-en" type="switch" label="Programar oferta «combina con»" {...flag("CROSS_SELL_ENABLED")} />
          <Row className="mt-2">
            <Col md={6}>
              <FormGroup>
                <Label>Plantilla (marketing)</Label>
                <Input {...bind("CROSS_SELL_TEMPLATE")} />
              </FormGroup>
            </Col>
            <Col md={2}>
              <FormGroup>
                <Label>Idioma</Label>
                <Input {...bind("CROSS_SELL_TEMPLATE_LANG")} />
              </FormGroup>
            </Col>
            <Col md={2}>
              <FormGroup>
                <Label>Días</Label>
                <Input type="number" min={0} {...bind("CROSS_SELL_DELAY_DAYS")} />
              </FormGroup>
            </Col>
            <Col md={2}>
              <FormGroup>
                <Label>Hora</Label>
                <Input type="number" min={8} max={20} {...bind("CROSS_SELL_SEND_HOUR")} />
              </FormGroup>
            </Col>
          </Row>
        </div>
      </div>

      <div className="wa-card">
        <h5>Chatbot de venta en línea (IA)</h5>
        <div className="wa-help">
          Contesta lo que escriban al número de venta en línea (y respuestas a campañas). Usa los productos y precios del
          sistema, las compras del cliente en kioscos, su garantía y el contexto de la campaña que recibió.
        </div>
        <CustomInput id="wa-ai-en" type="switch" label="Chatbot activo" {...flag("AI_ENABLED")} />
        <Row className="mt-2">
          <Col md={3}>
            <FormGroup>
              <Label>Proveedor</Label>
              <Input type="select" {...bind("AI_PROVIDER")}>
                <option value="OPENAI">OpenAI</option>
                <option value="ANTHROPIC">Claude (Anthropic)</option>
                <option value="OPENAI_COMPATIBLE">Otro compatible con OpenAI</option>
              </Input>
            </FormGroup>
          </Col>
          <Col md={5}>
            <Secret k="AI_API_KEY" label="API token" values={values} secretsSet={secretsSet} onChange={change} onClear={clear} />
          </Col>
          <Col md={4}>
            <FormGroup>
              <Label>Modelo</Label>
              <Input {...bind("AI_MODEL")} placeholder={MODEL_HINT[provider]} />
              <small className="text-muted">{MODEL_HINT[provider]}</small>
            </FormGroup>
          </Col>
          <Col md={6}>
            <FormGroup>
              <Label>URL base (opcional)</Label>
              <Input {...bind("AI_BASE_URL")} placeholder={provider === "ANTHROPIC" ? "https://api.anthropic.com" : "https://api.openai.com/v1"} />
            </FormGroup>
          </Col>
          <Col md={3}>
            <FormGroup>
              <Label>Mensajes de historial</Label>
              <Input type="number" min={2} max={40} {...bind("AI_MAX_HISTORY")} />
            </FormGroup>
          </Col>
          <Col md={3}>
            <FormGroup>
              <Label>Palabras para pasar a asesor</Label>
              <Input {...bind("AI_HANDOFF_KEYWORDS")} />
            </FormGroup>
          </Col>
          <Col md={7}>
            <FormGroup>
              <Label>Instrucciones del bot (prompt)</Label>
              <Input type="textarea" rows={10} {...bind("AI_SYSTEM_PROMPT")} />
              <small className="text-muted">
                Si responde empezando con [ASESOR], el bot se pausa para ese cliente y queda marcado «Requiere asesor».
              </small>
            </FormGroup>
          </Col>
          <Col md={5}>
            <FormGroup>
              <Label>Información de la tienda</Label>
              <Input type="textarea" rows={10} {...bind("AI_STORE_INFO")}
                placeholder={"Horarios, kioscos y direcciones, costo y tiempos de envío, formas de pago, cambios y devoluciones…"} />
            </FormGroup>
          </Col>
        </Row>
      </div>

      <div className="d-flex justify-content-end mb-3">
        <Button color="primary" onClick={save} disabled={saving || !data.tablesReady}>
          {saving ? <Spinner size="sm" /> : "Guardar configuración"}
        </Button>
      </div>

      <div className="wa-card">
        <h5>Probar el chatbot</h5>
        <div className="wa-help">Usa la configuración guardada y datos reales del sistema. No envía nada por WhatsApp.</div>
        <Row>
          <Col md={7}>
            <div className="wa-bot-test">
              {botConversation.length === 0 && <div className="text-muted small">Escriba como si fuera un cliente…</div>}
              {botConversation.map((m, i) => (
                <div key={i} className={`wa-bubble ${m.role === "user" ? "in" : "out"} ${m.error ? "skipped" : ""}`}>{m.content}</div>
              ))}
              {botBusy && <Spinner size="sm" />}
            </div>
            <div className="d-flex mt-2" style={{ gap: 6 }}>
              <Input value={botInput} onChange={(e) => setBotInput(e.target.value)} placeholder="¿Tienen cinchos café talla 34?"
                onKeyDown={(e) => e.key === "Enter" && askBot()} />
              <Button color="success" className="m-0" onClick={askBot} disabled={botBusy}>Enviar</Button>
              <Button color="secondary" outline className="m-0" onClick={() => { setBotConversation([]); setBotPrompt(""); }}>Limpiar</Button>
            </div>
            <Input bsSize="sm" className="mt-2" value={botPhone} onChange={(e) => setBotPhone(e.target.value)}
              placeholder="Opcional: teléfono de un cliente para simular su historial" />
          </Col>
          <Col md={5}>
            <Label>Contexto que recibe la IA</Label>
            <Input type="textarea" rows={14} readOnly value={botPrompt} className="small" />
          </Col>
        </Row>
      </div>
    </div>
  );
}

export default WaSettingsTab;
