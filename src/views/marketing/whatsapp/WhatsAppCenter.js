import React, { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { getWaOverview } from "services/whatsappService";
import { WA_ALERTS_EVENT, isWaAlertsOn, setWaAlertsOn } from "components/WhatsApp/waAdvisorAlerts";
import WaOverviewTab from "./WaOverviewTab";
import WaResultsTab from "./WaResultsTab";
import WaConversationsTab from "./WaConversationsTab";
import WaCampaignsTab from "./WaCampaignsTab";
import WaKioskTab from "./WaKioskTab";
import WaContactsTab from "./WaContactsTab";
import WaLogTab from "./WaLogTab";
import WaSettingsTab from "./WaSettingsTab";
import WaTemplatesTab from "./WaTemplatesTab";
import "./WhatsAppCenter.css";

const TABS = [
  { key: "conversations", label: "Conversaciones" },
  { key: "overview", label: "Resumen" },
  { key: "results", label: "Resultados" },
  { key: "campaigns", label: "Campañas en línea" },
  { key: "kiosk", label: "Kioscos: garantía y remarketing" },
  { key: "templates", label: "Plantillas" },
  { key: "contacts", label: "Contactos y etiquetas" },
  { key: "log", label: "Bitácora" },
  { key: "settings", label: "Configuración" },
];

export const WA_MODE_BADGE = {
  OFF: "Envíos apagados",
  TEST: "Modo PRUEBA · solo números de prueba",
  LIVE: "EN VIVO · envía a clientes",
};

/**
 * Marketing > WhatsApp y Chatbot.
 * Kioscos: toda venta con celular recibe al certificar la factura y la garantía de 3 meses, y días después una oferta de
 * algo que combine. Venta en línea: campañas segmentadas por etiquetas y un chatbot de IA en el número/PBX de venta.
 */
function WhatsAppCenter() {
  const location = useLocation();
  const [tab, setTab] = useState(location.state?.waTab || "conversations");
  const [alertsOn, setAlertsOn] = useState(isWaAlertsOn);

  // Clic en la notificación de «espera asesor»: abre Conversaciones aunque ya estés en esta pantalla.
  useEffect(() => {
    if (location.state?.waTab) setTab(location.state.waTab);
  }, [location.state]);

  useEffect(() => {
    const sync = () => setAlertsOn(isWaAlertsOn());
    window.addEventListener(WA_ALERTS_EVENT, sync);
    return () => window.removeEventListener(WA_ALERTS_EVENT, sync);
  }, []);
  const [overview, setOverview] = useState(null);

  const refresh = useCallback(async () => {
    try {
      setOverview(await getWaOverview());
    } catch (e) {
      // El resumen muestra el error; aquí solo falta el distintivo del modo.
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const mode = overview?.sendMode;
  const advisor = overview?.contacts?.requiere_asesor || 0;

  const isChat = tab === "conversations";
  const actions = (
    <div className="wa-head-actions">
      <button
        type="button"
        className={`wa-alert-toggle ${alertsOn ? "is-on" : ""}`}
        aria-pressed={alertsOn}
        title={alertsOn
          ? "Suena y avisa en el tab cuando un cliente pide asesor o escribe con el bot apagado. Solo en este navegador y para tu usuario."
          : "Activa el aviso con sonido cuando un cliente pida asesor o escriba con el bot apagado (solo para ti, en este navegador)."}
        onClick={() => setWaAlertsOn(!alertsOn)}
      >
        {alertsOn ? "🔔 Avisos de mensajes activos" : "🔕 Avisarme de mensajes"}
      </button>
      {mode && <span className={`wa-badge is-${mode}`}>{WA_MODE_BADGE[mode] || mode}</span>}
    </div>
  );

  // En Conversaciones el chat ocupa toda la pantalla: el título se quita y las pestañas quedan en una sola barra.
  return (
    <div className={`content wa-center ${isChat ? "is-chat" : ""}`}>
      {isChat ? <h1 className="wa-sr">WhatsApp y Chatbot</h1> : (
        <div className="wa-head">
          <div>
            <div className="wa-eyebrow">Marketing</div>
            <h1 className="wa-title">WhatsApp y Chatbot</h1>
            <div className="wa-subtitle">Factura y garantía de kioscos, ofertas, campañas en línea y asistente con IA.</div>
          </div>
          {actions}
        </div>
      )}
      <div className={isChat ? "wa-topbar" : undefined}>
      <nav className="wa-tabs" aria-label="Secciones de WhatsApp">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`wa-tab ${tab === t.key ? "is-on" : ""}`}
            aria-current={tab === t.key ? "page" : undefined}
            onClick={() => setTab(t.key)}
          >
            {t.label}
            {t.key === "conversations" && advisor > 0 && <span className="wa-tab-count">{advisor}</span>}
          </button>
        ))}
      </nav>
      {isChat && actions}
      </div>
      <div>
        {tab === "overview" && <WaOverviewTab data={overview} onReload={refresh} onGo={setTab} />}
        {tab === "results" && <WaResultsTab />}
        {tab === "conversations" && <WaConversationsTab onChange={refresh} />}
        {tab === "campaigns" && <WaCampaignsTab />}
        {tab === "kiosk" && <WaKioskTab />}
        {tab === "templates" && <WaTemplatesTab />}
        {tab === "contacts" && <WaContactsTab />}
        {tab === "log" && <WaLogTab />}
        {tab === "settings" && <WaSettingsTab onSaved={refresh} />}
      </div>
    </div>
  );
}

export default WhatsAppCenter;
