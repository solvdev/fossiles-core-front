import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { clearWaSecret, getWaSettings, saveWaSettings, waTestBot, waTestSend } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";
import WaInfoTopics from "./WaInfoTopics";

const MODES = [
  ["OFF", "Apagado", "No sale ningún mensaje: todo queda esperando en la cola."],
  ["TEST", "Prueba", "Solo se envía a los números de prueba. Úsalo en fosstest: ahí hay clientes reales copiados de producción."],
  ["LIVE", "En vivo", "Se envía a todos los clientes con permiso. Solo en producción."],
];

const PROVIDERS = [
  ["OPENAI", "OpenAI"],
  ["ANTHROPIC", "Claude"],
  ["OPENAI_COMPATIBLE", "Compatible con OpenAI"],
];

const MODEL_HINT = {
  OPENAI: "Acepta el modelo afinado con la información de Fossiles (empieza con ft:), o uno normal como gpt-4o-mini.",
  ANTHROPIC: "Usa la API de Claude con su propia API key. Por defecto claude-opus-5-5.",
  OPENAI_COMPATIBLE: "Cualquier servicio con la misma API de OpenAI: pon su URL base y el nombre del modelo.",
};

const MODEL_PLACEHOLDER = {
  OPENAI: "ft:gpt-4o-mini-2024-07-18:fossiles::abc123",
  ANTHROPIC: "claude-opus-5-5",
  OPENAI_COMPATIBLE: "nombre del modelo",
};

function Secret({ id, k, label, values, secretsSet, onChange, onClear, help }) {
  return (
    <div className="wa-field">
      <label htmlFor={id}>{label}</label>
      <div className="wa-secret">
        <Input
          id={id}
          type="password"
          autoComplete="new-password"
          value={values[k] || ""}
          placeholder={secretsSet[k] ? "Guardado · escribe para reemplazar" : "Pegar aquí"}
          onChange={(e) => onChange(k, e.target.value)}
        />
        {secretsSet[k] && (
          <button type="button" className="wa-link danger" onClick={() => onClear(k)}>Quitar</button>
        )}
      </div>
      {help && <span className="wa-hint">{help}</span>}
    </div>
  );
}

