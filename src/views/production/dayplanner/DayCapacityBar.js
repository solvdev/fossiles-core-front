import React from "react";
import { contar } from "utils/textHelper";

const fmt = (n) => (Math.round((n || 0) * 10) / 10).toFixed(1);

/**
 * Mensajes de la barra del día por nivel. Se exportan para probarlos sin depender del marcado.
 *
 * `hours` ({ fixed, added }) separa lo fijo (OPL/OPCK) de lo agregado: lo fijo va hoy aunque el
 * día se pase, así que pasarse del tope solo es un bloqueo cuando hay horas de otras órdenes.
 */
export function dayCapacityTexts(capacity, planLoad, hours) {
  if (!capacity || !capacity.hardHours) {
    return {
      level: "none",
      title: "No se pudo leer cuántas mesas hay activas ese día",
      detail: "El plan no se limita por capacidad; el servidor lo validará al confirmar.",
    };
  }
  const left = Math.max(0, capacity.idealHours - planLoad.usedHours);
  const base = `${contar(capacity.desks, "mesa activa", "mesas activas")} · ${fmt(capacity.idealHours)} h ideales (tope ${fmt(capacity.hardHours)} h)`;
  const planned = capacity.plannedHours > 0 ? ` · ya planificado ${fmt(capacity.plannedHours)} h` : "";
  const parts = hours ? ` · fijo ${fmt(hours.fixed)} h · agregado ${fmt(hours.added)} h` : "";
  const onlyFixed = !!hours && !(hours.added > 0);
  if (planLoad.level === "over") {
    if (onlyFixed) {
      return {
        level: "near",
        title: `Lo fijo pasa del tope del día: ${fmt(planLoad.usedHours)} h de ${fmt(capacity.hardHours)} h. Va hoy de todos modos`,
        detail: `${base}${planned}${parts}. No queda lugar para otras órdenes.`,
      };
    }
    return {
      level: "over",
      title: `El plan pasa del tope del día: ${fmt(planLoad.usedHours)} h de ${fmt(capacity.hardHours)} h`,
      detail: `${base}${planned}${parts}. Quite productos de las otras órdenes: lo fijo se queda.`,
    };
  }
  if (planLoad.level === "near") {
    return {
      level: "near",
      title: `${fmt(planLoad.usedHours)} h de ${fmt(capacity.idealHours)} h ideales: pasa de lo ideal, cabe en el tope`,
      detail: `${base}${planned}${parts}.`,
    };
  }
  return {
    level: "ok",
    title: `${fmt(planLoad.usedHours)} h de ${fmt(capacity.idealHours)} h · quedan ${fmt(left)} h libres`,
    detail: `${base}${planned}${parts}.`,
  };
}

const CAP_CSS = `
.dp-daycap{border:1px solid #e3e3e3;border-radius:10px;padding:10px 14px;background:#fff;margin-bottom:12px}
.dp-daycap[data-level=over]{border-color:#f3b49f;background:#fdece6}
.dp-daycap[data-level=near]{border-color:#f3d37a;background:#fff7e0}
.dp-daycap[data-level=none]{background:#f4f2ee}
.dp-daycap .dp-track{position:relative;height:16px;background:#ebe8e1;border-radius:999px;margin:8px 0;overflow:hidden}
.dp-daycap .dp-seg-fill{position:absolute;top:0;height:100%;transition:width .25s,left .25s}
.dp-daycap .dp-tick{position:absolute;top:0;bottom:0;width:2px;background:#4d4a45}
.dp-daycap .dp-small{font-size:13px;color:#66615b}
.dp-daycap .dp-legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px;color:#66615b;margin:0 0 4px}
.dp-daycap .dp-legend b{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}
@media (prefers-reduced-motion:reduce){.dp-daycap .dp-seg-fill{transition:none}}
`;

const COLORS = { planned: "#8a867e", fixed: "#1b5e20", added: "#1d7fa3" };

/**
 * Barra del día: cuántas horas caben según las mesas activas de la fecha y cómo se llenan: lo ya
 * planificado, lo fijo de hoy y lo agregado de otras órdenes. Escala de 0 al tope (5 h por mesa)
 * con la marca de las horas ideales (4 h por mesa).
 */
export default function DayCapacityBar({ capacity, planLoad, hours }) {
  const { level, title, detail } = dayCapacityTexts(capacity, planLoad, hours);
  const hard = capacity && capacity.hardHours ? capacity.hardHours : 0;
  const idealPct = hard ? (capacity.idealHours / hard) * 100 : 80;
  const pct = (h) => (hard ? Math.max(0, h) / hard * 100 : 0);
  const fixedHours = hours ? hours.fixed : 0;
  const addedHours = hours ? hours.added : Math.max(0, (planLoad.usedHours || 0) - (capacity?.plannedHours || 0));
  const segs = hard ? [
    { key: "planned", label: "Ya planificado", h: capacity.plannedHours },
    { key: "fixed", label: "Fijo de hoy", h: fixedHours },
    { key: "added", label: "Agregado", h: addedHours },
  ] : [];
  let left = 0;
  return (
    <div className="dp-daycap" data-level={level} role="status">
      <style>{CAP_CSS}</style>
      <div className="dp-cap-txt"><strong>{title}</strong></div>
      {level !== "none" && (
        <>
          <div className="dp-track" role="img" aria-label={`${fmt(planLoad.usedHours)} horas de ${fmt(hard)}`}>
            {segs.map((s) => {
              const start = Math.min(left, 100);
              const width = Math.min(pct(s.h), 100 - start);
              left += pct(s.h);
              return <div key={s.key} className="dp-seg-fill" title={`${s.label}: ${fmt(s.h)} h`} style={{ left: `${start}%`, width: `${width}%`, background: COLORS[s.key] }} />;
            })}
            <div className="dp-tick" style={{ left: `${idealPct}%` }} title="Horas ideales" />
          </div>
          <div className="dp-legend">
            {segs.map((s) => <span key={s.key}><b style={{ background: COLORS[s.key] }} />{s.label} {fmt(s.h)} h</span>)}
          </div>
        </>
      )}
      <div className="dp-small">{detail}</div>
    </div>
  );
}
