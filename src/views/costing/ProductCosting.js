import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardBody, Nav, NavItem, NavLink, Alert, Spinner } from "reactstrap";
import { getProductCosts } from "services/productCostingService";
import { fmtMoney, fmtPct, fmtDateEs } from "utils/financeFormat";
import { summarize } from "./costingModel";
import CostingSettingsTab from "./CostingSettingsTab";
import CostingProductsTab from "./CostingProductsTab";
import CostingMaterialsTab from "./CostingMaterialsTab";
import CostingVersionsTab from "./CostingVersionsTab";
import CostingRecipesTab from "./CostingRecipesTab";
import "views/kiosks/finance/KioskFinance.css";
import "./costing.css";

const TABS = [
  { key: "products", label: "Costo por producto" },
  { key: "settings", label: "Cuero y mano de obra" },
  { key: "materials", label: "Materiales" },
  { key: "recipes", label: "Recetas en lote" },
  { key: "versions", label: "Versiones guardadas" },
];

/**
 * Costeo de productos: un solo lugar para ajustar cuero (promedio de proveedores), mano de obra y costo de
 * materiales, ver el costo de cada producto y guardar una versión con fecha. El costo de lo vendido de kioscos
 * (dashboard de ventas, Finanzas y su Excel) usa la versión vigente en la fecha de cada venta.
 */
export default function ProductCosting() {
  const [tab, setTab] = useState("products");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await getProductCosts());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const notify = useCallback((message, tone = "success") => setNotice({ message, tone }), []);

  const settings = data?.settings;
  const products = useMemo(() => data?.products || [], [data]);
  const stats = useMemo(() => summarize(products), [products]);
  const current = settings?.currentVersion;

  return (
    <div className="content">
      <div className="kfin cst">
        <Card className="kfin-shell">
          <CardBody>
            <header className="kfin-header">
              <div>
                <h4 className="kfin-title">Costeo de productos</h4>
                <p className="kfin-subtitle">
                  Ajusta el cuero, la mano de obra, los materiales y las recetas; revisa el costo de cada producto y guarda una versión
                  para que el costo de lo vendido de los kioscos use los costos nuevos.
                </p>
              </div>
            </header>

            {notice ? (
              <Alert color={notice.tone} className="mt-3 mb-0" toggle={() => setNotice(null)}>
                {notice.message}
              </Alert>
            ) : null}
            {error ? (
              <Alert color="danger" className="mt-3 mb-0">
                {error}
              </Alert>
            ) : null}

            {settings ? (
              <>
                <div className="kfin-kpis mt-3">
                  <Kpi
                    label="Cuero de bolsas y demás"
                    value={`${fmtMoney(settings.leatherAverage)} /pie²`}
                    note={
                      settings.leatherDefault
                        ? "Precio por defecto: captura tus proveedores"
                        : `${(settings.leatherPrices || []).filter((p) => p.active && !p.cincho).length} proveedores · lista`
                    }
                  />
                  <Kpi
                    label="Cuero de cinchos"
                    value={`${fmtMoney(settings.cinchoLeatherAverage)} /pie²`}
                    note={
                      settings.cinchoLeatherDefault
                        ? "Sin proveedor de cinchos: usa el de bolsas"
                        : `${(settings.leatherPrices || []).filter((p) => p.active && p.cincho).length} proveedores · lista`
                    }
                  />
                  <Kpi label="Hora de mesas" value={fmtMoney(settings.labor.hourlyMesas)} note="Mano de obra por hora" />
                  <Kpi label="Hora de cinchos" value={fmtMoney(settings.labor.hourlyCinchos)} note={settings.labor.cinchosSource} />
                  <Kpi
                    label="Costo / precio"
                    value={stats.avgPct === null ? "—" : fmtPct(stats.avgPct)}
                    note={`Promedio de ${stats.count} productos · costo prom. ${fmtMoney(stats.avgCost)}`}
                  />
                  <Kpi
                    label="Datos incompletos"
                    value={String(stats.problems)}
                    note="Sin receta, sin tiempo o sin cuero"
                    onClick={() => setTab("products")}
                  />
                </div>

                <VersionBanner current={current} changed={stats.changed} onGo={() => setTab("versions")} />
              </>
            ) : null}

            <Nav tabs className="kfin-tabs" role="tablist">
              {TABS.map((t) => (
                <NavItem key={t.key}>
                  <NavLink
                    className={tab === t.key ? "active" : ""}
                    onClick={() => setTab(t.key)}
                    role="tab"
                    aria-selected={tab === t.key}
                  >
                    {t.label}
                  </NavLink>
                </NavItem>
              ))}
            </Nav>

            <div className="pt-3">
              {loading && !data ? (
                <div className="text-center py-5">
                  <Spinner size="sm" /> Calculando costos…
                </div>
              ) : null}
              {data && tab === "products" ? (
                <CostingProductsTab products={products} settings={settings} onSaved={load} notify={notify} />
              ) : null}
              {data && tab === "settings" ? (
                <CostingSettingsTab settings={settings} onSaved={load} notify={notify} />
              ) : null}
              {data && tab === "materials" ? <CostingMaterialsTab onSaved={load} notify={notify} /> : null}
              {data && tab === "recipes" ? <CostingRecipesTab onSaved={load} notify={notify} /> : null}
              {data && tab === "versions" ? (
                <CostingVersionsTab settings={settings} changed={stats.changed} onSaved={load} notify={notify} />
              ) : null}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function Kpi({ label, value, note, onClick }) {
  return (
    <div
      className="kfin-kpi"
      role={onClick ? "button" : "group"}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (e) => (e.key === "Enter" ? onClick() : null) : undefined}
      aria-label={`${label}: ${value}`}
      style={onClick ? { cursor: "pointer" } : undefined}
    >
      <div className="kfin-kpi-label">{label}</div>
      <div className="kfin-kpi-value cst-kpi-sm">{value}</div>
      {note ? <div className="cst-kpi-note">{note}</div> : null}
    </div>
  );
}

function VersionBanner({ current, changed, onGo }) {
  if (!current) {
    return (
      <div className="cst-banner" role="status">
        <span>
          <b>Aún no hay costos guardados.</b> Mientras no guardes una versión, Finanzas y el dashboard siguen usando el %
          estimado de costo.
        </span>
        <button type="button" className="kfin-btn kfin-btn--good" onClick={onGo}>
          Guardar primera versión
        </button>
      </div>
    );
  }
  if (changed > 0) {
    return (
      <div className="cst-banner" role="status">
        <span>
          <b>{changed} productos</b> tienen un costo distinto al de la versión vigente (desde {fmtDateEs(current.effectiveFrom)}).
          Las ventas siguen usando la versión guardada hasta que guardes una nueva.
        </span>
        <button type="button" className="kfin-btn kfin-btn--good" onClick={onGo}>
          Guardar versión nueva
        </button>
      </div>
    );
  }
  return (
    <div className="cst-banner cst-banner--ok" role="status">
      <span>
        Costos al día: la versión vigente desde <b>{fmtDateEs(current.effectiveFrom)}</b> coincide con los costos actuales.
      </span>
    </div>
  );
}