/** Configuración: modo de envío, Meta (WhatsApp Cloud API), números kiosco / venta en línea (PBX) e IA. */
function WaSettingsTab({ onSaved }) {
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

  const save = async () => {
    setSaving(true);
    try {
      apply(await saveWaSettings(values));
      showSuccess("Configuración guardada.");
      if (onSaved) onSaved();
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
      // Al modelo le llega lo mismo que en WhatsApp: las fotos que ya mandó van en una línea corta, solo con nombres.
      const photoName = (p) => (p.caption || "").split(" · ")[0].replace(/\s*\([^)]*\)/g, "").trim();
      const payload = conversation
        .filter((m) => !m.error)
        .map((m) => ({
          role: m.role,
          content: m.photos?.length ? `${m.content}
(fotos enviadas: ${m.photos.map(photoName).join(", ")})` : m.content,
        }));
      const r = await waTestBot({ conversation: payload, phone: botPhone || null });
      setBotPrompt(r.systemPrompt || "");
      setBotConversation([
        ...conversation,
        r.ok
          ? { role: "assistant", content: r.reply, photos: r.photos || [], tools: r.toolCalls || [], handoff: r.handoff, order: r.order }
          : { role: "assistant", content: r.error, error: true, tools: r.toolCalls || [] },
      ]);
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
  const mode = values.WA_SEND_MODE || "OFF";
  const aiOn = String(values.AI_ENABLED) === "true";

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      showSuccess("URL copiada.");
    } catch (e) {
      showError("No se pudo copiar; selecciónala y cópiala a mano.");
    }
  };

  return (
    <div>
      {!data.tablesReady && (
        <div className="wa-banner warn mb-3">Falta correr scripts/produccion-whatsapp-chatbot/01-antes-del-back-tablas-y-permisos.sql: no se puede guardar.</div>
      )}

      <div className="wa-split">
        <div className="half">
          <section className="wa-card wa-stack">
            <h2 className="wa-card-title">Modo de envío</h2>
            <div className="wa-seg" role="group" aria-label="Modo de envío">
              {MODES.map(([k, l]) => (
                <button key={k} type="button" className={mode === k ? "is-on" : ""} aria-pressed={mode === k} onClick={() => change("WA_SEND_MODE", k)}>
                  {l}
                </button>
              ))}
            </div>
            <div className="wa-help">{(MODES.find(([k]) => k === mode) || MODES[0])[2]}</div>
            <div className="wa-field">
              <label htmlFor="wa-s-tp">Números de prueba (separados por coma)</label>
              <Input id="wa-s-tp" {...bind("WA_TEST_PHONES")} placeholder="55551234, 50244443333" />
            </div>
          </section>

          <section className="wa-card wa-stack">
            <div>
              <h2 className="wa-card-title">Meta · WhatsApp Cloud API</h2>
              <div className="wa-help">developers.facebook.com → tu app → WhatsApp → Configuración de la API. Cada número tiene su Phone Number ID.</div>
            </div>
            <div className="wa-grid">
              <div className="wa-field">
                <label htmlFor="wa-s-waba">ID de la cuenta (WABA)</label>
                <Input id="wa-s-waba" {...bind("WA_BUSINESS_ACCOUNT_ID")} />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-s-gv">Versión Graph</label>
                <Input id="wa-s-gv" {...bind("WA_GRAPH_VERSION")} />
              </div>
              <Secret id="wa-s-tok" k="WA_ACCESS_TOKEN" label="Token de acceso" values={values} secretsSet={secretsSet} onChange={change}
                onClear={clear} help="Permanente, de un usuario del sistema." />
              <Secret id="wa-s-sec" k="WA_APP_SECRET" label="App secret" values={values} secretsSet={secretsSet} onChange={change}
                onClear={clear} help="Valida la firma del webhook. Vacío = no se valida (solo pruebas)." />
            </div>
            <div className="wa-grid">
              <div className="wa-card wa-stack" style={{ marginBottom: 0, padding: 12 }}>
                <strong>Número kioscos</strong>
                <div className="wa-field">
                  <label htmlFor="wa-s-k1">Phone Number ID</label>
                  <Input id="wa-s-k1" {...bind("WA_KIOSK_PHONE_NUMBER_ID")} />
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-s-k2">Cómo se muestra</label>
                  <Input id="wa-s-k2" {...bind("WA_KIOSK_DISPLAY_PHONE")} placeholder="+502 …" />
                </div>
              </div>
              <div className="wa-card wa-stack" style={{ marginBottom: 0, padding: 12 }}>
                <strong>PBX venta en línea</strong>
                <div className="wa-field">
                  <label htmlFor="wa-s-p1">Phone Number ID</label>
                  <Input id="wa-s-p1" {...bind("WA_ONLINE_PHONE_NUMBER_ID")} />
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-s-p2">Cómo se muestra</label>
                  <Input id="wa-s-p2" {...bind("WA_ONLINE_DISPLAY_PHONE")} placeholder="+502 …" />
                </div>
              </div>
            </div>
            <div className="wa-field">
              <label htmlFor="wa-s-base">URL pública del back</label>
              <Input id="wa-s-base" {...bind("WA_PUBLIC_BASE_URL")} placeholder="https://api.fossilescorp.com" />
              <span className="wa-hint">Para el enlace de factura y garantía y para el webhook.</span>
            </div>
            <div className="wa-field">
              <label htmlFor="wa-s-wh">URL del webhook (pegar en Meta, campo «messages»)</label>
              <div className="wa-secret">
                <Input id="wa-s-wh" readOnly value={webhookUrl} onFocus={(e) => e.target.select()} />
                <button type="button" className="wa-btn" onClick={copyWebhook}>Copiar</button>
              </div>
            </div>
            <div className="wa-field">
              <label htmlFor="wa-s-vt">Token de verificación del webhook</label>
              <Input id="wa-s-vt" {...bind("WA_VERIFY_TOKEN")} placeholder="cualquier texto secreto" />
            </div>
          </section>

          <section className="wa-card wa-stack">
            <h2 className="wa-card-title">Probar un envío</h2>
            <div className="wa-row">
              <div className="wa-field" style={{ flex: "1 1 150px" }}>
                <label htmlFor="wa-s-tn">Número</label>
                <Input id="wa-s-tn" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="55551234" />
              </div>
              <div className="wa-field" style={{ flex: "1 1 150px" }}>
                <label htmlFor="wa-s-tc">Desde</label>
                <Input id="wa-s-tc" type="select" value={testChannel} onChange={(e) => setTestChannel(e.target.value)}>
                  <option value="KIOSCO">Número kioscos</option>
                  <option value="VENTA_LINEA">PBX venta en línea</option>
                </Input>
              </div>
              <div className="wa-field" style={{ flex: "1 1 150px" }}>
                <label htmlFor="wa-s-tt">Plantilla</label>
                <Input id="wa-s-tt" value={testTemplate} onChange={(e) => setTestTemplate(e.target.value)} placeholder="hello_world" />
              </div>
              <button type="button" className="wa-btn outline" onClick={sendTest}>Enviar prueba</button>
            </div>
            <span className="wa-hint">Sin plantilla se manda texto, y Meta solo lo entrega si el número te escribió en las últimas 24 h.</span>
          </section>
        </div>

        <div className="half">
          <section className="wa-card wa-stack">
            <div className="wa-switch-row">
              <div>
                <h2 className="wa-card-title">Asistente con IA</h2>
                <div className="wa-help">Contesta en el PBX de venta en línea y las respuestas a campañas, con productos, precios, compras y garantías del sistema.</div>
              </div>
              <button type="button" className={`wa-switch ${aiOn ? "is-on" : ""}`} aria-pressed={aiOn} aria-label="Asistente encendido"
                onClick={() => change("AI_ENABLED", aiOn ? "false" : "true")} />
            </div>
            <div className="wa-seg" role="group" aria-label="Proveedor de IA">
              {PROVIDERS.map(([k, l]) => (
                <button key={k} type="button" className={provider === k ? "is-on" : ""} aria-pressed={provider === k} onClick={() => change("AI_PROVIDER", k)}>
                  {l}
                </button>
              ))}
            </div>
            <div className="wa-grid">
              <Secret id="wa-s-ak" k="AI_API_KEY" label="API key" values={values} secretsSet={secretsSet} onChange={change} onClear={clear} />
              <div className="wa-field">
                <label htmlFor="wa-s-md">Modelo</label>
                <Input id="wa-s-md" {...bind("AI_MODEL")} placeholder={MODEL_PLACEHOLDER[provider]} />
              </div>
            </div>
            <span className="wa-hint">{MODEL_HINT[provider]}</span>
            <div className="wa-field">
              <label htmlFor="wa-s-bu">URL base {provider === "OPENAI_COMPATIBLE" ? "" : "(opcional)"}</label>
              <Input id="wa-s-bu" {...bind("AI_BASE_URL")} placeholder={provider === "ANTHROPIC" ? "https://api.anthropic.com" : "https://api.openai.com/v1"} />
            </div>
            <div className="wa-field">
              <label htmlFor="wa-s-pr">Instrucciones del asistente</label>
              <Input id="wa-s-pr" type="textarea" rows={8} {...bind("AI_SYSTEM_PROMPT")} />
              <span className="wa-hint">Si responde empezando con [ASESOR], el bot se pausa para ese cliente y queda en «Esperan asesor».</span>
            </div>
            <div className="wa-field">
              <label htmlFor="wa-s-si">Información de la tienda</label>
              <Input id="wa-s-si" type="textarea" rows={5} {...bind("AI_STORE_INFO")}
                placeholder="Horarios, kioscos y direcciones, costo y tiempos de envío, formas de pago, cambios y devoluciones…" />
            </div>
            <div className="wa-field">
              <label htmlFor="wa-s-of">Formulario de pedido</label>
              <Input id="wa-s-of" type="textarea" rows={9} {...bind("AI_ORDER_FORM")} />
              <span className="wa-hint">El bot lo manda tal cual cuando el cliente quiere comprar o pregunta qué datos necesitas.</span>
            </div>
            <div className="wa-grid">
              <div className="wa-field">
                <label htmlFor="wa-s-mh">Mensajes de historial</label>
                <Input id="wa-s-mh" type="number" min={2} max={40} {...bind("AI_MAX_HISTORY")} />
              </div>
              <div className="wa-field">
                <label htmlFor="wa-s-hk">Palabras para pasar a asesor</label>
                <Input id="wa-s-hk" {...bind("AI_HANDOFF_KEYWORDS")} />
              </div>
            </div>
          </section>

          <WaInfoTopics tablesReady={data.tablesReady} />

          <section className="wa-card wa-stack">
            <div>
              <h2 className="wa-card-title">Probar el bot</h2>
              <div className="wa-help">Usa la configuración guardada. El bot consulta el sistema por su cuenta (catálogo, existencias, fotos, envíos, pedidos); aquí ves qué consultó. No envía nada por WhatsApp.</div>
            </div>
            <div className="wa-bot-test">
              {botConversation.length === 0 && <div className="wa-hint">Escribe como si fueras un cliente…</div>}
              {botConversation.map((m, i) => (
                <div key={i} className={`wa-bubble ${m.role === "user" ? "user" : "bot"} ${m.error ? "skipped" : ""}`}>
                  <span className="who">{m.role === "user" ? "Cliente" : m.error ? "Error" : "Asistente IA"}</span>
                  <span className="txt">{m.content}</span>
                  {m.photos?.length > 0 && (
                    <div className="wa-photos">
                      {m.photos.map((p) => (
                        <a key={p.code} href={p.url} target="_blank" rel="noopener noreferrer" title={p.caption}>
                          <img src={p.url} alt={p.caption} loading="lazy" />
                          <span>{p.caption}</span>
                        </a>
                      ))}
                    </div>
                  )}
                  {m.order && <div className="wa-bubble note" style={{ margin: "6px 0 0" }}><span className="who">Nota para el asesor (el cliente no la ve)</span><span className="txt">{m.order}</span></div>}
                  {m.handoff && <span className="wa-pill warn">{m.order ? "Pedido listo: pasaría a un asesor" : "Pasaría a un asesor"}</span>}
                  {m.tools?.length > 0 && (
                    <details className="wa-tools">
                      <summary>Consultó el sistema {m.tools.length} {m.tools.length === 1 ? "vez" : "veces"}</summary>
                      {m.tools.map((t, j) => (
                        <div key={j} className="wa-tool">
                          <code>{t.tool}({Object.entries(t.args || {}).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`).join("; ")})</code>
                          <pre>{t.result}</pre>
                        </div>
                      ))}
                    </details>
                  )}
                </div>
              ))}
              {botBusy && <Spinner size="sm" />}
            </div>
            <div className="wa-secret">
              <label htmlFor="wa-s-bt" className="wa-sr">Mensaje de prueba</label>
              <Input id="wa-s-bt" value={botInput} onChange={(e) => setBotInput(e.target.value)} placeholder="¿Tienen cinchos café talla 34?"
                onKeyDown={(e) => e.key === "Enter" && askBot()} />
              <button type="button" className="wa-btn primary" onClick={askBot} disabled={botBusy}>Probar</button>
              <button type="button" className="wa-btn" onClick={() => { setBotConversation([]); setBotPrompt(""); }}>Limpiar</button>
            </div>
            <div className="wa-field">
              <label htmlFor="wa-s-bp">Simular el historial de un cliente (opcional)</label>
              <Input id="wa-s-bp" value={botPhone} onChange={(e) => setBotPhone(e.target.value)} placeholder="Celular de un cliente" />
            </div>
            {botPrompt && (
              <details>
                <summary className="wa-hint" style={{ cursor: "pointer" }}>Ver las instrucciones que recibió el modelo</summary>
                <Input type="textarea" rows={12} readOnly value={botPrompt} className="mt-2 small" />
              </details>
            )}
          </section>
        </div>
      </div>

      <div className="d-flex justify-content-between align-items-center flex-wrap mt-3" style={{ gap: 12 }}>
        <span className="wa-hint">Los ajustes de factura, garantía y oferta «combina con» están en la pestaña Kioscos.</span>
        <button type="button" className="wa-btn primary" onClick={save} disabled={saving || !data.tablesReady}>
          {saving ? <Spinner size="sm" /> : "Guardar configuración"}
        </button>
      </div>
    </div>
  );
}

export default WaSettingsTab;
