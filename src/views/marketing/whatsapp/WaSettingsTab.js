import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { checkWaSocial, clearWaSecret, getWaSettings, saveWaSettings, waTestBot, waTestSend } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";
import WaInfoTopics from "./WaInfoTopics";
import WaMenuImage from "./WaMenuImage";
import WaCatalogSync from "./WaCatalogSync";
import WaBotTests from "./WaBotTests";
import WaBotRules from "./WaBotRules";
import WaBotDocuments from "./WaBotDocuments";
import WaQuickReplies from "./WaQuickReplies";
import WaAds from "./WaAds";
import WaChatLabels from "./WaChatLabels";

const MODES = [
  ["OFF", "Apagado", "No sale ningún mensaje; las ventas no dejan factura ni oferta pendientes."],
  ["TEST", "Prueba", "Solo a los números de prueba. Úsalo para validar: la base de pruebas tiene clientes reales."],
  ["LIVE", "En vivo", "A todos los clientes con permiso. Solo en producción."],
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

const SECTION_KEY = "wa-settings-section";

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

/** Un grupo de ajustes: título y explicación a la izquierda, campos a la derecha. */
function Block({ title, help, children }) {
  return (
    <div className="wa-set-block">
      <div className="wa-set-block-head">
        <h3>{title}</h3>
        {help && <p>{help}</p>}
      </div>
      <div className="wa-set-block-body">{children}</div>
    </div>
  );
}

function Panel({ title, help, children }) {
  return (
    <section className="wa-card wa-set-panel">
      <div className="wa-set-panel-head">
        <h2>{title}</h2>
        {help && <p className="wa-help">{help}</p>}
      </div>
      {children}
    </section>
  );
}

/** Configuración por secciones: envío, conexión con Meta, asistente de IA, lo que dice el bot y probar el bot. */
/** Igual que en el back (WaChatbotService.catalogSummary): así el bot ve en el historial qué catálogo mandó. */
const catalogSummary = (catalog) =>
  `📋 Lista «${catalog.button}»: ${(catalog.sections || []).flatMap((s) => s.rows.map((r) => r.title)).join(" · ")}`;

/** Lo que llega al bot cuando el cliente toca una opción (igual que WhatsAppWebhookController.interactiveText). */
const catalogPickText = (row) => {
  if (row.id?.startsWith("PROD:")) return `Quiero ver «${row.id.slice(5)}» (lo elegí del catálogo)`;
  if (row.id?.startsWith("CAT:")) return `Quiero ver el catálogo de ${row.id.slice(4).toLowerCase()}`;
  return row.title;
};

/** Vista previa del botón de catálogo de WhatsApp: se abre y al tocar una opción se la manda al bot como el cliente. */
function WaCatalogPreview({ catalog, onPick, disabled }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="wa-catalog">
      <div className="wa-catalog-head">{catalog.header}</div>
      <div className="wa-catalog-body">{catalog.body}</div>
      <button type="button" className="wa-catalog-btn" onClick={() => setOpen(!open)}>☰ {catalog.button}</button>
      {open && (
        <div className="wa-catalog-list">
          {(catalog.sections || []).map((s) => (
            <div key={s.title}>
              <div className="wa-catalog-section">{s.title}</div>
              {s.rows.map((r) => (
                <button key={r.id} type="button" className="wa-catalog-row" disabled={disabled}
                  onClick={() => { setOpen(false); onPick(r); }}>
                  <strong>{r.title}</strong>
                  {r.description && <span>{r.description}</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function WaSettingsTab({ onSaved }) {
  const [data, setData] = useState(null);
  const [values, setValues] = useState({});
  const [original, setOriginal] = useState({});
  const [saving, setSaving] = useState(false);
  const [section, setSection] = useState(() => localStorage.getItem(SECTION_KEY) || "envio");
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
    setOriginal(v);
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

  const go = (key) => {
    setSection(key);
    localStorage.setItem(SECTION_KEY, key);
  };

  const [socialCheck, setSocialCheck] = useState(null);
  const [checkingSocial, setCheckingSocial] = useState(false);
  const change = (k, v) => setValues((prev) => ({ ...prev, [k]: v }));
  const runSocialCheck = async () => {
    setCheckingSocial(true);
    try {
      setSocialCheck(await checkWaSocial());
    } catch (e) {
      setSocialCheck({ ok: false, error: e.message });
    } finally {
      setCheckingSocial(false);
    }
  };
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

  const askBot = async (override) => {
    const question = typeof override === "string" ? override : botInput.trim();
    if (!question || botBusy) return;
    const conversation = [...botConversation, { role: "user", content: question }];
    setBotConversation(conversation);
    if (typeof override !== "string") setBotInput("");
    setBotBusy(true);
    try {
      // Al modelo le llega lo mismo que en WhatsApp: las fotos que ya mandó van en una línea corta, solo con nombres.
      const photoName = (p) => (p.caption || "").split(" · ")[0].replace(/\s*\([^)]*\)/g, "").trim();
      const payload = conversation
        .filter((m) => !m.error)
        .map((m) => ({
          role: m.role,
          content: [
            m.content,
            // Igual que en WhatsApp: si salió el menú con fotos, el bot ve qué traía (no la lista ni las fotos sueltas).
            m.menu ? m.menuSummary : m.catalog ? catalogSummary(m.catalog) : null,
            !m.menu && m.photos?.length ? `(fotos enviadas: ${m.photos.map(photoName).join(", ")})` : null,
          ].filter(Boolean).join("\n"),
        }));
      const r = await waTestBot({ conversation: payload, phone: botPhone || null });
      setBotPrompt(r.systemPrompt || "");
      setBotConversation([
        ...conversation,
        r.ok
          ? { role: "assistant", content: r.reply, photos: r.photos || [], catalog: r.catalog || null, menu: r.menu || null, menuKind: r.menuKind || "", menuSummary: r.menuSummary || "", tools: r.toolCalls || [], handoff: r.handoff, order: r.order }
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
  const aiTestOnly = String(values.AI_TEST_ONLY ?? "true") !== "false";
  const aiAudio = String(values.AI_AUDIO_ENABLED) === "true";
  const aiVision = String(values.AI_VISION_ENABLED) === "true";
  const dirty = Object.keys({ ...values, ...original }).some((k) => String(values[k] ?? "") !== String(original[k] ?? ""));
  const fbOn = String(values.SOCIAL_MESSENGER_ENABLED) === "true";
  const igOn = String(values.SOCIAL_INSTAGRAM_ENABLED) === "true";
  const metaReady = Boolean(secretsSet.WA_ACCESS_TOKEN && (values.WA_KIOSK_PHONE_NUMBER_ID || values.WA_ONLINE_PHONE_NUMBER_ID));
  const modeLabel = (MODES.find(([k]) => k === mode) || MODES[0])[1];
  const providerLabel = (PROVIDERS.find(([k]) => k === provider) || PROVIDERS[0])[1];

  const SECTIONS = [
    ["envio", "Envío", modeLabel, mode === "LIVE" ? "ok" : mode === "TEST" ? "warn" : ""],
    ["meta", "Conexión con Meta", metaReady ? "Conectado" : "Falta el token o el número", metaReady ? "ok" : "warn"],
    ["ia", "Asistente con IA", aiOn ? `Encendido · ${providerLabel}` : "Apagado", aiOn ? "ok" : ""],
    ["redes", "Facebook e Instagram", fbOn || igOn ? [fbOn && "Messenger", igOn && "Instagram"].filter(Boolean).join(" y ") : "Apagado",
      fbOn || igOn ? "ok" : ""],
    ["anuncios", "Anuncios de Meta", "De qué producto es cada anuncio", ""],
    ["etiquetas", "Etiquetas del chat", "Para clasificar las conversaciones", ""],
    ["respuestas-rapidas", "Respuestas rápidas", "Mensajes del asesor con /nombre", ""],
    ["respuestas", "Lo que dice el bot", "Tienda, pedido y temas", ""],
    ["documentos", "Documentos del bot", "Preguntas frecuentes y habilidades", ""],
    ["reglas", "Reglas del bot", "Qué ofrece y cuándo pasa a asesor", ""],
    ["probar", "Probar el bot", "Chat de prueba", ""],
    ["pruebas", "Pruebas del bot", "Preguntas difíciles guardadas", ""],
  ];
  const current = SECTIONS.some(([k]) => k === section) ? section : "envio";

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

      <div className="wa-settings">
        <nav className="wa-set-nav" aria-label="Secciones de la configuración">
          {SECTIONS.map(([k, title, sub, tone]) => (
            <button key={k} type="button" className={current === k ? "is-on" : ""} aria-current={current === k ? "page" : undefined} onClick={() => go(k)}>
              <span className="t">{title}</span>
              <span className="s"><span className={`wa-dot ${tone}`} />{sub}</span>
            </button>
          ))}
        </nav>

        <div className="wa-set-main">
          {current === "envio" && (
            <Panel title="Envío" help="Decide a quién le llegan los mensajes del sistema: factura y garantía, ofertas, campañas y el bot.">
              <Block title="Modo de envío" help="Cámbialo a En vivo solo cuando ya esté probado: desde ese momento el bot contesta a clientes reales.">
                <div className="wa-options" role="radiogroup" aria-label="Modo de envío">
                  {MODES.map(([k, l, d]) => (
                    <button key={k} type="button" role="radio" aria-checked={mode === k} className={`wa-option ${mode === k ? "is-on" : ""}`}
                      onClick={() => change("WA_SEND_MODE", k)}>
                      <span className="t">{l}</span>
                      <span className="d">{d}</span>
                    </button>
                  ))}
                </div>
              </Block>
              <Block title="Números de prueba" help="En modo Prueba solo estos números reciben mensajes y respuestas del bot.">
                <div className="wa-field">
                  <label htmlFor="wa-s-tp">Números (separados por coma)</label>
                  <Input id="wa-s-tp" {...bind("WA_TEST_PHONES")} placeholder="55551234, 50244443333" />
                  <span className="wa-hint">
                    Para probar Facebook o Instagram agrega el id del cliente de prueba como fb:123… o ig:123… (sale en Conversaciones
                    cuando ese cliente escribe).
                  </span>
                </div>
              </Block>
              <Block title="Kioscos" help="Factura, garantía y la oferta «combina con».">
                <span className="wa-hint">Esos ajustes están en la pestaña «Kioscos: garantía y remarketing».</span>
              </Block>
            </Panel>
          )}

          {current === "meta" && (
            <Panel title="Conexión con Meta" help="developers.facebook.com → tu app → WhatsApp → Configuración de la API. Cada número tiene su Phone Number ID.">
              <Block title="Cuenta" help="La cuenta de WhatsApp Business y las llaves de acceso. Sin el App Secret se rechazan los mensajes que llegan.">
                <div className="wa-grid">
                  <div className="wa-field">
                    <label htmlFor="wa-s-waba">ID de la cuenta (WABA)</label>
                    <Input id="wa-s-waba" {...bind("WA_BUSINESS_ACCOUNT_ID")} />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-gv">Versión Graph</label>
                    <Input id="wa-s-gv" {...bind("WA_GRAPH_VERSION")} />
                  </div>
                </div>
                <Secret id="wa-s-tok" k="WA_ACCESS_TOKEN" label="Token de acceso" values={values} secretsSet={secretsSet} onChange={change}
                  onClear={clear} help="Permanente, de un usuario del sistema." />
                <Secret id="wa-s-sec" k="WA_APP_SECRET" label="App secret" values={values} secretsSet={secretsSet} onChange={change}
                  onClear={clear} help="Valida la firma del webhook. Vacío = no se valida (solo pruebas)." />
              </Block>

              <Block title="Números" help="De qué número sale cada cosa. Pueden ser el mismo.">
                <div className="wa-grid">
                  <div className="wa-subcard">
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
                  <div className="wa-subcard">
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
              </Block>

              <Block title="Webhook" help="Por aquí entran los mensajes de los clientes. En Meta hay que suscribir el campo «messages».">
                <div className="wa-field">
                  <label htmlFor="wa-s-base">URL pública del back</label>
                  <Input id="wa-s-base" {...bind("WA_PUBLIC_BASE_URL")} placeholder="https://api.fossilescorp.com" />
                  <span className="wa-hint">También se usa para el enlace de factura y garantía.</span>
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-s-wh">URL del webhook (pegar en Meta)</label>
                  <div className="wa-secret">
                    <Input id="wa-s-wh" readOnly value={webhookUrl} onFocus={(e) => e.target.select()} />
                    <button type="button" className="wa-btn" onClick={copyWebhook}>Copiar</button>
                  </div>
                </div>
                <div className="wa-field">
                  <label htmlFor="wa-s-vt">Token de verificación</label>
                  <Input id="wa-s-vt" {...bind("WA_VERIFY_TOKEN")} placeholder="cualquier texto secreto" />
                </div>
              </Block>

              <Block title="Catálogo de WhatsApp"
                help="El bot manda tarjetas con foto y precio. El sistema sube los productos al catálogo de Meta (cada 6 horas o con el botón); en Meta solo se crea el catálogo y se conecta al número.">
                <div className="wa-grid">
                  <div className="wa-field">
                    <label htmlFor="wa-s-cat">ID del catálogo (Commerce Manager)</label>
                    <Input id="wa-s-cat" {...bind("WA_CATALOG_ID")} placeholder="1234567890123456" />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-catl">Enlace de los productos (opcional)</label>
                    <Input id="wa-s-catl" {...bind("WA_CATALOG_LINK")} placeholder="https://… (admite {codigo})" />
                    <span className="wa-hint">Meta pide un enlace por producto. Vacío: el wa.me del número de venta en línea.</span>
                  </div>
                </div>
                <WaCatalogSync catalogId={String(original.WA_CATALOG_ID || "").trim()} dirty={dirty} />
              </Block>

              <Block title="Probar un envío" help="Sin plantilla se manda texto, y Meta solo lo entrega si el número te escribió en las últimas 24 h. Usa lo guardado.">
                <div className="wa-grid three">
                  <div className="wa-field">
                    <label htmlFor="wa-s-tn">Número</label>
                    <Input id="wa-s-tn" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="55551234" />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-tc">Desde</label>
                    <Input id="wa-s-tc" type="select" value={testChannel} onChange={(e) => setTestChannel(e.target.value)}>
                      <option value="KIOSCO">Número kioscos</option>
                      <option value="VENTA_LINEA">PBX venta en línea</option>
                    </Input>
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-tt">Plantilla (opcional)</label>
                    <Input id="wa-s-tt" value={testTemplate} onChange={(e) => setTestTemplate(e.target.value)} placeholder="hello_world" />
                  </div>
                </div>
                <button type="button" className="wa-btn outline" style={{ alignSelf: "flex-start" }} onClick={sendTest}>Enviar prueba</button>
              </Block>
            </Panel>
          )}

          {current === "ia" && (
            <Panel title="Asistente con IA" help="Contesta en el PBX de venta en línea y las respuestas a campañas, con productos, precios, compras y garantías del sistema.">
              <Block title="Encendido" help="Apagado, los mensajes quedan para que los conteste un asesor.">
                <div className="wa-switch-row" style={{ justifyContent: "flex-start" }}>
                  <button type="button" className={`wa-switch ${aiOn ? "is-on" : ""}`} aria-pressed={aiOn} aria-label="Asistente encendido"
                    onClick={() => change("AI_ENABLED", aiOn ? "false" : "true")} />
                  <strong>{aiOn ? "El bot contesta" : "El bot no contesta"}</strong>
                </div>
              </Block>

              <Block title="A quién le contesta"
                help="Para probar el bot con el número real sin que le conteste a los clientes. Los números de prueba se ponen en la sección Envío.">
                <div className="wa-switch-row" style={{ justifyContent: "flex-start" }}>
                  <button type="button" className={`wa-switch ${aiTestOnly ? "is-on" : ""}`} aria-pressed={aiTestOnly}
                    aria-label="Solo números de prueba"
                    onClick={() => change("AI_TEST_ONLY", aiTestOnly ? "false" : "true")} />
                  <strong>{aiTestOnly ? "Solo a los números de prueba" : "A todos los clientes"}</strong>
                </div>
                <span className="wa-hint">
                  {aiTestOnly
                    ? "Los mensajes de los demás clientes quedan para el asesor, y los pedidos que tome el bot quedan como borrador de prueba."
                    : "El bot le contesta a cualquier cliente que escriba y sus pedidos contra entrega crean la venta en línea."}
                </span>
              </Block>

              <Block title="Modelo" help={MODEL_HINT[provider]}>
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
                <div className="wa-field">
                  <label htmlFor="wa-s-bu">URL base {provider === "OPENAI_COMPATIBLE" ? "" : "(opcional)"}</label>
                  <Input id="wa-s-bu" {...bind("AI_BASE_URL")} placeholder={provider === "ANTHROPIC" ? "https://api.anthropic.com" : "https://api.openai.com/v1"} />
                </div>
              </Block>

              <Block title="Audios y fotos del cliente"
                help="Con esto apagado el bot solo sabe que le mandaron «un audio» o «una foto», y normalmente pide que se lo escriban.">
                <div className="wa-switch-row" style={{ justifyContent: "flex-start" }}>
                  <button type="button" className={`wa-switch ${aiAudio ? "is-on" : ""}`} aria-pressed={aiAudio}
                    aria-label="Entender notas de voz"
                    onClick={() => change("AI_AUDIO_ENABLED", aiAudio ? "false" : "true")} />
                  <strong>Entender notas de voz</strong>
                </div>
                <span className="wa-hint">
                  El audio se pasa a texto y el bot lo contesta como si el cliente lo hubiera escrito. En Conversaciones se
                  puede oír y leer.
                </span>
                {aiAudio && provider !== "OPENAI" && (
                  <>
                    <Secret id="wa-s-audk" k="AI_AUDIO_API_KEY" label="API key de OpenAI para los audios" values={values}
                      secretsSet={secretsSet} onChange={change} onClear={clear} />
                    <span className="wa-hint">Los audios siempre se pasan a texto con OpenAI, aunque el bot use otro proveedor.</span>
                  </>
                )}
                <div className="wa-switch-row" style={{ justifyContent: "flex-start", marginTop: 12 }}>
                  <button type="button" className={`wa-switch ${aiVision ? "is-on" : ""}`} aria-pressed={aiVision}
                    aria-label="Ver las fotos que manda el cliente"
                    onClick={() => change("AI_VISION_ENABLED", aiVision ? "false" : "true")} />
                  <strong>Ver las fotos que manda el cliente</strong>
                </div>
                <span className="wa-hint">
                  El bot compara la foto con las del catálogo para decir qué producto es o cuáles se le parecen. Las boletas
                  de pago y los productos dañados los pasa a un asesor. El modelo debe aceptar imágenes (por ejemplo
                  gpt-4o-mini o Claude).
                </span>
              </Block>

              <Block title="Instrucciones" help="Cómo habla y qué hace el bot. Si responde empezando con [ASESOR], se pausa para ese cliente y queda en «Esperan asesor».">
                <div className="wa-field">
                  <label htmlFor="wa-s-pr">Instrucciones del asistente</label>
                  <Input id="wa-s-pr" type="textarea" rows={14} {...bind("AI_SYSTEM_PROMPT")} />
                </div>
              </Block>

              <Block title="Casos especiales"
                help="Una regla por línea: «Si el cliente… → haz esto». El bot las sigue antes que su guía general. Cuando conteste mal algo, agrega aquí la regla y pruébala en «Probar el bot».">
                <div className="wa-field">
                  <label htmlFor="wa-s-sc" className="wa-sr">Casos especiales</label>
                  <Input id="wa-s-sc" type="textarea" rows={12} {...bind("AI_SPECIAL_CASES")}
                    placeholder="Si pide 20 o más unidades → dile que un asesor le arma el precio por mayor y usa pasar_a_asesor." />
                </div>
              </Block>

              <Block title="Ejemplos de respuestas buenas"
                help="Conversaciones cortas como quieres que conteste («Cliente: …» y «Tú: …», separadas por una línea en blanco). Imita el largo y el tono; los precios y productos los saca siempre del sistema.">
                <div className="wa-field">
                  <label htmlFor="wa-s-ex" className="wa-sr">Ejemplos de respuestas buenas</label>
                  <Input id="wa-s-ex" type="textarea" rows={12} {...bind("AI_EXAMPLES")}
                    placeholder={"Cliente: precio\nTú: ¡Hola! 😊 ¿De qué producto te interesa el precio?"} />
                </div>
              </Block>

              <Block title="Cuándo pasa a un asesor" help="Cuánto recuerda de la conversación y qué palabras del cliente lo pasan a una persona.">
                <div className="wa-grid">
                  <div className="wa-field">
                    <label htmlFor="wa-s-mh">Mensajes de historial</label>
                    <Input id="wa-s-mh" type="number" min={2} max={40} {...bind("AI_MAX_HISTORY")} />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-hk">Palabras para pasar a asesor</label>
                    <Input id="wa-s-hk" {...bind("AI_HANDOFF_KEYWORDS")} />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-lim">Respuestas máximas por cliente en una hora</label>
                    <Input id="wa-s-lim" type="number" min={0} max={500} {...bind("AI_MAX_REPLIES_PER_HOUR")} />
                    <span className="wa-hint">Al llegar, el bot se pausa para ese cliente y pasa a un asesor (etiqueta LIMITE_BOT). 0 = sin límite.</span>
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-ap">Minutos que el bot se calla cuando contesta un asesor</label>
                    <Input id="wa-s-ap" type="number" min={0} max={1440} {...bind("ADVISOR_PAUSE_MINUTES")} />
                    <span className="wa-hint">
                      Cuenta lo que contestan desde el sistema y desde la app de WhatsApp Business (en Meta hay que suscribir
                      el webhook al campo smb_message_echoes). 0 = el bot no se calla.
                    </span>
                  </div>
                </div>
              </Block>

              <Block title="Costo de la IA"
                help="Precio del modelo que está configurado arriba, en US$ por millón de tokens (sale en la página de precios del proveedor). Con eso, Resultados estima cuánto cuesta cada conversación. Si cambias de modelo, cambia también los precios: lo ya gastado no se recalcula.">
                <div className="wa-grid">
                  <div className="wa-field">
                    <label htmlFor="wa-s-pin">Entrada (US$ por millón)</label>
                    <Input id="wa-s-pin" inputMode="decimal" {...bind("AI_PRICE_INPUT_PER_M")} placeholder="0.15" />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-pout">Salida (US$ por millón)</label>
                    <Input id="wa-s-pout" inputMode="decimal" {...bind("AI_PRICE_OUTPUT_PER_M")} placeholder="0.60" />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-ad">Días para contar una venta como generada</label>
                    <Input id="wa-s-ad" type="number" min={1} max={90} {...bind("RESULTS_ATTRIBUTION_DAYS")} />
                    <span className="wa-hint">En Resultados: si el mismo celular compra dentro de estos días después de un mensaje, la venta cuenta para ese mensaje.</span>
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-dfrom">Sexo y edad de compradores: contar desde</label>
                    <Input id="wa-s-dfrom" type="date" {...bind("RESULTS_DEMOGRAPHICS_FROM")} />
                    <span className="wa-hint">En Resultados, «¿Quién compra en los kioscos?» no cuenta ventas de antes de este día, que es cuando el remarketing llegó a todos los kioscos.</span>
                  </div>
                </div>
              </Block>

              <Block title="Costo de los mensajes"
                help="Lo que cobra Meta por cada plantilla entregada, en US$ (sale en la página de precios de WhatsApp Business para Guatemala). Con eso, Resultados estima cuánto se gastó en mensajes y cuánto volvió por cada dólar.">
                <div className="wa-grid">
                  <div className="wa-field">
                    <label htmlFor="wa-s-mu">Utilidad: factura + garantía (US$ por mensaje)</label>
                    <Input id="wa-s-mu" inputMode="decimal" {...bind("MSG_PRICE_UTILITY_USD")} placeholder="0.0000" />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-mm">Marketing: ofertas y campañas (US$ por mensaje)</label>
                    <Input id="wa-s-mm" inputMode="decimal" {...bind("MSG_PRICE_MARKETING_USD")} placeholder="0.0000" />
                  </div>
                </div>
              </Block>
            </Panel>
          )}

          {current === "redes" && (
            <Panel title="Facebook e Instagram"
              help="Los mensajes de la página de Facebook (Messenger) y de Instagram entran a Conversaciones junto con WhatsApp, y el mismo bot los contesta. Usan la misma app de Meta y la misma URL del webhook.">
              <Block title="Encender" help="Apagado, lo que llegue de esa red se ignora. El bot contesta solo si el asistente con IA también está encendido.">
                {[
                  ["SOCIAL_MESSENGER_ENABLED", "Recibir mensajes de Facebook Messenger"],
                  ["SOCIAL_MESSENGER_BOT", "El bot contesta en Messenger"],
                  ["SOCIAL_INSTAGRAM_ENABLED", "Recibir mensajes de Instagram"],
                  ["SOCIAL_INSTAGRAM_BOT", "El bot contesta en Instagram"],
                ].map(([k, l]) => {
                  const on = String(values[k]) === "true";
                  return (
                    <div key={k} className="wa-switch-row" style={{ justifyContent: "flex-start" }}>
                      <button type="button" className={`wa-switch ${on ? "is-on" : ""}`} aria-pressed={on} aria-label={l}
                        onClick={() => change(k, on ? "false" : "true")} />
                      <span>{l}</span>
                    </div>
                  );
                })}
              </Block>

              <Block title="Página y cuenta" help="La página de Facebook de la tienda y la cuenta profesional de Instagram ligada a ella.">
                <div className="wa-grid">
                  <div className="wa-field">
                    <label htmlFor="wa-s-fbp">Id de la página de Facebook</label>
                    <Input id="wa-s-fbp" {...bind("SOCIAL_FB_PAGE_ID")} inputMode="numeric" />
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-igid">Id de la cuenta de Instagram</label>
                    <Input id="wa-s-igid" {...bind("SOCIAL_IG_ACCOUNT_ID")} inputMode="numeric" />
                    <span className="wa-hint">«Probar conexión» lo muestra.</span>
                  </div>
                  <div className="wa-field">
                    <label htmlFor="wa-s-appid">Id de la app de Meta</label>
                    <Input id="wa-s-appid" {...bind("SOCIAL_APP_ID")} inputMode="numeric" />
                    <span className="wa-hint">Sirve para no confundir lo que manda el sistema con lo que manda un asesor.</span>
                  </div>
                </div>
                <Secret id="wa-s-ptok" k="SOCIAL_PAGE_TOKEN" label="Token de la página" values={values} secretsSet={secretsSet}
                  onChange={change} onClear={clear}
                  help="Token del usuario del sistema (permanente, con la página asignada) o el token de la página: del primero se saca solo el de la página. Vacío = se usa el token de WhatsApp." />
                <div className="wa-row">
                  <button type="button" className="wa-btn outline" onClick={runSocialCheck} disabled={checkingSocial || dirty}>
                    {checkingSocial ? <Spinner size="sm" /> : "Probar conexión"}
                  </button>
                  {dirty && <span className="wa-hint">Guarda los cambios antes de probar.</span>}
                </div>
                {socialCheck && (
                  <div className={`wa-banner ${socialCheck.ok ? (socialCheck.warning ? "warn" : "ok") : "bad"}`}>
                    {socialCheck.ok
                      ? `Conectado a la página${socialCheck.pageName ? ` «${socialCheck.pageName}»` : ""} (id ${socialCheck.pageId}). ${
                        socialCheck.warning ? socialCheck.warning : socialCheck.instagramId
                          ? `Instagram ligado: id ${socialCheck.instagramId}.` : "Esa página no tiene Instagram ligado."}`
                      : socialCheck.error}
                    {Array.isArray(socialCheck.scopes) && socialCheck.scopes.length > 0 && (
                      <div className="wa-hint" style={{ marginTop: 6 }}>
                        Permisos del token: {socialCheck.scopes.join(", ")}
                      </div>
                    )}
                  </div>
                )}
              </Block>

              <Block title="Pasos en Meta" help="Una sola vez, en developers.facebook.com con la misma app de WhatsApp.">
                <ol className="wa-hint" style={{ paddingLeft: 18, margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                  <li>Agrega los productos «Messenger» e «Instagram» a la app.</li>
                  <li>Conecta la página de Facebook y la cuenta profesional de Instagram (ligada a la página) en el administrador de negocios.</li>
                  <li>
                    Webhooks → objeto <strong>Page</strong>: misma URL y verify token que WhatsApp
                    ({webhookUrl}); suscribe messages, messaging_postbacks, message_echoes, message_deliveries y message_reads.
                  </li>
                  <li>Webhooks → objeto <strong>Instagram</strong>: misma URL; suscribe messages y messaging_postbacks.</li>
                  <li>Suscribe la página a la app (Messenger → Configuración → la página → «Agregar suscripciones»).</li>
                  <li>En Instagram: Configuración → Mensajes → permitir el acceso a mensajes por herramientas conectadas.</li>
                  <li>
                    Permisos de la app: pages_messaging, pages_manage_metadata, instagram_basic e instagram_manage_messages, y Human Agent
                    para contestar hasta 7 días. Para clientes reales Meta tiene que aprobarlos (App Review); mientras tanto solo responde
                    a cuentas con rol en la app.
                  </li>
                </ol>
              </Block>
            </Panel>
          )}

          {current === "respuestas" && (
            <Panel title="Lo que dice el bot" help="Información fija de la tienda que el bot usa para contestar, además de lo que consulta del sistema.">
              <Block title="Información de la tienda" help="Horarios, kioscos, envíos, formas de pago, cambios y devoluciones.">
                <div className="wa-field">
                  <label htmlFor="wa-s-si" className="wa-sr">Información de la tienda</label>
                  <Input id="wa-s-si" type="textarea" rows={8} {...bind("AI_STORE_INFO")}
                    placeholder="Horarios, kioscos y direcciones, costo y tiempos de envío, formas de pago, cambios y devoluciones…" />
                </div>
              </Block>
              <Block title="Formulario de pedido" help="El bot lo manda tal cual cuando el cliente quiere comprar o pregunta qué datos necesitas.">
                <div className="wa-field">
                  <label htmlFor="wa-s-of" className="wa-sr">Formulario de pedido</label>
                  <Input id="wa-s-of" type="textarea" rows={14} {...bind("AI_ORDER_FORM")} />
                </div>
              </Block>
              <Block title="Ventas que crea el bot"
                help="Contra entrega se crea sola en Ventas en línea. Depósito y VisaLink quedan arriba de Ventas en línea hasta que un asesor pone la boleta o la autorización. En modo Prueba todo queda por confirmar.">
                <div className="wa-field" style={{ maxWidth: 320 }}>
                  <label htmlFor="wa-s-ch">Red social de la venta</label>
                  <Input id="wa-s-ch" type="select" {...bind("WA_ORDER_SOCIAL_NETWORK")}>
                    <option value="WHATSAPP">WhatsApp 1</option>
                    <option value="WHATSAPP_2">WhatsApp 2</option>
                  </Input>
                </div>
              </Block>
              <Block title="Temas de la tienda"
                help="Guía de tallas, términos, cuentas para depósito… El bot manda el texto y las fotos cuando le preguntan. Cada tema se guarda con su propio botón.">
                <WaInfoTopics tablesReady={data.tablesReady} bare />
              </Block>
            </Panel>
          )}

          {current === "probar" && (
            <Panel title="Probar el bot"
              help="Usa la configuración guardada. El bot consulta el sistema por su cuenta (catálogo, existencias, fotos, envíos, pedidos); aquí ves qué consultó. No envía nada por WhatsApp.">
              {dirty && <div className="wa-banner warn mb-3">Tienes cambios sin guardar: el bot todavía usa lo guardado antes.</div>}
              <div className="wa-bot-test wa-bot-test-lg">
                {botConversation.length === 0 && <div className="wa-empty">Escribe como si fueras un cliente…</div>}
                {botConversation.map((m, i) => (
                  <div key={i} className={`wa-bubble ${m.role === "user" ? "user" : "bot"} ${m.error ? "skipped" : ""}`}>
                    <span className="who">{m.role === "user" ? "Cliente" : m.error ? "Error" : "Asistente IA"}</span>
                    {m.menu && m.menuKind === "CATALOGO" && <span className="wa-pill">Catálogo de WhatsApp · {m.menu.items?.length} productos</span>}
                    {m.menu && <WaMenuImage spec={m.menu} alt={m.menuSummary} />}
                    <span className="txt">{m.content}</span>
                    {!m.menu && m.catalog && <WaCatalogPreview catalog={m.catalog} disabled={botBusy} onPick={(row) => askBot(catalogPickText(row))} />}
                    {!m.menu && m.photos?.length > 0 && (
                      <div className="wa-photos">
                        {m.photos.map((p, k) => (
                          <a key={`${p.url}-${k}`} href={p.url} target="_blank" rel="noopener noreferrer" title={p.caption}>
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
              <div className="wa-secret mt-3">
                <label htmlFor="wa-s-bt" className="wa-sr">Mensaje de prueba</label>
                <Input id="wa-s-bt" value={botInput} onChange={(e) => setBotInput(e.target.value)} placeholder="¿Tienen cinchos café talla 34?"
                  onKeyDown={(e) => e.key === "Enter" && askBot()} />
                <button type="button" className="wa-btn primary" onClick={askBot} disabled={botBusy}>Enviar</button>
                <button type="button" className="wa-btn" onClick={() => { setBotConversation([]); setBotPrompt(""); }}>Limpiar</button>
              </div>
              <div className="wa-grid mt-3">
                <div className="wa-field">
                  <label htmlFor="wa-s-bp">Simular el historial de un cliente (opcional)</label>
                  <Input id="wa-s-bp" value={botPhone} onChange={(e) => setBotPhone(e.target.value)} placeholder="Celular de un cliente" />
                </div>
              </div>
              {botPrompt && (
                <details className="mt-3">
                  <summary className="wa-hint" style={{ cursor: "pointer" }}>Ver las instrucciones que recibió el modelo</summary>
                  <Input type="textarea" rows={12} readOnly value={botPrompt} className="mt-2 small" />
                </details>
              )}
            </Panel>
          )}

          {current === "etiquetas" && (
            <Panel title="Etiquetas del chat"
              help="Las etiquetas sirven para clasificar las conversaciones y filtrarlas en la bandeja. Las ve y las pone cualquier asesor desde el chat. Al borrar una, se quita de todos los chats.">
              <WaChatLabels />
            </Panel>
          )}

          {current === "anuncios" && (
            <Panel title="Anuncios de Meta"
              help="Cuando un cliente toca «Enviar mensaje» en un anuncio o publicación, el bot sabe de cuál viene. Aquí le dices de qué producto o categoría es cada uno para que conteste directo sobre eso. Cada anuncio se guarda con su propio botón.">
              <WaAds />
            </Panel>
          )}

          {current === "respuestas-rapidas" && (
            <Panel title="Respuestas rápidas"
              help="Mensajes guardados para contestar más rápido. En Conversaciones, el asesor escribe / y el nombre, y el mensaje aparece listo para enviar. Son las mismas para todo el equipo y se guardan una por una.">
              <WaQuickReplies />
            </Panel>
          )}

          {current === "documentos" && (
            <Panel title="Documentos del bot"
              help="Sube un documento con preguntas y respuestas frecuentes, o con habilidades (qué hacer paso a paso en cada situación). El bot lo tiene presente en cada respuesta. Los precios, colores y tallas de productos los sigue tomando del sistema.">
              <WaBotDocuments />
            </Panel>
          )}

          {current === "reglas" && (
            <Panel title="Reglas del bot"
              help="Reglas que crea Marketing sin subir el sistema: qué productos no se ofrecen, cómo se nombran, qué colores se fabrican, qué kioscos cuentan, cuándo pasar a un asesor e instrucciones extra. Se guardan una por una y el bot las usa desde ya.">
              <WaBotRules />
            </Panel>
          )}

          {current === "pruebas" && (
            <Panel title="Pruebas del bot"
              help="Las preguntas en las que el bot ya falló, guardadas. Después de cambiar instrucciones, casos especiales o el modelo, córrelas todas para ver que no se dañó otra respuesta.">
              <WaBotTests dirty={dirty} />
            </Panel>
          )}

          {current !== "probar" && current !== "pruebas" && current !== "documentos" && current !== "respuestas-rapidas" && (
            <div className={`wa-savebar ${dirty ? "is-dirty" : ""}`}>
              <button type="button" className="wa-btn primary" onClick={save} disabled={saving || !dirty || !data.tablesReady}>
                {saving ? <Spinner size="sm" /> : "Guardar cambios"}
              </button>
              <span className="state">{dirty ? "Tienes cambios sin guardar" : "Todo guardado"}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default WaSettingsTab;
