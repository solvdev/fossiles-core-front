import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { getWaDemographics } from "services/whatsappService";

const num = (v) => Number(v || 0).toLocaleString("es-GT");
const q = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ratio = (part, whole) => (Number(whole) > 0 ? (Number(part || 0) * 100) / Number(whole) : 0);
const pct = (part, whole) => {
  if (!(Number(whole) > 0)) return "—";
  const r = ratio(part, whole);
  return `${r > 0 && r < 10 ? r.toFixed(1) : Math.round(r)} %`;
};
const plural = (n, one, many) => `${num(n)} ${Number(n) === 1 ? one : many}`;
/** «2026-12-14» → «14/12/2026», sin pasar por Date para no correr la fecha por la zona horaria. */
const date = (v) => String(v || "").slice(0, 10).split("-").reverse().join("/");

const GENDER = { MUJER: "Mujeres", HOMBRE: "Hombres" };
const AGE = { U18: "Menos de 18 años", "55+": "55 años o más" };
const ageLabel = (key) => AGE[key] || `${key} años`;

const MEASURES = [
  { key: "people", label: "Personas" },
  { key: "sales", label: "Ventas" },
  { key: "amount", label: "Monto" },
];

/** Con menos de 10 personas no se muestran porcentajes; con menos de 30 salen con aviso y sin conclusión. */
const TINY = 10;
const SMALL = 30;
const levelOf = (people) => {
  const n = Number(people || 0);
  if (n < TINY) return "tiny";
  return n < SMALL ? "small" : "ok";
};

const total = (rows, measure) => rows.reduce((a, r) => a + Number(r[measure] || 0), 0);

/**
 * El segmento que más compra, o null si la muestra es chica o la ventaja sobre el segundo puede ser casualidad
 * (95 % de confianza, contando personas: 23 contra 19 no alcanza, 60 contra 36 sí).
 */
const leader = (rows, measure, people) => {
  if (levelOf(people) !== "ok") return null;
  const [first, second] = [...rows].sort((a, b) => Number(b[measure]) - Number(a[measure]));
  if (!first) return null;
  const lead = Number(first.people) - Number(second ? second.people : 0);
  const both = Number(first.people) + Number(second ? second.people : 0);
  return lead > 0 && lead * lead > 3.84 * both ? first : null;
};

