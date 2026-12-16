import React, { useEffect, useState } from "react";
import { Input, Spinner } from "reactstrap";
import { getCustomerCodeRules, registerWarrantyClaim, searchCustomerCodes } from "services/kioskPosService";
import { showError, showSuccess } from "utils/notificationHelper";
import ExchangeSlipWizard from "../returns/ExchangeSlipWizard";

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

const CLAIM_OPTIONS = [
  ["CAMBIO", "Sí aplica: hacer el cambio"],
  ["SIN_CAMBIO", "Sí aplica: sin cambio (reparación u otro)"],
  ["RECHAZADA", "No aplica"],
];

const dateTime = (v) => (v ? String(v).replace("T", " ").slice(0, 16) : "—");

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
function CustomerCodeLookup({ kioskLocationId, kioskCode, kioskName, isAdmin = false }) {
  const [q, setQ] = useState("");
  // Reclamo que se está llenando: { warrantyId, saleId, productName, reason, option }.
  const [claim, setClaim] = useState(null);
  const [savingClaim, setSavingClaim] = useState(false);
  // Cambio por garantía en curso (el asistente de Devoluciones y Cambios abierto sobre esta venta).
  const [exchange, setExchange] = useState(null);

  const setClaims = (warrantyId, claims) =>
    setRows((prev) => (prev || []).map((w) => (w.id === warrantyId ? { ...w, claims } : w)));

  const saveClaim = async (data, outcome, extra = "") => {
    setSavingClaim(true);
    try {
      const claims = await registerWarrantyClaim(data.warrantyId, {
        outcome,
        reason: `${data.reason.trim()}${extra}`,
        productName: data.productName || null,
        kioskLocationId: kioskLocationId ? Number(kioskLocationId) : null,
      });
      setClaims(data.warrantyId, claims);
      setClaim(null);
      showSuccess("Reclamo registrado.");
    } catch (err) {
      showError(err.message);
    } finally {
      setSavingClaim(false);
    }
  };

  const submitClaim = () => {
    if (!claim.option) {
      showError("Elige si la garantía aplica o no.");
      return;
    }
    if (claim.reason.trim().length < 5) {
      showError("Escribe qué le pasó al producto.");
      return;
    }
    if (claim.option === "CAMBIO") {
      if (!kioskLocationId) {
        showError("Elige el kiosco que atiende el cambio.");
        return;
      }
      // El reclamo se guarda cuando el cambio queda hecho; si se cierra el asistente no queda nada a medias.
      setExchange(claim);
      return;
    }
    void saveClaim(claim, claim.option === "RECHAZADA" ? "RECHAZADA" : "ACEPTADA",
      claim.option === "SIN_CAMBIO" ? " · sin cambio de producto" : "");
  };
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
            <li>Agujeros extra.</li>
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
              {(w.claims || []).length > 0 && (
                <div className="mt-2 pt-2" style={{ borderTop: "1px solid #eee" }}>
                  <div className="small" style={{ fontWeight: 700 }}>
                    Reclamos de esta compra ({w.claims.length})
                  </div>
                  {w.claims.map((c) => (
                    <div key={c.id} className="small mt-1">
                      <span style={{
                        background: c.outcome === "ACEPTADA" ? "#e3f4e8" : "#f6e3e3",
                        color: c.outcome === "ACEPTADA" ? "#1e7a3e" : "#a12d2d",
                        borderRadius: 999, padding: "2px 8px", fontWeight: 600, marginRight: 6,
                      }}>
                        {c.outcome === "ACEPTADA" ? "Aceptada" : "No aplicó"}
                      </span>
                      {dateTime(c.created_at)} · {c.kiosk_name || "Sin kiosco"} · {c.created_by_name || "—"}
                      <div className="text-muted">
                        {c.product_name ? `${c.product_name}: ` : ""}{c.reason}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {w.claimsReady && w.warrantyState !== "PENDIENTE" && claim?.warrantyId !== w.id && (
                <button
                  type="button"
                  className="btn btn-outline-primary btn-sm mt-2"
                  style={{ minHeight: 40 }}
                  onClick={() => setClaim({
                    warrantyId: w.id,
                    saleId: w.kiosk_sale_id,
                    productName: (w.items || []).length === 1
                      ? `${w.items[0].product_name}${w.items[0].color_name ? ` ${w.items[0].color_name}` : ""}` : "",
                    reason: "",
                    option: w.warrantyState === "ACTIVA" ? "" : "RECHAZADA",
                  })}
                >
                  Registrar reclamo
                </button>
              )}
              {claim?.warrantyId === w.id && (
                <div className="mt-2 p-3" style={{ background: "#f7f9fb", border: "1px solid #dde3ea", borderRadius: 10 }}>
                  <div style={{ fontWeight: 700 }} className="mb-2">Reclamo de garantía</div>
                  {(w.items || []).length > 1 && (
                    <div className="mb-2">
                      <label htmlFor={`claim-prod-${w.id}`} className="small mb-1" style={{ fontWeight: 600 }}>¿Qué producto trae?</label>
                      <Input
                        id={`claim-prod-${w.id}`}
                        type="select"
                        value={claim.productName}
                        onChange={(e) => setClaim({ ...claim, productName: e.target.value })}
                      >
                        <option value="">Elige el producto</option>
                        {w.items.map((it, i) => {
                          const name = `${it.product_name}${it.color_name ? ` ${it.color_name}` : ""}`;
                          return <option key={i} value={name}>{name}</option>;
                        })}
                      </Input>
                    </div>
                  )}
                  <label htmlFor={`claim-reason-${w.id}`} className="small mb-1" style={{ fontWeight: 600 }}>¿Qué le pasó al producto?</label>
                  <Input
                    id={`claim-reason-${w.id}`}
                    type="textarea"
                    rows={2}
                    maxLength={400}
                    value={claim.reason}
                    onChange={(e) => setClaim({ ...claim, reason: e.target.value })}
                    placeholder="Ej. Se descosió la costura del lado derecho"
                  />
                  <div className="small mt-2 mb-1" style={{ fontWeight: 600 }}>¿La garantía aplica?</div>
                  <div className="d-flex flex-wrap" style={{ gap: 6 }} role="group" aria-label="Resultado del reclamo">
                    {CLAIM_OPTIONS.filter(([value]) => w.warrantyState === "ACTIVA" || value === "RECHAZADA").map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={claim.option === value}
                        onClick={() => setClaim({ ...claim, option: value })}
                        style={{
                          minHeight: 44, padding: "0 14px", borderRadius: 8, fontWeight: 600,
                          border: `1px solid ${claim.option === value ? "#0b6e4f" : "#b9c4cf"}`,
                          background: claim.option === value ? "#0b6e4f" : "#fff",
                          color: claim.option === value ? "#fff" : "#28313f",
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {w.warrantyState !== "ACTIVA" && (
                    <div className="small text-muted mt-1">Esta garantía no está vigente: solo se puede registrar como «No aplica».</div>
                  )}
                  <div className="d-flex mt-3" style={{ gap: 8 }}>
                    <button type="button" className="btn btn-primary" onClick={submitClaim} disabled={savingClaim}>
                      {savingClaim ? <Spinner size="sm" /> : claim.option === "CAMBIO" ? "Continuar al cambio" : "Guardar reclamo"}
                    </button>
                    <button type="button" className="btn btn-link" onClick={() => setClaim(null)} disabled={savingClaim}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
      <ExchangeSlipWizard
        isOpen={exchange != null}
        onClose={() => setExchange(null)}
        kioskLocationId={kioskLocationId ? Number(kioskLocationId) : null}
        kioskCode={kioskCode}
        kioskName={kioskName}
        isAdmin={isAdmin}
        initialSaleQuery={exchange?.saleId ? String(exchange.saleId) : ""}
        initialReason={exchange ? `Garantía: ${exchange.reason.trim()}`.slice(0, 200) : ""}
        onCompleted={(result) => {
          const slip = result?.slip?.slipNumber || result?.slip?.physicalSlipNumber;
          if (exchange) void saveClaim(exchange, "ACEPTADA", slip ? ` · boleta de cambio ${slip}` : " · con boleta de cambio");
        }}
      />
    </div>
  );
}

export default CustomerCodeLookup;
