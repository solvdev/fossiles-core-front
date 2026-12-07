import React, { useCallback, useMemo, useRef, useState } from "react";
import { Alert, Nav, NavItem, NavLink, Spinner, TabContent, TabPane } from "reactstrap";
import {
  getKioskConfig,
  getKioskDailyMatrix,
  getKioskMonthEndForecast,
  getKioskNextYearForecast,
  getKioskPnl,
  getKioskSites,
  getKioskStockValue,
  getKioskSupervisors,
} from "services/kioskFinancialsService";
import { MONTHS_ES } from "utils/financeFormat";
import { getTodayYmdGuatemala } from "utils/dateTimeHelper";
import { downloadElementPdf, exportForecastExcel, exportOriginalSheetExcel } from "utils/kioskFinancialsExport";
import { exportStockValueExcel, exportStockValuePdf } from "utils/kioskStockValueExport";
import FinanceFilters from "./reports/FinanceFilters";
import { KButton } from "./reports/common";
import SummaryTab from "./reports/SummaryTab";
import PnlTab from "./reports/PnlTab";
import DailyMatrixTab from "./reports/DailyMatrixTab";
import GoalsTab from "./reports/GoalsTab";
import ForecastTab from "./reports/ForecastTab";
import StockValueTab from "./reports/StockValueTab";
import useAsyncData from "./reports/useAsyncData";
import { useScrollAreas } from "./reports/scrollAreas";
import {
  fmtRangeLabel,
  normalizeSiteIds,
  orderFixedCategories,
  previousPeriod,
  lastClosedDay,
  sameDateLastYear,
} from "./reports/financeReportHelpers";
import "./KioskFinance.css";

const TABS = [
  { id: "resumen", label: "Resumen" },
  { id: "pnl", label: "P&L por kiosco" },
  { id: "diario", label: "Ventas diarias" },
  { id: "metas", label: "Metas y equilibrio" },
  { id: "proyeccion", label: "Proyección" },
  { id: "inventario", label: "Valor del inventario" },
];

const initialFilters = () => {
  const today = getTodayYmdGuatemala();
  const closed = lastClosedDay(today);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return {
    year,
    baseYear: year - 1,
    fromMonth: 1,
    toMonth: month,
    month,
    mode: "SAME_PERIOD",
    siteIds: [],
    // Modo "Fechas específicas": por defecto el mes en curso hasta el cierre de ayer contra las mismas fechas del año anterior
    from: `${closed.slice(0, 8)}01`,
    to: closed,
    baseFrom: sameDateLastYear(`${closed.slice(0, 8)}01`),
    baseTo: sameDateLastYear(closed),
  };
};

