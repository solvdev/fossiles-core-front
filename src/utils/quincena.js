import { useEffect, useState } from "react";
import { getPayrollParameters } from "services/payrollService";

/** Valores de ley por si no se pueden leer los parámetros de planilla (quien no lleva la planilla no los ve). */
export const DEFAULT_QUINCENA_PARAMS = { igssPct: 4.83, bonification: 250 };

const round2 = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const num = (value) => {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * Quincenas de un colaborador a partir de su sueldo. El IGSS del mes completo se descuenta en la primera quincena;
 * la segunda se paga completa. SERVICIOS no lleva bonificación ni IGSS. Devuelve null si no hay sueldo.
 */
export const quincenaBreakdown = (employee, params = DEFAULT_QUINCENA_PARAMS) => {
  const salary = num(employee && employee.salary);
  if (salary <= 0) return null;
  const planilla = (employee.employmentType || "PLANILLA") !== "SERVICIOS";
  const ownBonification = employee.bonification;
  const bonification = !planilla
    ? 0
    : ownBonification === "" || ownBonification === null || ownBonification === undefined
      ? num(params.bonification)
      : num(ownBonification);
  const bruta = round2((salary + bonification) / 2);
  const igss = planilla && employee.igssEnabled !== false ? round2((salary * num(params.igssPct)) / 100) : 0;
  return {
    bruta,
    igss,
    primeraNeta: round2(bruta - igss),
    segundaNeta: bruta,
    mesNeto: round2(bruta * 2 - igss),
  };
};

/** Porcentaje de IGSS laboral y bonificación vigentes; mientras cargan o si no hay permiso, los de ley. */
export const useQuincenaParams = (enabled = true) => {
  const [params, setParams] = useState(DEFAULT_QUINCENA_PARAMS);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    getPayrollParameters()
      .then((rows) => {
        if (!alive || !Array.isArray(rows)) return;
        const current = (code) => rows.find((row) => row.code === code && row.current);
        const igss = current("IGSS_LABORAL_PCT");
        const bonification = current("BONIFICACION_INCENTIVO_MENSUAL");
        setParams({
          igssPct: igss ? num(igss.value) : DEFAULT_QUINCENA_PARAMS.igssPct,
          bonification: bonification ? num(bonification.value) : DEFAULT_QUINCENA_PARAMS.bonification,
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled]);
  return params;
};
