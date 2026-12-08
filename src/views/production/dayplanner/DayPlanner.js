import React, { useEffect, useState } from "react";
import { Button } from "reactstrap";
import DatePickerField from "components/common/DatePickerField";
import { getTodayYmdGuatemala, shiftYmdGuatemala } from "utils/dateTimeHelper";
import { planBlockers } from "utils/dayPlanHelper";
import { contar } from "utils/textHelper";
import useDayPlanner, { nextWorkdayYmd } from "./useDayPlanner";
import { DAY_PLANNER_CSS } from "./dayPlannerStyles";
import DayCapacityBar, { dayCapacityTexts } from "./DayCapacityBar";
import FixedPanel from "./FixedPanel";
import AddPanel from "./AddPanel";
import StepBuildTasks from "./StepBuildTasks";
import StepReview, { dayShort } from "./StepReview";
import StepDone from "./StepDone";
import MaquilaPanel from "./MaquilaPanel";
import DieCutListPanel from "../dayboard/DieCutListPanel";
import useCutAndLate from "../dayboard/useCutAndLate";

const fmt = (n) => (Math.round((n || 0) * 10) / 10).toFixed(1);

/** Tarjeta plegable: cabecera con resumen y el cuerpo solo cuando está abierta. */
function FoldCard({ title, summary, open, onToggle, children }) {
  return (
    <section className="dp-card" aria-label={title}>
      <button type="button" className="dp-card-h plain" aria-expanded={open} onClick={onToggle}>
        <span className="dp-card-t">{title}</span>
        <span className="dp-card-sum dp-muted">{summary}</span>
        <span className="dp-sp" />
        <span className="dp-muted">{open ? "Ocultar ▾" : "Ver ▸"}</span>
      </button>
      {open && <div className="dp-card-b">{children}</div>}
    </section>
  );
}

/**
 * Armar el día: crear las tareas del día en una sola pantalla.
 *
 * Lo fijo (ventas en línea y cliente kiosko, con todo su pendiente) ya viene armado en tareas al
 * entrar y va hoy sí o sí. Lo demás se agrega con un buscador de productos que mira todas las
 * órdenes. Un solo botón crea todo; la revisión solo aparece si el servidor bloquea algo.
 * Reglas que se conservan: 4 h ideal y 5 h tope por tarea, las OPL no cuentan contra el límite,
 * solo lunes a viernes, y la mesa la asigna el sistema al marcar el corte.
 *
 * El corte vive aquí también: al crear las tareas se listan para cortarlas, y «Por troquelar»
 * (arriba) tiene todas las que esperan, para volver más tarde sin ir al Tablero.
 */
