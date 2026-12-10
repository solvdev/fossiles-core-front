import React, { useEffect, useRef, useState } from "react";
import { updateEmployee } from "services/employeeService";
import { quincenaBreakdown } from "utils/quincena";

const money = (value) => `Q ${Number(value).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const text = (value) => (value === null || value === undefined ? "" : String(value));

const TEXT_COLUMNS = [
  { key: "firstName", label: "Nombres", required: true, width: 150 },
  { key: "lastName", label: "Apellidos", required: true, width: 150 },
  { key: "position", label: "Puesto", width: 200 },
  { key: "email", label: "Correo", width: 210 },
  { key: "phone", label: "Teléfono", width: 105 },
  { key: "nit", label: "NIT", width: 105 },
  { key: "igssAffiliation", label: "Afiliación IGSS", width: 130 },
];

/** Lo que cambia la quincena: al guardar uno de estos se mandan también los montos recalculados. */
const PAY_FIELDS = ["salary", "bonification", "igssEnabled"];

const draftOf = (employee) => ({
  firstName: text(employee.firstName),
  lastName: text(employee.lastName),
  position: text(employee.position),
  email: text(employee.email),
  phone: text(employee.phone),
  nit: text(employee.nit),
  igssAffiliation: text(employee.igssAffiliation),
  bankAccount: text(employee.bankAccount),
  salary: text(employee.salary),
  bonification: text(employee.bonification),
  igssEnabled: employee.igssEnabled !== false,
  employmentType: employee.employmentType || "PLANILLA",
});

const STATUS_TEXT = { saving: "Guardando…", saved: "Guardado", error: "No se guardó" };

function Row({ employee, canSeeSalaries, quincenaParams, onSaved }) {
  const [draft, setDraft] = useState(() => draftOf(employee));
  const [status, setStatus] = useState({ state: "idle", message: "" });
  // Lo último que el servidor confirmó: contra esto se decide qué cambió.
  const saved = useRef(draftOf(employee));
  const queue = useRef(Promise.resolve());
  const fade = useRef(null);

  useEffect(() => () => clearTimeout(fade.current), []);

  const commit = (key, value) => {
    const current = { ...draft, [key]: value };
    if (current[key] === saved.current[key]) return;
    const column = TEXT_COLUMNS.find((c) => c.key === key);
    const trimmed = typeof value === "string" ? value.trim() : value;
    if ((column && column.required && !trimmed) || (key === "salary" && trimmed === "")) {
      setDraft((d) => ({ ...d, [key]: saved.current[key] }));
      setStatus({ state: "error", message: "Ese dato no puede quedar vacío." });
      return;
    }

    const payload = {};
    if (key === "salary") payload.salary = parseFloat(trimmed);
    else if (key === "bonification") {
      if (trimmed === "") payload.clearBonification = true;
      else payload.bonification = parseFloat(trimmed);
    } else payload[key] = trimmed;
    if (PAY_FIELDS.includes(key)) {
      const q = quincenaBreakdown({ ...current, [key]: trimmed }, quincenaParams);
      if (q) {
        payload.igssDeduction = q.igss;
        payload.quincenaBruta = q.bruta;
        payload.quincenaNeta = q.primeraNeta;
      }
    }

    clearTimeout(fade.current);
    setStatus({ state: "saving", message: "" });
    // Uno tras otro por fila: dos guardados seguidos no se pisan.
    queue.current = queue.current.then(async () => {
      try {
        const updated = await updateEmployee(employee.id, payload);
        saved.current = { ...saved.current, [key]: trimmed };
        setDraft((d) => (d[key] === value ? { ...d, [key]: trimmed } : d));
        setStatus({ state: "saved", message: "" });
        fade.current = setTimeout(() => setStatus({ state: "idle", message: "" }), 2500);
        if (onSaved) onSaved(updated);
      } catch (err) {
        setDraft((d) => ({ ...d, [key]: saved.current[key] }));
        setStatus({ state: "error", message: err.message || "No se pudo guardar." });
      }
    });
  };

  const field = (key, props = {}) => (
    <input
      className={`pl-qe__in ${props.className || ""}`}
      type={props.type || "text"}
      step={props.type === "number" ? "0.01" : undefined}
      min={props.type === "number" ? "0" : undefined}
      value={draft[key]}
      placeholder={props.placeholder}
      aria-label={`${props.label} de ${employee.firstName} ${employee.lastName}`}
      onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      onBlur={(e) => commit(key, e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.target.blur();
        if (e.key === "Escape") setDraft({ ...draft, [key]: saved.current[key] });
      }}
    />
  );

  const quincena = canSeeSalaries ? quincenaBreakdown(draft, quincenaParams) : null;

  return (
    <tr className={employee.status === "active" ? "" : "pl-qe__off"}>
      {TEXT_COLUMNS.map((column) => (
        <td key={column.key} style={{ minWidth: column.width }}>{field(column.key, { label: column.label })}</td>
      ))}
      {canSeeSalaries && (
        <>
          <td style={{ minWidth: 140 }}>{field("bankAccount", { label: "Cuenta" })}</td>
          <td style={{ minWidth: 110 }}>{field("salary", { label: "Sueldo", type: "number", className: "r" })}</td>
          <td style={{ minWidth: 100 }}>
            {field("bonification", { label: "Bonificación", type: "number", className: "r", placeholder: String(quincenaParams.bonification) })}
          </td>
          <td className="c">
            <input type="checkbox" checked={draft.igssEnabled}
              aria-label={`Goza IGSS: ${employee.firstName} ${employee.lastName}`}
              onChange={(e) => { setDraft({ ...draft, igssEnabled: e.target.checked }); commit("igssEnabled", e.target.checked); }} />
          </td>
          <td className="r pl-num pl-qe__calc">{quincena ? money(quincena.bruta) : "—"}</td>
          <td className="r pl-num pl-qe__calc" title={quincena && quincena.igss > 0 ? `Menos IGSS ${money(quincena.igss)}` : "Sin descuento de IGSS"}>
            {quincena ? money(quincena.primeraNeta) : "—"}
          </td>
          <td className="r pl-num pl-qe__calc">{quincena ? money(quincena.segundaNeta) : "—"}</td>
        </>
      )}
      <td className={`pl-qe__st pl-qe__st--${status.state}`} title={status.message} aria-live="polite">
        {STATUS_TEXT[status.state] || ""}
        {status.state === "error" && status.message ? <small>{status.message}</small> : null}
      </td>
    </tr>
  );
}

/**
 * Edición rápida de empleados: cada celda se guarda sola al salir de ella (Enter guarda, Esc deshace).
 * Las quincenas se recalculan al cambiar sueldo, bonificación o IGSS.
 */
function EmployeesQuickEdit({ employees, canSeeSalaries, quincenaParams, onSaved }) {
  return (
    <div className="pl-scroll">
      <table className="pl-table pl-qe">
        <thead>
          <tr>
            {TEXT_COLUMNS.map((column) => <th key={column.key}>{column.label}</th>)}
            {canSeeSalaries && (
              <>
                <th>Cuenta</th>
                <th className="r">Sueldo mensual</th>
                <th className="r">Bonificación</th>
                <th className="c">IGSS</th>
                <th className="r">Quincena bruta</th>
                <th className="r">1.ª neta</th>
                <th className="r">2.ª neta</th>
              </>
            )}
            <th aria-label="Estado del guardado" />
          </tr>
        </thead>
        <tbody>
          {employees.map((employee) => (
            <Row key={employee.id} employee={employee} canSeeSalaries={canSeeSalaries}
              quincenaParams={quincenaParams} onSaved={onSaved} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default EmployeesQuickEdit;
