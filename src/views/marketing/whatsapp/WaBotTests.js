import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { deleteWaBotTest, getWaBotTests, resetWaBotTests, runWaBotTest, saveWaBotTest } from "services/whatsappService";
import { showError, showSuccess } from "utils/notificationHelper";

const CHOICES = [
  ["", "Da igual"],
  ["SI", "Sí"],
  ["NO", "No"],
];

const EMPTY = { id: "", title: "", messages: "", expect: "", handoff: "", photos: "", forbidden: "" };

const toForm = (t) => ({
  id: t.id,
  title: t.title || "",
  messages: (t.messages || []).join("\n"),
  expect: t.expect || "",
  handoff: t.handoff || "",
  photos: t.photos || "",
  forbidden: (t.forbidden || []).join("\n"),
});

function Choice({ label, value, onChange }) {
  return (
    <div className="wa-field">
      <span className="wa-label">{label}</span>
      <div className="wa-seg sm" role="radiogroup" aria-label={label}>
        {CHOICES.map(([k, l]) => (
          <button key={k || "any"} type="button" role="radio" aria-checked={value === k} className={value === k ? "is-on" : ""}
            onClick={() => onChange(k)}>{l}</button>
        ))}
      </div>
    </div>
  );
}

function Result({ run }) {
  if (!run) return <span className="wa-pill">Sin correr</span>;
  return run.pass ? <span className="wa-pill ok">Pasa</span> : <span className="wa-pill bad">Falla</span>;
}

/**
 * Pruebas del bot: preguntas difíciles guardadas que se vuelven a correr contra la configuración guardada.
 * Cada respuesta se revisa con reglas fijas (markdown, bodega, prometer fotos, largo) y, si la prueba dice qué
 * se espera, con la misma IA. No envía nada por WhatsApp; sí gasta llamadas a la IA (2 o 3 por prueba).
 */
