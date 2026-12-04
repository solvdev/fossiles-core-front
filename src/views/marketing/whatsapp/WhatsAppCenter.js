import React, { useState } from "react";
import { Nav, NavItem, NavLink } from "reactstrap";
import WaOverviewTab from "./WaOverviewTab";
import WaConversationsTab from "./WaConversationsTab";
import WaCampaignsTab from "./WaCampaignsTab";
import WaKioskTab from "./WaKioskTab";
import WaContactsTab from "./WaContactsTab";
import WaLogTab from "./WaLogTab";
import WaSettingsTab from "./WaSettingsTab";
import "./WhatsAppCenter.css";

const TABS = [
  { key: "overview", label: "Resumen", icon: "nc-icon nc-chart-bar-32" },
  { key: "conversations", label: "Conversaciones", icon: "nc-icon nc-chat-33" },
  { key: "campaigns", label: "Campañas en línea", icon: "nc-icon nc-send" },
  { key: "kiosk", label: "Kioscos: garantía y remarketing", icon: "nc-icon nc-shop" },
  { key: "contacts", label: "Contactos y etiquetas", icon: "nc-icon nc-single-02" },
  { key: "log", label: "Bitácora", icon: "nc-icon nc-bullet-list-67" },
  { key: "settings", label: "Configuración", icon: "nc-icon nc-settings-gear-65" },
];

/**
 * Marketing > WhatsApp y Chatbot.
 * Kioscos: al vender con teléfono y permiso, sale la factura + garantía de 3 meses y días después una oferta de algo que
 * combine. Venta en línea: campañas segmentadas por etiquetas y un chatbot de IA que contesta en el número/PBX de venta.
 */
function WhatsAppCenter() {
  const [tab, setTab] = useState("overview");
  return (
    <div className="content wa-center">
      <div className="wa-header">
        <div>
          <div className="wa-eyebrow">Marketing</div>
          <h4 className="wa-title">WhatsApp y Chatbot</h4>
        </div>
      </div>
      <Nav tabs className="wa-tabs" role="tablist">
        {TABS.map((t) => (
          <NavItem key={t.key}>
            <NavLink
              href="#"
              className={tab === t.key ? "active" : ""}
              onClick={(e) => {
                e.preventDefault();
                setTab(t.key);
              }}
            >
              <i className={`${t.icon} mr-1`} /> {t.label}
            </NavLink>
          </NavItem>
        ))}
      </Nav>
      <div className="wa-body">
        {tab === "overview" && <WaOverviewTab onGo={setTab} />}
        {tab === "conversations" && <WaConversationsTab />}
        {tab === "campaigns" && <WaCampaignsTab />}
        {tab === "kiosk" && <WaKioskTab />}
        {tab === "contacts" && <WaContactsTab />}
        {tab === "log" && <WaLogTab />}
        {tab === "settings" && <WaSettingsTab />}
      </div>
    </div>
  );
}

export default WhatsAppCenter;
