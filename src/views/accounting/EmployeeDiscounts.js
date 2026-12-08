import React from "react";
import EmployeeDiscountPanel from "components/accounting/EmployeeDiscountPanel";
import { getTodayYmdGuatemala } from "utils/dateTimeHelper";
import "./KioskCountCalendar.css";
import "./EmployeeDiscounts.css";

/** Contabilidad > Descuentos: descuentos a empleados por quincena, escritos a mano, con el Excel de contabilidad. */
export default function EmployeeDiscounts() {
  return (
    <div className="content">
      <div className="kcc">
        <header className="kcc-head">
          <div className="kcc-title">
            <div className="kcc-title-icon" aria-hidden="true">
              <i className="nc-icon nc-money-coins" />
            </div>
            <div>
              <h4>Descuentos a empleados</h4>
              <p>Lo que se descuenta a cada empleado en la quincena (faltantes, sobrantes, boletas, facturas…). Se escribe a mano.</p>
            </div>
          </div>
        </header>
        <EmployeeDiscountPanel today={getTodayYmdGuatemala()} />
      </div>
    </div>
  );
}