export default function KioskFinancialsReports() {
  const currentYear = useMemo(() => Number(getTodayYmdGuatemala().slice(0, 4)), []);
  const [activeTab, setActiveTab] = useState("resumen");
  const [filters, setFilters] = useState(initialFilters);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState(null);
  const tabsRef = useRef(null);
  // Rueda horizontal y arrastre sobre las tablas anchas (P&L por kiosco, Ventas diarias, metas...)
  useScrollAreas(tabsRef);

  const sitesQuery = useAsyncData(() => getKioskSites(), []);
  const configQuery = useAsyncData(() => getKioskConfig({ year: filters.year }), [filters.year]);
  // Si el módulo Supervisoras y kioscos no está instalado el endpoint devuelve vacío: el selector no se muestra
  const supervisorsQuery = useAsyncData(() => getKioskSupervisors(), []);
  // Sitios externos (p. ej. Entrecueros Pueblito): fuera de los reportes
  const sites = useMemo(() => (sitesQuery.data || []).filter((s) => !s.excludeFromReports), [sitesQuery.data]);

  const updateFilters = useCallback((patch) => {
    setFilters((prev) => {
      const next = { ...prev, ...patch };
      if (patch.year !== undefined && patch.year !== prev.year) {
        // Al cambiar el año, el base pasa al anterior y el rango se ajusta al año.
        next.baseYear = patch.year - 1;
        const cur = Number(getTodayYmdGuatemala().slice(5, 7));
        const closed = patch.year < currentYear;
        next.toMonth = closed ? 12 : patch.year === currentYear ? cur : 1;
        next.month = closed ? Math.min(prev.month, 12) : patch.year === currentYear ? Math.min(prev.month, cur) : 1;
        next.fromMonth = 1;
      }
      // Mantiene el rango coherente (Desde <= Hasta).
      if (patch.fromMonth !== undefined && next.fromMonth > next.toMonth) next.toMonth = next.fromMonth;
      if (patch.toMonth !== undefined && next.toMonth < next.fromMonth) next.fromMonth = next.toMonth;
      // Fechas específicas: la fecha inicial nunca pasa de la final (se arrastra la otra)
      if (patch.from !== undefined && next.to && next.from > next.to) next.to = next.from;
      if (patch.to !== undefined && next.from && next.to < next.from) next.from = next.to;
      if (patch.baseFrom !== undefined && next.baseTo && next.baseFrom > next.baseTo) next.baseTo = next.baseFrom;
      if (patch.baseTo !== undefined && next.baseFrom && next.baseTo < next.baseFrom) next.baseFrom = next.baseTo;
      if (patch.preset === "LAST_YEAR") {
        next.baseFrom = sameDateLastYear(next.from);
        next.baseTo = sameDateLastYear(next.to);
      } else if (patch.preset === "PREVIOUS") {
        Object.assign(next, previousPeriod(next.from, next.to));
      }
      delete next.preset;
      if (patch.siteIds !== undefined) next.siteIds = normalizeSiteIds(patch.siteIds);
      return next;
    });
  }, [currentYear]);

  const activeSiteNames = useMemo(() => {
    if (!filters.siteIds.length) return "";
    const names = filters.siteIds.map((id) => (sites.find((s) => s.id === id) || {}).name).filter(Boolean);
    return names.length <= 3 ? names.join(", ") : `${names.length} kioscos seleccionados`;
  }, [filters.siteIds, sites]);

  // Mes que se exporta: el del tab activo (en Resumen, el último mes del rango; con fechas específicas, el de la fecha final).
  const customSummary = activeTab === "resumen" && filters.mode === "CUSTOM";
  const exportMonth = customSummary
    ? Number(filters.to.slice(5, 7))
    : activeTab === "resumen"
    ? filters.toMonth
    : filters.month;
  const exportYear = customSummary ? Number(filters.to.slice(0, 4)) : filters.year;

  const handleExcel = async () => {
    setBusy("xlsx");
    setNotice(null);
    try {
      if (activeTab === "inventario") {
        const stockFile = exportStockValueExcel(await getKioskStockValue({ siteIds: filters.siteIds }));
        setNotice({ color: "success", text: `Excel generado: ${stockFile}` });
        return;
      }
      if (activeTab === "proyeccion") {
        const [monthEnd, nextYear] = await Promise.all([
          getKioskMonthEndForecast({ siteIds: filters.siteIds }),
          getKioskNextYearForecast({ siteIds: filters.siteIds }),
        ]);
        const forecastFile = exportForecastExcel({ monthEnd, nextYear });
        setNotice({ color: "success", text: `Excel generado: ${forecastFile}` });
        return;
      }
      const { siteIds } = filters;
      const year = exportYear;
      const [matrix, prevMatrix, pnl, config] = await Promise.all([
        getKioskDailyMatrix({ year, month: exportMonth, siteIds }),
        // Mismo mes del año anterior para el comparativo por día (si falla, el Excel sale sin comparativo)
        getKioskDailyMatrix({ year: year - 1, month: exportMonth, siteIds }).catch(() => null),
        getKioskPnl({ year, month: exportMonth, siteIds }),
        configQuery.data && year === filters.year
          ? Promise.resolve(configQuery.data)
          : getKioskConfig({ year }).catch(() => null),
      ]);
      const categories = orderFixedCategories(pnl, config?.categories);
      // Categoría de ventas (A/B/C) de cada kiosco, configurada a mano en Costos por kiosco > Sitios
      const siteCategories = {};
      sites.forEach((s) => {
        if (s.salesCategory) siteCategories[s.id] = s.salesCategory;
      });
      const fileName = exportOriginalSheetExcel({
        year,
        month: exportMonth,
        matrix,
        prevMatrix,
        today: new Date().toLocaleDateString("en-CA", { timeZone: "America/Guatemala" }),
        pnl,
        config,
        categories,
        siteCategories,
      });
      setNotice({ color: "success", text: `Excel generado: ${fileName}` });
    } catch (err) {
      setNotice({ color: "danger", text: err.message || "No se pudo generar el Excel." });
    } finally {
      setBusy("");
    }
  };

  const handlePdf = async () => {
    setBusy("pdf");
    setNotice(null);
    try {
      if (activeTab === "inventario") {
        const data = await getKioskStockValue({ siteIds: filters.siteIds });
        const stockPdf = await exportStockValuePdf(data);
        setNotice({ color: "success", text: `PDF generado: ${stockPdf}` });
        return;
      }
      const tab = TABS.find((t) => t.id === activeTab);
      const period =
        activeTab === "proyeccion"
          ? "proyección"
          : customSummary
          ? `${fmtRangeLabel(filters.from, filters.to)} vs ${fmtRangeLabel(filters.baseFrom, filters.baseTo)}`
          : activeTab === "resumen"
          ? `${MONTHS_ES[filters.fromMonth - 1]}–${MONTHS_ES[filters.toMonth - 1]} ${filters.year} vs ${filters.baseYear}`
          : `${MONTHS_ES[filters.month - 1]} ${filters.year}`;
      await downloadElementPdf(tabsRef.current, {
        title: `Finanzas por kiosco · ${tab.label} · ${period}`,
        filename: `Finanzas_Kioscos_${tab.id}_${exportYear}.pdf`,
      });
    } catch (err) {
      setNotice({ color: "danger", text: err.message || "No se pudo generar el PDF." });
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="content kfin">
      <div className="card kfin-shell">
        <div className="card-header kfin-header">
          <div>
            <h4 className="card-title kfin-title">Finanzas por kiosco</h4>
            <p className="kfin-subtitle">
              Ventas, costos, margen y metas por kiosco, con comparativo contra el año anterior.
            </p>
          </div>
          <div className="kfin-export kfin-noprint">
            <KButton
              large
              variant="good"
              onClick={handleExcel}
              disabled={!!busy}
              title="Hoja con el layout original de los Excel de ventas"
            >
              {busy === "xlsx" ? <Spinner size="sm" /> : null} Exportar Excel ·{" "}
              {activeTab === "proyeccion"
                ? "Proyección"
                : activeTab === "inventario"
                ? "Inventario"
                : `${MONTHS_ES[exportMonth - 1]} ${exportYear}`}
            </KButton>
            <KButton large onClick={handlePdf} disabled={!!busy}>
              {busy === "pdf" ? <Spinner size="sm" /> : null} Exportar PDF
            </KButton>
          </div>
        </div>
        <div className="card-body">
          {notice ? (
            <Alert color={notice.color} toggle={() => setNotice(null)} fade={false} className="kfin-noprint">
              {notice.text}
            </Alert>
          ) : null}
          {sitesQuery.error ? (
            <Alert color="warning" fade={false}>
              No se pudo cargar la lista de kioscos ({sitesQuery.error}). El filtro por kiosco no estará disponible.
            </Alert>
          ) : null}

          <Nav tabs className="kfin-tabs kfin-noprint" role="tablist">
            {TABS.map((t) => (
              <NavItem key={t.id}>
                <NavLink
                  href="#"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  className={activeTab === t.id ? "active" : ""}
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab(t.id);
                  }}
                >
                  {t.label}
                </NavLink>
              </NavItem>
            ))}
          </Nav>

          <FinanceFilters
            tab={activeTab}
            filters={filters}
            onChange={updateFilters}
            sites={sites}
            sitesLoading={sitesQuery.loading}
            currentYear={currentYear}
            supervisorData={supervisorsQuery.data}
            supervisorsLoading={supervisorsQuery.loading}
          />

          <div ref={tabsRef} className="kfin-print-area">
            <TabContent activeTab={activeTab}>
              <TabPane tabId="resumen">
                {activeTab === "resumen" && <SummaryTab filters={filters} activeSiteNames={activeSiteNames} />}
              </TabPane>
              <TabPane tabId="pnl">
                {activeTab === "pnl" && <PnlTab filters={filters} config={configQuery.data} />}
              </TabPane>
              <TabPane tabId="diario">{activeTab === "diario" && <DailyMatrixTab filters={filters} />}</TabPane>
              <TabPane tabId="metas">{activeTab === "metas" && <GoalsTab filters={filters} />}</TabPane>
              <TabPane tabId="proyeccion">{activeTab === "proyeccion" && <ForecastTab filters={filters} />}</TabPane>
              <TabPane tabId="inventario">
                {activeTab === "inventario" && <StockValueTab filters={filters} />}
              </TabPane>
            </TabContent>
          </div>
        </div>
      </div>
    </div>
  );
}
