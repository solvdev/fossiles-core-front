import React, { useCallback, useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { deleteWaBotRule, getWaBotRules, previewWaBotRule, saveWaBotRule } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

/** Tipos de regla: qué hace cada uno y qué campos pide. */
const KINDS = [
  {
    k: "NO_OFRECER", t: "No ofrecer", d: "Los productos que cumplan todas las condiciones nunca salen en las respuestas del bot.",
    conditions: true,
  },
  {
    k: "MARCA", t: "Marca de terceros", d: "No se ofrecen productos con la marca en el nombre, y la marca se quita del nombre en ventas y textos.",
    value: { label: "Marcas", placeholder: "NAUTICA, CALVIN KLEIN", hint: "Separadas por coma. Palabra completa, sin importar mayúsculas." },
  },
  {
    k: "QUITAR_PALABRA", t: "Quitar palabra del nombre", d: "El producto sí se ofrece, pero el cliente ve el nombre sin esa palabra.",
    value: { label: "Palabras", placeholder: "PROMO, OUTLET", hint: "Separadas por coma." },
  },
  {
    k: "NO_ES_MARCA", t: "Palabra que no es marca",
    d: "El sistema quita solo las marcas que vienen en el stock de Entrecueros; estas palabras de ese stock no se quitan.",
    value: { label: "Palabras", placeholder: "NUEVO, VIEJO", hint: "Separadas por coma." },
  },
  {
    k: "COLORES", t: "Colores que se fabrican", d: "Para los productos que cumplan las condiciones, el bot ofrece estos colores en vez de los de la receta de cuero. Gana la primera por prioridad.",
    conditions: true, priority: true,
    value: { label: "Colores", placeholder: "Negro, Café, Gena", hint: "Separados por coma. Combinados con diagonal: Negro/Café." },
  },
  {
    k: "UBICACION_NO_CUENTA", t: "Ubicación que no cuenta", d: "Su stock no cuenta para «hay en kiosco» ni para decir dónde hay.",
    value: { label: "Códigos de ubicación", placeholder: "TST, ETRC", hint: "Separados por coma." },
  },
  {
    k: "PASAR_ASESORA", t: "Pasar a asesora", d: "Si el cliente escribe alguna de estas palabras, el chat pasa a una asesora sin preguntarle a la IA.",
    keywords: { label: "Palabras del cliente", placeholder: "mayorista, por docena", hint: "Separadas por coma. Sin importar tildes ni mayúsculas." },
    value: { label: "Mensaje al cliente (opcional)", placeholder: "Te paso con una asesora para darte el precio por mayor 😊", textarea: true, raw: true },
  },
  {
    k: "INSTRUCCION", t: "Instrucción al bot", d: "Texto que se le agrega a las instrucciones del bot. Con palabras clave, solo cuando el cliente las menciona.",
    value: { label: "Instrucción", placeholder: "Si preguntan por envío a Petén, di que tarda de 3 a 5 días hábiles.", textarea: true, raw: true },
    keywords: { label: "Palabras clave (opcional)", placeholder: "Petén, Flores", hint: "Vacío = siempre va en las instrucciones." },
  },
];
const KIND = Object.fromEntries(KINDS.map((x) => [x.k, x]));

const FIELD_LABEL = {
  CODIGO: "Código",
  NOMBRE: "Nombre",
  CATEGORIA: "Categoría",
  CINCHO: "Es cincho",
  TIPO_CINCHO: "Tipo de cincho",
  PUBLICO: "Para quién",
  COLOR: "Se fabrica en el color",
  PRECIO: "Precio (Q)",
  ENTRECUEROS: "Entrecueros",
  SIN_VENTAS_DIAS: "Sin ventas",
};
const OP_LABEL = {
  EMPIEZA: "empieza con",
  ES: "es",
  CONTIENE: "contiene",
  MENOR: "menor que",
  MAYOR: "mayor que",
  SIN_MOVIMIENTO_DIAS: "solo de ahí, sin movimiento en (días)",
};
const opLabel = (field, op) => (field === "SIN_VENTAS_DIAS" ? "en los últimos (días)" : OP_LABEL[op] || op);

/** Valores fijos: lista para elegir. El resto se escribe (varios separados por coma). */
const FIXED_VALUES = {
  CINCHO: [["SI", "Sí"], ["NO", "No"]],
  "ENTRECUEROS:ES": [["SI", "Habilitado en Entrecueros"], ["NO", "No habilitado"]],
  TIPO_CINCHO: [["REVERSIBLE", "Reversible"], ["CASUAL", "Casual"]],
};
const SUGGESTIONS = { PUBLICO: ["CABALLERO", "DAMA", "UNISEX", "NIÑO", "NIÑA"] };

const blank = (kind) => ({
  id: null,
  kind,
  name: "",
  conditions: KIND[kind].conditions ? [{ field: "CODIGO", op: "EMPIEZA", value: "" }] : [],
  value: "",
  keywords: "",
  priority: 100,
  active: true,
  note: "",
});

const money = (v) => (v == null ? "" : `Q ${Number(v).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

function summary(rule) {
  const info = KIND[rule.kind];
  const parts = [];
  if (info?.conditions && rule.conditions?.length) {
    parts.push(rule.conditions.map((c) => `${FIELD_LABEL[c.field] || c.field} ${opLabel(c.field, c.op)} ${c.value}`).join(" y "));
  }
  if (rule.kind === "COLORES" && rule.value) parts.push(`→ ${rule.value}`);
  else if (rule.kind === "PASAR_ASESORA") parts.push(`si dice: ${rule.keywords || ""}`);
  else if (rule.kind === "INSTRUCCION") parts.push(`${rule.keywords ? `[${rule.keywords}] ` : ""}${rule.value || ""}`);
  else if (!info?.conditions && rule.value) parts.push(rule.value);
  return parts.join(" ");
}

function ConditionRow({ c, fields, categories, onChange, onRemove, idx }) {
  const ops = fields[c.field] || [];
  const fixed = FIXED_VALUES[`${c.field}:${c.op}`] || FIXED_VALUES[c.field];
  const list = c.field === "CATEGORIA" ? categories : SUGGESTIONS[c.field];
  const id = `wa-br-c${idx}`;
  return (
    <div className="wa-br-cond">
      <Input type="select" aria-label="Campo" value={c.field}
        onChange={(e) => {
          const field = e.target.value;
          const op = (fields[field] || [])[0] || "ES";
          const fx = FIXED_VALUES[`${field}:${op}`] || FIXED_VALUES[field];
          onChange({ field, op, value: fx ? fx[0][0] : "" });
        }}>
        {Object.keys(fields).map((f) => <option key={f} value={f}>{FIELD_LABEL[f] || f}</option>)}
      </Input>
      <Input type="select" aria-label="Operador" value={c.op}
        onChange={(e) => {
          const op = e.target.value;
          const fx = FIXED_VALUES[`${c.field}:${op}`] || FIXED_VALUES[c.field];
          onChange({ ...c, op, value: fx ? fx[0][0] : op === "SIN_MOVIMIENTO_DIAS" ? "365" : "" });
        }}>
        {ops.map((o) => <option key={o} value={o}>{opLabel(c.field, o)}</option>)}
      </Input>
      {fixed ? (
        <Input type="select" aria-label="Valor" value={c.value} onChange={(e) => onChange({ ...c, value: e.target.value })}>
          {fixed.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Input>
      ) : (
        <>
          <Input aria-label="Valor" value={c.value} list={list ? `${id}-l` : undefined}
            inputMode={["PRECIO", "SIN_VENTAS_DIAS"].includes(c.field) || c.op === "SIN_MOVIMIENTO_DIAS" ? "decimal" : undefined}
            placeholder={["PRECIO", "SIN_VENTAS_DIAS"].includes(c.field) ? "Número" : "Varios: separa con coma"}
            onChange={(e) => onChange({ ...c, value: e.target.value })} />
          {list && <datalist id={`${id}-l`}>{list.map((v) => <option key={v} value={v} />)}</datalist>}
        </>
      )}
      <button type="button" className="wa-link danger" onClick={onRemove} aria-label="Quitar condición">Quitar</button>
    </div>
  );
}

function Preview({ data }) {
  if (!data) return null;
  if (data.message && !data.products) return <div className="wa-banner">{data.message}</div>;
  if (data.locations) {
    return (
      <div className="wa-banner">
        {data.locations.length ? `Ubicaciones: ${data.locations.map((l) => `${l.code} (${l.name})`).join(", ")}.` : "Ninguna ubicación con esos códigos."}
        {data.unknown?.length > 0 && <div className="wa-error">No existen: {data.unknown.join(", ")}</div>}
      </div>
    );
  }
  if (data.sample !== undefined) {
    return (
      <div className={`wa-banner ${data.matches ? "ok" : ""}`}>
        {data.matches ? "Este mensaje SÍ activa la regla." : "Este mensaje no activa la regla."}
      </div>
    );
  }
  const verb = { NO_OFRECER: "dejaría de ofrecer", MARCA: "dejaría de ofrecer", QUITAR_PALABRA: "cambia el nombre de", COLORES: "aplica a" }[data.kind] || "toca";
  return (
    <div className="wa-subcard" style={{ gap: 8 }}>
      <div><strong>El bot {verb} {data.count} producto{data.count === 1 ? "" : "s"}</strong>
        <span className="wa-hint"> · hoy ofrece {data.offeredNow}</span></div>
      {data.products?.length > 0 && (
        <div className="wa-table-wrap" style={{ maxHeight: 280, overflowY: "auto" }}>
          <table className="wa-table">
            <thead><tr><th>Código</th><th>Nombre</th>{data.kind === "QUITAR_PALABRA" && <th>Lo que ve el cliente</th>}<th>Categoría</th><th className="num">Precio</th></tr></thead>
            <tbody>
              {data.products.map((p) => (
                <tr key={p.code}>
                  <td>{p.code}</td><td>{p.name}</td>{data.kind === "QUITAR_PALABRA" && <td>{p.new_name}</td>}
                  <td className="sub">{p.category}</td><td className="num">{money(p.sale_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.count > data.products.length && <div className="wa-hint">… y {data.count - data.products.length} más.</div>}
        </div>
      )}
    </div>
  );
}

function RuleEditor({ initial, meta, onSaved, onCancel }) {
  const [rule, setRule] = useState(initial);
  const [preview, setPreview] = useState(null);
  const [sample, setSample] = useState("");
  const [busy, setBusy] = useState(false);
  const info = KIND[rule.kind];
  const set = (field, value) => {
    setRule((r) => ({ ...r, [field]: value }));
    setPreview(null);
  };
  const payload = () => ({
    id: rule.id, kind: rule.kind, name: rule.name, conditions: rule.conditions, value: rule.value, keywords: rule.keywords,
    priority: Number(rule.priority) || 100, active: rule.active, note: rule.note,
  });

  const runPreview = async () => {
    setBusy(true);
    try {
      setPreview(await previewWaBotRule({ ...payload(), name: rule.name || "Vista previa", sample }));
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      await saveWaBotRule(payload());
      showSuccess("Regla guardada. El bot la usa desde ya.");
      onSaved();
    } catch (e) {
      showError(e.message);
      setBusy(false);
    }
  };

  const field = (spec, key) => spec && (
    <div className="wa-field">
      <label htmlFor={`wa-br-${key}`}>{spec.label}</label>
      <Input id={`wa-br-${key}`} type={spec.textarea ? "textarea" : "text"} rows={spec.textarea ? 3 : undefined}
        value={rule[key] || ""} placeholder={spec.placeholder} maxLength={key === "keywords" ? 500 : 2000}
        onChange={(e) => set(key, e.target.value)} />
      {spec.hint && <span className="wa-hint">{spec.hint}</span>}
      {key === "value" && rule.kind === "UBICACION_NO_CUENTA" && (
        <span className="wa-hint">Kioscos: {meta.locations.map((l) => l.code).join(", ")}</span>
      )}
    </div>
  );

  const canTestText = rule.kind === "PASAR_ASESORA" || (rule.kind === "INSTRUCCION" && rule.keywords);
  return (
    <div className="wa-subcard">
      <div className="wa-switch-row">
        <div>
          <span className="wa-pill info">{info.t}</span>
          <div className="wa-hint" style={{ marginTop: 6 }}>{info.d}</div>
        </div>
        <button type="button" className={`wa-switch ${rule.active ? "is-on" : ""}`} aria-pressed={rule.active}
          aria-label="Regla activa" onClick={() => set("active", !rule.active)} />
      </div>
      <div className="wa-grid">
        <div className="wa-field">
          <label htmlFor="wa-br-name">Nombre de la regla</label>
          <Input id="wa-br-name" value={rule.name} maxLength={120} placeholder="Ej. Llaveros no van en línea"
            onChange={(e) => set("name", e.target.value)} />
        </div>
        {info.priority && (
          <div className="wa-field">
            <label htmlFor="wa-br-pr">Prioridad</label>
            <Input id="wa-br-pr" type="number" min={0} max={999} value={rule.priority} onChange={(e) => set("priority", e.target.value)} />
            <span className="wa-hint">Número menor gana si un producto cumple dos reglas de colores.</span>
          </div>
        )}
      </div>

      {info.conditions && (
        <div className="wa-field">
          <span className="wa-label">Productos que cumplen todo esto</span>
          {rule.conditions.map((c, i) => (
            <ConditionRow key={i} idx={i} c={c} fields={meta.fields} categories={meta.categories}
              onChange={(nc) => set("conditions", rule.conditions.map((x, j) => (j === i ? nc : x)))}
              onRemove={() => set("conditions", rule.conditions.filter((_, j) => j !== i))} />
          ))}
          {rule.conditions.length < 8 && (
            <div>
              <button type="button" className="wa-btn sm"
                onClick={() => set("conditions", [...rule.conditions, { field: "NOMBRE", op: "CONTIENE", value: "" }])}>
                + Condición
              </button>
            </div>
          )}
        </div>
      )}
      {field(info.keywords, "keywords")}
      {field(info.value, "value")}
      <div className="wa-field">
        <label htmlFor="wa-br-note">Nota (por qué existe)</label>
        <Input id="wa-br-note" value={rule.note || ""} maxLength={500} onChange={(e) => set("note", e.target.value)} />
      </div>

      {canTestText && (
        <div className="wa-field">
          <label htmlFor="wa-br-sample">Probar con un mensaje del cliente</label>
          <Input id="wa-br-sample" value={sample} placeholder="Hola, ¿venden por docena?" onChange={(e) => { setSample(e.target.value); setPreview(null); }} />
        </div>
      )}
      <Preview data={preview} />

      <div className="wa-row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="wa-btn" onClick={onCancel} disabled={busy}>Cancelar</button>
        {rule.kind !== "INSTRUCCION" || rule.keywords ? (
          <button type="button" className="wa-btn outline" onClick={runPreview} disabled={busy || (canTestText && !sample.trim())}>
            {busy ? <Spinner size="sm" /> : "Ver qué toca"}
          </button>
        ) : null}
        <button type="button" className="wa-btn primary" onClick={save} disabled={busy}>Guardar regla</button>
      </div>
    </div>
  );
}

/** Configuración > Reglas del bot: qué ofrece, cómo nombra los productos, colores, kioscos, asesora e instrucciones. */
export default function WaBotRules() {
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(null);
  const [picking, setPicking] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await getWaBotRules());
    } catch (e) {
      showError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = async (rule) => {
    setBusyId(rule.id);
    try {
      await saveWaBotRule({ ...rule, active: !rule.active });
      await load();
    } catch (e) {
      showError(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (rule) => {
    if (!window.confirm(`¿Borrar la regla «${rule.name}»? El bot deja de aplicarla en un momento.`)) return;
    setBusyId(rule.id);
    try {
      await deleteWaBotRule(rule.id);
      await load();
    } catch (e) {
      showError(e.message);
    } finally {
      setBusyId(null);
    }
  };

  if (!data) return <div className="wa-empty"><Spinner size="sm" /> Cargando reglas…</div>;

  const meta = { fields: data.fields || {}, categories: data.categories || [], locations: data.locations || [] };
  const done = () => {
    setEditing(null);
    load();
  };

  return (
    <div className="wa-br">
      {!data.ready && <div className="wa-banner warn">Falta correr el script 01 de WhatsApp (tabla wa_bot_rule): se usan las reglas de fábrica.</div>}
      <div className="wa-banner">
        Hoy el bot puede ofrecer <strong>{data.offered}</strong> productos. Las reglas solo recortan lo que el bot ve de venta en línea:
        nunca le dan códigos, costos, existencias de bodega ni datos internos, y eso no se puede cambiar con una regla.
        Una instrucción mal escrita sí puede hacer que el bot diga algo falso: revísala antes de guardar.
      </div>

      {editing ? (
        <RuleEditor key={editing.id || editing.kind} initial={editing} meta={meta} onSaved={done} onCancel={() => setEditing(null)} />
      ) : picking ? (
        <div className="wa-subcard">
          <span className="wa-label">¿Qué tipo de regla?</span>
          <div className="wa-options">
            {KINDS.map((x) => (
              <button key={x.k} type="button" className="wa-option" onClick={() => { setPicking(false); setEditing(blank(x.k)); }}>
                <span className="t">{x.t}</span>
                <span className="d">{x.d}</span>
              </button>
            ))}
          </div>
          <div><button type="button" className="wa-btn" onClick={() => setPicking(false)}>Cancelar</button></div>
        </div>
      ) : (
        <div><button type="button" className="wa-btn primary" onClick={() => setPicking(true)}>+ Nueva regla</button></div>
      )}

      {KINDS.map((x) => {
        const rules = (data.rules || []).filter((r) => r.kind === x.k);
        if (!rules.length) return null;
        return (
          <div key={x.k} className="wa-field">
            <span className="wa-label">{x.t}</span>
            <div className="wa-table-wrap">
              <table className="wa-table">
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.id} style={r.active ? undefined : { opacity: 0.55 }}>
                      <td style={{ width: 60 }}>
                        <button type="button" className={`wa-switch ${r.active ? "is-on" : ""}`} aria-pressed={r.active}
                          aria-label={`Activa: ${r.name}`} disabled={busyId === r.id} onClick={() => toggle(r)} />
                      </td>
                      <td>
                        <strong>{r.name}</strong> {r.system_key && <span className="wa-pill">de fábrica</span>}
                        <div className="sub wa-body-cell">{summary(r)}</div>
                        {r.note && <div className="sub">{r.note}</div>}
                        {(r.updated_by_name || r.created_by_name) && (
                          <div className="sub">Último cambio: {r.updated_by_name || r.created_by_name}</div>
                        )}
                      </td>
                      <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                        <button type="button" className="wa-link" onClick={() => { setPicking(false); setEditing({ ...r, conditions: r.conditions || [] }); }}>
                          Editar
                        </button>
                        {" · "}
                        <button type="button" className="wa-link danger" disabled={busyId === r.id} onClick={() => remove(r)}>Borrar</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