function WaBotTests({ dirty }) {
  const [tests, setTests] = useState(null);
  const [suggested, setSuggested] = useState(false);
  const [running, setRunning] = useState(null); // id que corre ahora
  const [batch, setBatch] = useState(null); // {done, total}
  const [open, setOpen] = useState(null); // id con el detalle abierto
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const apply = (data) => {
    setTests(data?.tests || []);
    setSuggested(Boolean(data?.suggested));
  };

  useEffect(() => {
    let alive = true;
    getWaBotTests()
      .then((data) => {
        if (alive) apply(data);
      })
      .catch((e) => showError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  const runOne = async (id) => {
    setRunning(id);
    try {
      const result = await runWaBotTest(id);
      setTests((list) => (list || []).map((t) => (t.id === id ? { ...t, lastRun: result } : t)));
      setSuggested(false);
      return result;
    } catch (e) {
      showError(e.message);
      return null;
    } finally {
      setRunning(null);
    }
  };

  const runAll = async () => {
    const ids = (tests || []).map((t) => t.id);
    let failed = 0;
    setBatch({ done: 0, total: ids.length });
    for (let i = 0; i < ids.length; i += 1) {
      // Una por una: cada prueba tarda unos segundos y así se ve el avance.
      const r = await runOne(ids[i]);
      if (!r || !r.pass) failed += 1;
      setBatch({ done: i + 1, total: ids.length });
    }
    setBatch(null);
    if (failed === 0) showSuccess(`Las ${ids.length} pruebas pasan.`);
    else showError(`${failed} de ${ids.length} pruebas fallan. Abre cada una para ver por qué.`);
  };

  const save = async () => {
    setSaving(true);
    try {
      const data = await saveWaBotTest({
        ...form,
        messages: form.messages.split("\n").map((s) => s.trim()).filter(Boolean),
        forbidden: form.forbidden.split("\n").map((s) => s.trim()).filter(Boolean),
      });
      apply(data);
      setForm(null);
      showSuccess("Prueba guardada.");
    } catch (e) {
      showError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (t) => {
    if (!window.confirm(`¿Borrar la prueba «${t.title}»?`)) return;
    try {
      apply(await deleteWaBotTest(t.id));
    } catch (e) {
      showError(e.message);
    }
  };

  const restore = async () => {
    if (!window.confirm("¿Volver a las pruebas sugeridas? Se borran las que agregaste o cambiaste.")) return;
    try {
      apply(await resetWaBotTests());
    } catch (e) {
      showError(e.message);
    }
  };

  if (!tests) return <div className="text-center p-4"><Spinner size="sm" /> Cargando pruebas…</div>;

  const ran = tests.filter((t) => t.lastRun);
  const passed = ran.filter((t) => t.lastRun.pass).length;
  const busy = Boolean(running || batch);

  return (
    <div className="wa-tests">
      {dirty && <div className="wa-banner warn mb-3">Tienes cambios sin guardar: las pruebas usan lo guardado antes.</div>}
      {suggested && (
        <div className="wa-banner info mb-3">Estas son pruebas sugeridas con las preguntas en las que el bot ya falló. Se guardan al correrlas o editarlas.</div>
      )}

      <div className="wa-tests-bar">
        <button type="button" className="wa-btn primary" onClick={runAll} disabled={busy || tests.length === 0}>
          {batch ? <><Spinner size="sm" /> Corriendo {batch.done} de {batch.total}…</> : "Correr todas"}
        </button>
        <button type="button" className="wa-btn outline" onClick={() => setForm({ ...EMPTY })} disabled={busy}>Nueva prueba</button>
        {ran.length > 0 && (
          <span className={`wa-pill ${passed === ran.length ? "ok" : "bad"}`}>{passed} de {ran.length} pasan</span>
        )}
        <span className="wa-hint">Cada prueba usa 2 o 3 llamadas a la IA. No envía nada por WhatsApp.</span>
      </div>

      {form && (
        <div className="wa-card wa-test-form">
          <div className="wa-grid">
            <div className="wa-field">
              <label htmlFor="wa-t-title">Nombre</label>
              <Input id="wa-t-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Precio por mayor" />
            </div>
            <div className="wa-field">
              <label htmlFor="wa-t-msgs">Mensajes del cliente (uno por línea, en orden)</label>
              <Input id="wa-t-msgs" type="textarea" rows={3} value={form.messages}
                onChange={(e) => setForm({ ...form, messages: e.target.value })} placeholder={"muéstrame cinchos de caballero\ny en café?"} />
            </div>
          </div>
          <div className="wa-field mt-2">
            <label htmlFor="wa-t-exp">Qué debe hacer el bot</label>
            <Input id="wa-t-exp" type="textarea" rows={2} value={form.expect} onChange={(e) => setForm({ ...form, expect: e.target.value })}
              placeholder="Contesta amable que un asesor le arma el precio por mayor. No dice que no lo puede compartir." />
            <span className="wa-hint">Lo revisa la IA con estas palabras. Déjalo vacío si solo quieres las revisiones de abajo.</span>
          </div>
          <div className="wa-grid three mt-2">
            <Choice label="¿Pasa a asesor?" value={form.handoff} onChange={(v) => setForm({ ...form, handoff: v })} />
            <Choice label="¿Manda fotos?" value={form.photos} onChange={(v) => setForm({ ...form, photos: v })} />
            <div className="wa-field">
              <label htmlFor="wa-t-forb">Frases que NO debe decir (una por línea)</label>
              <Input id="wa-t-forb" type="textarea" rows={2} value={form.forbidden}
                onChange={(e) => setForm({ ...form, forbidden: e.target.value })} placeholder="no la puedo compartir" />
            </div>
          </div>
          <div className="wa-tests-bar mt-3">
            <button type="button" className="wa-btn primary" onClick={save} disabled={saving || !form.messages.trim()}>
              {saving ? <Spinner size="sm" /> : "Guardar prueba"}
            </button>
            <button type="button" className="wa-btn" onClick={() => setForm(null)}>Cancelar</button>
          </div>
        </div>
      )}

      <ul className="wa-tests-list">
        {tests.map((t) => {
          const run = t.lastRun;
          const isOpen = open === t.id;
          return (
            <li key={t.id} className={`wa-test ${run ? (run.pass ? "is-pass" : "is-fail") : ""}`}>
              <div className="wa-test-head">
                <button type="button" className="wa-test-title" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : t.id)}>
                  <Result run={run} />
                  <span className="t">{t.title}</span>
                  <span className="q">«{(t.messages || []).join(" → ")}»</span>
                </button>
                <div className="wa-test-actions">
                  <button type="button" className="wa-btn sm" onClick={() => runOne(t.id)} disabled={busy}>
                    {running === t.id ? <Spinner size="sm" /> : "Correr"}
                  </button>
                  <button type="button" className="wa-btn sm" onClick={() => setForm(toForm(t))} disabled={busy}>Editar</button>
                  <button type="button" className="wa-btn sm danger" onClick={() => remove(t)} disabled={busy}>Borrar</button>
                </div>
              </div>
              {run && !run.pass && !isOpen && <div className="wa-test-why">{run.problems[0]}</div>}
              {isOpen && (
                <div className="wa-test-body">
                  {t.expect && <p className="wa-hint mb-2">Se espera: {t.expect}</p>}
                  {!run && <p className="wa-hint">Todavía no se ha corrido.</p>}
                  {run && (
                    <>
                      {run.problems.length > 0 && (
                        <ul className="wa-test-problems">
                          {run.problems.map((p) => <li key={p}>{p}</li>)}
                        </ul>
                      )}
                      {run.pass && run.verdict?.reason && <p className="wa-hint">Revisión: {run.verdict.reason}</p>}
                      <div className="wa-test-chat">
                        {run.turns.map((turn, i) => (
                          <div key={`${i}-${turn.client}`}>
                            <div className="wa-test-msg in">{turn.client}</div>
                            <div className="wa-test-msg out">{turn.reply || "(sin texto)"}</div>
                            <div className="wa-test-meta">
                              {turn.photos > 0 && <span className="wa-pill info">{turn.photos} fotos</span>}
                              {turn.catalog && <span className="wa-pill info">Catálogo de WhatsApp</span>}
                              {turn.handoff && <span className="wa-pill warn">Pasó a asesor</span>}
                              {turn.tools.length > 0 && <span className="wa-hint">Consultó: {turn.tools.join(", ")}</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="wa-hint mt-2">Corrida: {String(run.at || "").replace("T", " ")}</p>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-3">
        <button type="button" className="wa-link" onClick={restore} disabled={busy}>Volver a las pruebas sugeridas</button>
      </div>
    </div>
  );
}

export default WaBotTests;
