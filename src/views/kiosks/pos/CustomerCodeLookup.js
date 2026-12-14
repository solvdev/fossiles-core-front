import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { getCustomerCodeRules, searchCustomerCodes } from "services/kioskPosService";

const WARRANTY = {
  ACTIVA: { label: "Garantía vigente", color: "#1e7a3e", bg: "#e3f4e8" },
  VENCIDA: { label: "Garantía vencida", color: "#a12d2d", bg: "#f6e3e3" },
  ANULADA: { label: "Venta anulada", color: "#a12d2d", bg: "#f6e3e3" },
  PENDIENTE: { label: "Esperando factura", color: "#8a6100", bg: "#fff3d6" },
};

const CODE = {
  DISPONIBLE: "Código disponible para descuento",
  USADO: "Código ya usado",
  VENCIDO: "Código vencido",
  NO_DISPONIBLE: "Código sin descuento",
};

const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (v) => (v ? String(v).slice(0, 10) : "—");
const phoneLabel = (p) => {
  const s = String(p || "");
  return s.startsWith("502") && s.length === 11 ? `+502 ${s.slice(3, 7)} ${s.slice(7)}` : s;
};

/**
 * POS > Garantías: el cliente da su código de cliente (o su celular, o el número de venta) y se ve su compra, si la
 * garantía está vigente y si el código todavía le da descuento. Ya no hace falta la factura impresa.
 */
function CustomerCodeLookup() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(null);
  const [rules, setRules] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getCustomerCodeRules().then(setRules).catch(() => setRules(null));
  }, []);

  const search = async () => {
    if (q.trim().length < 3) {
      setError("Escribe el código, el celular o el número de venta (mínimo 3 caracteres).");
      return;
    }
    setLoading(true);
    setError("");
    try {
      setRows((await searchCustomerCodes(q.trim())) || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 900 }}>
      <h4 className="mb-1">Garantías y códigos de cliente</h4>
      <p className="text-muted mb-3">
        Busca por código de cliente (ej. FOS-7K3P), celular o número de venta.
        {rules?.enabled
          ? ` El código da ${rules.benefit} en la siguiente compra, solo con el mismo celular: ingrésalo al cobrar.`
          : " El descuento con código está apagado; el código sirve para reclamar la garantía."}
        {rules?.birthdayEnabled
          && ` En los días de su cumpleaños el mismo código da ${rules.birthdayBenefit}, una vez por cumpleaños.`}
      </p>
      <details className="mb-3" style={{ background: "#fbf6ee", border: "1px solid #e6d9c5", borderRadius: 8, padding: "10px 14px" }}>
        <summary style={{ fontWeight: 600, cursor: "pointer", minHeight: 24 }}>Qué no cubre la garantía</summary>
        <div className="mt-2" style={{ fontSize: 14 }}>
          <div>La garantía cubre defectos de fabricación. No cubre:</div>
          <ul className="mb-2 pl-3">
            <li>Desgaste por el uso, raspaduras ni golpes.</li>
            <li>Daño por agua o humedad: el cuero no es impermeable y no está hecho para mojarse.</li>
            <li>Mal uso del producto.</li>
          </ul>
          <div>En cinchos tampoco cubre:</div>
          <ul className="mb-0 pl-3">
            <li>Agujeros extra hechos después de la compra.</li>
            <li>Cinchos estirados por usarse en una talla que no es la de la persona.</li>
            <li>Hebillas rotas por golpes o mal uso.</li>
          </ul>
        </div>
      </details>
      <div className="d-flex mb-3" style={{ gap: 8 }}>
        <label htmlFor="pos-code-q" className="sr-only">Código, celular o número de venta</label>
        <Input
          id="pos-code-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && search()}
          placeholder="FOS-7K3P · 5555 1234 · número de venta"
          autoComplete="off"
          style={{ maxWidth: 420 }}
        />
        <button type="button" className="btn btn-primary" onClick={search} disabled={loading}>
          {loading ? <Spinner size="sm" /> : "Buscar"}
        </button>
      </div>
      {error && <div className="text-danger small mb-2" role="alert">{error}</div>}
      {rows && rows.length === 0 && <div className="text-muted">No se encontró ninguna garantía con eso.</div>}
      {(rows || []).map((w) => {
        const ws = WARRANTY[w.warrantyState] || WARRANTY.PENDIENTE;
        return (
          <div key={w.id} className="card mb-3" style={{ borderRadius: 12 }}>
            <div className="card-body">
              <div className="d-flex flex-wrap justify-content-between" style={{ gap: 8 }}>
                <div>
                  <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: ".06em" }}>{w.code || "Sin código"}</div>
                  <div>{w.customer_name || "Sin nombre"} · {phoneLabel(w.phone)}</div>
                  <div className="text-muted small">
                    Venta {w.sale_number}{w.invoice_label ? ` · factura ${w.invoice_label}` : ""} · {day(w.sale_date)} · {w.kiosk_name || "—"}
                  </div>
                </div>
                <div className="text-right">
                  <span style={{ background: ws.bg, color: ws.color, borderRadius: 999, padding: "4px 10px", fontWeight: 600, fontSize: 13 }}>
                    {ws.label}
                  </span>
                  <div className="small mt-1">{w.ends_on ? `Hasta ${day(w.ends_on)}` : ""}</div>
                </div>
              </div>
              <ul className="mb-2 mt-2 pl-3">
                {(w.items || []).map((it, i) => (
                  <li key={i}>{Number(it.quantity || 0)} × {it.product_name}{it.color_name ? ` ${it.color_name}` : ""}</li>
                ))}
              </ul>
              <div className="small d-flex flex-wrap justify-content-between" style={{ gap: 8 }}>
                <span>
                  <strong>{CODE[w.codeState] || w.codeState}</strong>
                  {w.codeState === "DISPONIBLE" && w.codeExpires ? ` · vence ${day(w.codeExpires)}` : ""}
                </span>
                <span>Total {money(w.sale_total ?? w.total_amount)}</span>
              </div>
              {(w.redemptions || []).length > 0 && (
                <div className="small text-muted mt-1">
                  Usos: {w.redemptions.map((r) => `venta ${r.sale_number} (-${money(r.discount_amount)}${r.reverted_at ? ", anulada" : ""})`).join(" · ")}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default CustomerCodeLookup;
