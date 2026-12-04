import React, { useEffect, useState } from "react";
import { Alert, Button, Spinner } from "reactstrap";
import { getWaOverview, WA_PURPOSE_LABEL, WA_STATUS_LABEL } from "services/whatsappService";
import { showError } from "utils/notificationHelper";

const MODE_TEXT = {
  OFF: "Apagado: nada sale, los mensajes esperan en cola.",
  TEST: "Prueba: solo se envía a los números de prueba.",
  LIVE: "En vivo: se envía a los clientes.",
};

function WaOverviewTab({ onGo }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      setData(await getWaOverview());
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) return <Spinner size="sm" />;
  if (!data) return null;

  if (!data.tablesReady) {
    return (
      <Alert color="warning">
        Falta correr <code>scripts/migration-whatsapp-remarketing-chatbot.sql</code> en la base de datos. Mientras tanto el
        módulo está apagado y el POS funciona igual que siempre.
      </Alert>
    );
  }

  const rows = data.byPurposeStatus || [];
  const purposes = [...new Set(rows.map((r) => r.purpose))];
  const statuses = [...new Set(rows.map((r) => r.status))];
  const count = (p, s) => rows.find((r) => r.purpose === p && r.status === s)?.n || 0;
  const c = data.contacts || {};
  const w = data.warranties || {};

  return (
    <div>
      <div className="wa-card d-flex flex-wrap align-items-center justify-content-between" style={{ gap: 12 }}>
        <div>
          <span className={`wa-mode ${data.sendMode}`}>● {data.sendMode}</span>{" "}
          <span className="text-muted small ml-2">{MODE_TEXT[data.sendMode]}</span>
          <div className="small mt-2">
            Meta: {data.metaConfigured ? <strong className="text-success">conectado</strong> : <strong className="text-danger">sin token</strong>}
            {" · "}Número kioscos: <strong>{data.kioskNumber || "—"}</strong>
            {" · "}Número/PBX venta en línea: <strong>{data.onlineNumber || "—"}</strong>
            {" · "}Chatbot: {data.aiEnabled ? <strong className="text-success">activo ({data.aiProvider} {data.aiModel})</strong> : <strong>apagado</strong>}
          </div>
        </div>
        <div>
          <Button size="sm" color="secondary" outline onClick={load} disabled={loading} className="mr-2">
            Actualizar
          </Button>
          <Button size="sm" color="primary" onClick={() => onGo("settings")}>
            Configuración
          </Button>
        </div>
      </div>

      <div className="wa-kpis">
        <div className="wa-kpi">
          <div className="k">Contactos</div>
          <div className="v">{c.total || 0}</div>
          <div className="s">{c.opt_in || 0} con permiso de promociones</div>
        </div>
        <div className="wa-kpi">
          <div className="k">Kioscos</div>
          <div className="v">{c.kiosco || 0}</div>
          <div className="s">etiqueta KIOSCO</div>
        </div>
        <div className="wa-kpi">
          <div className="k">Venta en línea</div>
          <div className="v">{c.venta_linea || 0}</div>
          <div className="s">etiqueta VENTA_LINEA</div>
        </div>
        <div className="wa-kpi">
          <div className="k">Garantías vigentes</div>
          <div className="v">{w.activas || 0}</div>
          <div className="s">{w.pendientes || 0} esperando factura</div>
        </div>
        <div className="wa-kpi" style={{ cursor: "pointer" }} onClick={() => onGo("conversations")}>
          <div className="k">Requieren asesor</div>
          <div className="v" style={{ color: (c.requiere_asesor || 0) > 0 ? "#a12d2d" : undefined }}>{c.requiere_asesor || 0}</div>
          <div className="s">el bot se pausó para ellos</div>
        </div>
        <div className="wa-kpi" style={{ cursor: "pointer" }} onClick={() => onGo("log")}>
          <div className="k">En cola</div>
          <div className="v">{data.queued || 0}</div>
          <div className="s">mensajes por enviar</div>
        </div>
      </div>

      <div className="wa-card">
        <h5>Mensajes de los últimos 30 días</h5>
        {purposes.length === 0 ? (
          <div className="text-muted small">Aún no hay mensajes.</div>
        ) : (
          <div className="table-responsive">
            <table className="wa-table">
              <thead>
                <tr>
                  <th>Tipo</th>
                  {statuses.map((s) => (
                    <th key={s} className="text-right">{WA_STATUS_LABEL[s] || s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {purposes.map((p) => (
                  <tr key={p}>
                    <td>{WA_PURPOSE_LABEL[p] || p}</td>
                    {statuses.map((s) => (
                      <td key={s} className="num">{count(p, s) || ""}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default WaOverviewTab;