export default function DayPlanner() {
  const planner = useDayPlanner();
  const {
    date, setDate, weekend, goToMonday, tasks, loading, loadError, loadOrders, orders, createTasks, confirming,
    downloadSheet, capacity, planLoad, hours, dayBlocked, result, notice, setNotice, confirmError,
    reviewOpen, toggleReview, preview,
  } = planner;

  const [view, setView] = useState("plan");
  const [tasksOpen, setTasksOpen] = useState(false);
  const cut = useCutAndLate({ autoLoad: false });
  const { loadDieCutPending } = cut;
  // La cuenta de «Por troquelar» al entrar, y otra vez al crear tareas (nacen sin corte).
  useEffect(() => { loadDieCutPending(); }, [loadDieCutPending, result]);
  const cutCount = cut.dieCutPending.length;

  const today = getTodayYmdGuatemala();
  const tomorrow = nextWorkdayYmd(shiftYmdGuatemala(today, 1));
  const blockers = planBlockers(tasks);
  if (dayBlocked) blockers.push(dayCapacityTexts(capacity, planLoad, hours).title);
  const units = tasks.reduce((s, t) => s + t.lines.reduce((a, l) => a + l.quantity, 0), 0);
  const problemsOpen = tasksOpen || blockers.length > 0;

  let bar;
  if (result) {
    bar = (
      <>
        <div className="dp-hint">Marque el corte de cada tarea: al quedar cortada baja a mesa sola.</div>
        <Button className="dp-big" onClick={planner.startOver}>Armar otro grupo</Button>
      </>
    );
  } else {
    const n = tasks.length;
    const disabled = n === 0 || weekend || loading || loadError || confirming || blockers.length > 0;
    bar = (
      <>
        <div className="dp-hint">
          {confirming ? "Creando tareas…"
            : blockers.length ? <><b style={{ color: "#a3300f" }}>{blockers[0]}.</b> Corríjalo en «Tareas de hoy».</>
              : n ? <><b>{contar(n, "tarea")}</b> · {units} u · {fmt(hours.base)} h en mesas{hours.online > 0 ? ` + ${fmt(hours.online)} h de venta en línea` : ""}</>
                : loading ? "Cargando órdenes…" : "No hay nada para hoy todavía"}
        </div>
        <Button color="success" className="dp-big" disabled={disabled} onClick={() => createTasks()}>
          {confirming ? "Creando…" : `Crear ${n ? contar(n, "tarea") : "tareas"}`}
        </Button>
      </>
    );
  }

  return (
    <div className="content dp">
      <style>{DAY_PLANNER_CSS}</style>

      <div className="dp-head">
        <div className="dp-grow">
          <h4>Armar el día</h4>
          <small className="text-muted">Lo fijo ya viene armado. Agregue lo demás y cree las tareas. La mesa la asigna el sistema.</small>
        </div>
        <div className="d-flex flex-wrap align-items-center" style={{ gap: 8 }} role="group" aria-label="Día de trabajo">
          <span className="dp-small" style={{ fontWeight: 800 }}>Día de trabajo</span>
          <div className="dp-seg">
            <button type="button" aria-pressed={date === today} onClick={() => setDate(today)}>Hoy {dayShort(today)}</button>
            <button type="button" aria-pressed={date === tomorrow} onClick={() => setDate(tomorrow)}>Mañana {dayShort(tomorrow)}</button>
          </div>
          <div style={{ width: 150 }}>
            <DatePickerField value={date} onChange={(v) => v && setDate(v)} soloHabiles bsSize="md" />
          </div>
        </div>
        <Button onClick={() => downloadSheet(date)} title="Descarga la hoja con las tareas del día">⬇ Hoja del día</Button>
      </div>

      <div className="dp-seg dp-views" role="tablist" aria-label="Vista">
        <button type="button" role="tab" aria-selected={view === "plan"} aria-pressed={view === "plan"} onClick={() => setView("plan")}>
          Armar el día
        </button>
        <button type="button" role="tab" aria-selected={view === "cut"} aria-pressed={view === "cut"} onClick={() => setView("cut")}>
          Por troquelar{cutCount ? <span className="dp-count">{cutCount}</span> : null}
        </button>
        <button type="button" role="tab" aria-selected={view === "maquila"} aria-pressed={view === "maquila"} onClick={() => setView("maquila")}>
          Enviar a maquila
        </button>
      </div>

      {view === "maquila" && <MaquilaPanel planner={planner} />}

      {view === "cut" && (
        <DieCutListPanel
          tareas={cut.dieCutPending}
          loading={cut.loadingDieCut}
          onReload={loadDieCutPending}
          subtitle="Todas las tareas que esperan troquel, de cualquier día. Al cortar todo lo de una tarea, el sistema le asigna mesa."
        />
      )}

      {view === "plan" && (<>

      {weekend && (
        <div className="dp-note bad" role="alert">
          <div className="dp-x"><strong>Sábado y domingo no se produce.</strong> Elija un día de lunes a viernes.</div>
          <Button className="dp-sm" onClick={goToMonday}>Ir al lunes</Button>
        </div>
      )}

      {result ? (
        <section className="dp-card"><div className="dp-card-b"><StepDone planner={planner} cut={cut} /></div></section>
      ) : loading && orders.length === 0 ? (
        <div><div className="dp-skel" /><div className="dp-skel" /><div className="dp-skel" /></div>
      ) : loadError && orders.length === 0 ? (
        <div className="dp-state">
          <div className="dp-big-icon" aria-hidden="true">⚠️</div>
          <h5>No se pudo cargar</h5>
          <p>Revise la conexión e intente otra vez.</p>
          <Button color="primary" className="dp-big" onClick={() => loadOrders()}>Reintentar</Button>
        </div>
      ) : orders.length === 0 ? (
        <div className="dp-state">
          <div className="dp-big-icon" aria-hidden="true">✔</div>
          <h5>No hay OPs pendientes</h5>
          <p>Todo ya está en tareas.</p>
          <Button className="dp-big" onClick={() => loadOrders()}>Actualizar</Button>
        </div>
      ) : (<>
        {!weekend && <DayCapacityBar capacity={capacity} planLoad={planLoad} hours={hours} />}

        {notice && (
          <div className="dp-note warn" role="alert">
            <div className="dp-x">{notice}</div>
            <button type="button" className="dp-link" onClick={() => setNotice(null)}>Entendido</button>
          </div>
        )}
        {confirmError && !reviewOpen && (
          <div className="dp-note bad" role="alert">
            <div className="dp-x"><strong>No se crearon las tareas.</strong> {confirmError.message}</div>
          </div>
        )}

        <FixedPanel planner={planner} />
        <AddPanel planner={planner} />

        <FoldCard
          title={`Tareas de hoy (${tasks.length})`}
          summary={tasks.length ? `${units} u · ${fmt(hours.base)} h en mesas · ajuste cantidades o mueva productos` : "Aún no hay tareas"}
          open={problemsOpen}
          onToggle={() => setTasksOpen((v) => !v)}
        >
          <StepBuildTasks planner={planner} />
        </FoldCard>

        {tasks.length > 0 && (
          <FoldCard
            title="Cambiar el día de alguna tarea"
            summary={preview && reviewOpen ? "Día y mesa que propone el sistema" : "Todas van el día de trabajo elegido"}
            open={reviewOpen}
            onToggle={toggleReview}
          >
            {preview || planner.previewLoading || planner.previewError ? <StepReview planner={planner} /> : (
              <div className="dp-state" style={{ padding: 16 }}>
                <p className="dp-small">Las tareas cambiaron. Calcule otra vez el día y la mesa que propone el sistema.</p>
                <Button onClick={() => planner.runPreview()}>Calcular propuesta</Button>
              </div>
            )}
          </FoldCard>
        )}
      </>)}

      <div className="dp-bottom" role="region" aria-label="Crear tareas">
        <div className="dp-bottom-in">{bar}</div>
      </div>
      </>)}
    </div>
  );
}