/** Barras de una dimensión (sexo o edad). */
function Segments({ title, rows, labelOf, measure, people, empty }) {
  const level = levelOf(people);
  const whole = total(rows, measure);
  const format = measure === "amount" ? q : num;
  return (
    <div className="wa-res-list">
      <div className="wa-res-list-title">{title} · {plural(people, "persona con el dato", "personas con el dato")}</div>
      {rows.length === 0 && <div className="wa-hint">{empty}</div>}
      {rows.map((r) => (
        <div className="wa-res-list-row" key={labelOf(r)}>
          <div className="top">
            <span>{labelOf(r)}</span>
            <b>{level === "tiny" ? format(r[measure]) : pct(r[measure], whole)}</b>
          </div>
          <div className="wa-res-bar" aria-hidden="true">
            <span className={level === "ok" ? "ok" : "ok soft"} style={{ width: `${ratio(r[measure], whole)}%` }} />
          </div>
          <div className="sub">
            {plural(r.people, "persona", "personas")} · {plural(r.sales, "venta", "ventas")} · {q(r.amount)} · promedio por venta{" "}
            {Number(r.sales) > 0 ? q(Number(r.amount) / Number(r.sales)) : "—"}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Cuántas ventas traen el dato: es lo que dice qué tan confiables son los porcentajes. */
function Coverage({ label, value, whole, note }) {
  return (
    <div>
      <div className="k">{label}</div>
      <div className="v">{pct(value, whole)}</div>
      <div className="wa-res-bar" aria-hidden="true"><span className="read" style={{ width: `${ratio(value, whole)}%` }} /></div>
      <div className="s">{note || `${num(value)} de ${plural(whole, "venta", "ventas")}`}</div>
    </div>
  );
}

/**
 * Quién compra en los kioscos: sexo y edad, en personas, ventas o monto. Cuenta desde el día en que el remarketing llegó
 * a todos los kioscos (Configuración), aunque el periodo elegido empiece antes.
 */
function WaBuyersProfile({ from, to, includeTest }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [measure, setMeasure] = useState("people");
  const [kioskId, setKioskId] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!from || !to) return undefined;
    let alive = true;
    setLoading(true);
    setError("");
    getWaDemographics({ from, to, kioskId, includeTest: includeTest ? "true" : undefined })
      .then((result) => { if (alive) setData(result); })
      .catch((err) => { if (alive) setError(err.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [from, to, includeTest, kioskId, attempt]);

  if (error) {
    return (
      <div className="wa-banner bad" role="alert">
        {error}{" "}
        <button type="button" className="wa-chip" onClick={() => setAttempt((n) => n + 1)}>Reintentar</button>
      </div>
    );
  }
  if (!data) {
    return <div className="wa-card wa-empty" role="status"><Spinner size="sm" /> Cargando el perfil de compradores…</div>;
  }
  if (data.tablesReady === false) return null;
  if (data.beforeCutoff) {
    return (
      <div className="wa-banner info">
        Este bloque cuenta desde el {date(data.cutoff)}, cuando el remarketing llegó a todos los kioscos. Elige un periodo
        que incluya ese día o uno posterior.
      </div>
    );
  }

  const cov = data.coverage || {};
  const gender = data.gender || [];
  const age = data.age || [];
  const cross = data.cross || [];
  const kiosks = data.kiosks || [];
  const missingKiosk = kioskId && !kiosks.some((k) => String(k.id) === kioskId);

  const topGender = leader(gender, measure, cov.people_gender);
  const topAge = leader(age, measure, cov.people_age);
  const fewGender = levelOf(cov.people_gender) !== "ok";
  const fewAge = levelOf(cov.people_age) !== "ok";
  let few = null;
  if (fewGender && fewAge) few = "de sexo y edad";
  else if (fewGender) few = "de sexo";
  else if (fewAge) few = "de edad";

  const crossAges = age.filter((a) => cross.some((c) => c.age === a.age));
  const crossTotal = total(cross, measure);
  const crossCell = (ageKey, genderKey) => {
    const cell = cross.find((c) => c.age === ageKey && c.gender === genderKey);
    const value = cell ? cell[measure] : 0;
    return (
      <td className="num" key={genderKey}>
        <b>{measure === "amount" ? q(value) : num(value)}</b>
        {levelOf(cov.people_both) !== "tiny" && <div className="sub">{pct(value, crossTotal)}</div>}
      </td>
    );
  };

  return (
    <div className={`wa-card flush wa-res-demo wa-res-body ${loading ? "is-loading" : ""}`} aria-busy={loading}>
      <div className="wa-card-head">
        <div>
          <div className="wa-card-title">Sexo y edad de los compradores</div>
          <div className="wa-hint">
            Del {date(data.from)} al {date(data.to)}.
            {data.clipped && ` No cuenta ventas de antes del ${date(data.cutoff)}, cuando el remarketing llegó a todos los kioscos.`}
          </div>
        </div>
        <div className="wa-res-demo-controls">
          <div className="wa-chips" role="group" aria-label="Medir por">
            {MEASURES.map((m) => (
              <button key={m.key} type="button" className={`wa-chip round ${measure === m.key ? "is-on" : ""}`}
                aria-pressed={measure === m.key} onClick={() => setMeasure(m.key)}>
                {m.label}
              </button>
            ))}
          </div>
          <Input type="select" aria-label="Kiosco" value={kioskId} onChange={(e) => setKioskId(e.target.value)}>
            <option value="">Todos los kioscos</option>
            {missingKiosk && <option value={kioskId}>Kiosco elegido (sin ventas)</option>}
            {kiosks.map((k) => <option key={k.id} value={String(k.id)}>{k.name}</option>)}
          </Input>
        </div>
      </div>

      {Number(cov.sales) === 0 ? (
        <div className="wa-res-note">No hubo ventas de kiosco en estas fechas.</div>
      ) : (
        <>
          {(topGender || topAge) && (
            <div className="wa-banner ok">
              {topGender && <span>Compran más: <b>{GENDER[topGender.gender]}</b> ({pct(topGender[measure], total(gender, measure))}). </span>}
              {topAge && <span>Edad que más compra: <b>{ageLabel(topAge.age)}</b> ({pct(topAge[measure], total(age, measure))}).</span>}
            </div>
          )}

          {!topGender && !fewGender && (
            <div className="wa-banner info">
              Todavía no hay una diferencia clara entre mujeres y hombres: con {num(cov.people_gender)} personas puede ser casualidad.
            </div>
          )}

          <div className="wa-res-stats">
            <div>
              <div className="k">Ventas de kiosco</div>
              <div className="v">{num(cov.sales)}</div>
              <div className="s">
                {q(cov.amount)}
                {Number(cov.exchange_excluded) > 0 && ` · sin ${plural(cov.exchange_excluded, "boleta de cambio", "boletas de cambio")}`}
              </div>
            </div>
            <Coverage label="Con celular" value={cov.with_phone} whole={cov.sales} />
            <Coverage label="Con sexo" value={cov.with_gender} whole={cov.sales} />
            <Coverage label="Con edad" value={cov.with_age} whole={cov.sales}
              note={data.birthYearReady === false ? "Falta correr el script 06 en la base." : undefined} />
          </div>

          {few && (
            <div className="wa-banner warn">
              Todavía hay pocos datos {few}: no lo tomes como conclusión. Con menos de {TINY} personas se ven solo los
              números, y con menos de {SMALL} el porcentaje cambia mucho con una sola compra. Mejora si en caja se anotan
              el sexo y el año de nacimiento.
            </div>
          )}

          <div className="wa-res-lists">
            <Segments title="Sexo" rows={gender} labelOf={(r) => GENDER[r.gender] || r.gender} measure={measure}
              people={cov.people_gender} empty="Todavía no hay compradores con el sexo anotado." />
            <Segments title="Edad" rows={age} labelOf={(r) => ageLabel(r.age)} measure={measure}
              people={cov.people_age} empty="Todavía no hay compradores con el año de nacimiento anotado." />
          </div>

          {crossAges.length > 0 && (
            <div className="wa-table-wrap">
              <table className="wa-table">
                <caption className="sr-only">Edad por sexo, en {MEASURES.find((m) => m.key === measure).label.toLowerCase()}</caption>
                <thead>
                  <tr>
                    <th scope="col">Edad por sexo</th>
                    {Object.keys(GENDER).map((g) => <th scope="col" className="num" key={g}>{GENDER[g]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {crossAges.map((a) => (
                    <tr key={a.age}>
                      <th scope="row">{ageLabel(a.age)}</th>
                      {Object.keys(GENDER).map((g) => crossCell(a.age, g))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="wa-res-note wa-hint">
            Los porcentajes son sobre quienes tienen el dato. Una persona es un celular y cuenta una vez aunque compre varias
            veces. La edad es la del día de la compra; sin el día de cumpleaños puede variar un año. El dato es de quien pagó,
            que puede haber comprado un regalo.
          </div>
        </>
      )}
    </div>
  );
}

export default WaBuyersProfile;
