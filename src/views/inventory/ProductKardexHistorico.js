import React, { useCallback, useEffect, useMemo, useState } from "react";
import Select from "react-select";
import KardexPanel from "components/kardex/KardexPanel";
import { getProductKardexHistoricoFilters, getProductKardexPage } from "services/productInventoryService";
import { getProducts } from "services/productService";
import { getLocations } from "services/locationService";
import { fmtNum } from "utils/kardexModel";
import { formatDateTimeGt } from "utils/dateTimeHelper";
import { showError } from "utils/notificationHelper";

const selectStyles = {
  control: (base, state) => ({
    ...base,
    minHeight: 38,
    borderRadius: 8,
    borderColor: state.isFocused ? "#0b6e71" : "#d9e1e8",
    boxShadow: "none",
    "&:hover": { borderColor: "#0b6e71" },
  }),
  menu: (base) => ({ ...base, zIndex: 5 }),
};

/**
 * Kardex histórico de producto: movimientos archivados al limpiar el inventario de bodega, con la línea de corte
 * que dejó cada serie en 0. Solo consulta; ya no cuentan en los saldos actuales. Mismo panel, costos y Excel
 * que los otros kardex.
 */
function ProductKardexHistorico() {
  const [archives, setArchives] = useState([]);
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [archiveReference, setArchiveReference] = useState("");
  const [locationId, setLocationId] = useState("");
  const [productId, setProductId] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [filterData, productList, locationList] = await Promise.all([
          getProductKardexHistoricoFilters(),
          getProducts().catch(() => []),
          getLocations().catch(() => []),
        ]);
        setArchives(filterData?.archives || []);
        setProducts(Array.isArray(productList) ? productList : []);
        setLocations(Array.isArray(locationList) ? locationList : []);
      } catch (err) {
        showError(err.message || "No se pudieron cargar los filtros del kardex histórico.");
      }
    })();
  }, []);

  const fetchPage = useCallback(
    (params, signal) =>
      getProductKardexPage({ ...params, scope: "ARCHIVED", productId, locationId, archiveReference }, signal),
    [productId, locationId, archiveReference]
  );
  const queryKey = `h:${archiveReference}|${locationId}|${productId}`;

  const lastArchive = useMemo(
    () => archives.reduce((a, b) => (!a || String(b.archivedAt) > String(a.archivedAt) ? b : a), null),
    [archives]
  );
  const productOptions = useMemo(
    () => products.map((p) => ({ value: String(p.id), label: `${p.code || ""} — ${p.name || ""}`.replace(/^ — /, "") })),
    [products]
  );
  const locationOptions = useMemo(
    () => locations.map((l) => ({ value: String(l.id), label: l.name || l.code })),
    [locations]
  );

  const toolbar = (
    <div className="kdx-filters">
      <div className="kdx-field">
        <label htmlFor="kh-archive">Limpieza</label>
        <select id="kh-archive" value={archiveReference} onChange={(e) => setArchiveReference(e.target.value)}>
          <option value="">Todas</option>
          {archives.map((a) => (
            <option key={a.archiveReference} value={a.archiveReference}>
              {a.archiveReference} · {fmtNum(a.movements)} mov.
            </option>
          ))}
        </select>
      </div>
      <div className="kdx-field kdx-grow">
        <label htmlFor="kh-location">Ubicación</label>
        <Select
          inputId="kh-location"
          isClearable
          isSearchable
          placeholder="Todas las ubicaciones"
          noOptionsMessage={() => "Sin resultados"}
          options={locationOptions}
          value={locationOptions.find((o) => o.value === String(locationId)) || null}
          onChange={(o) => setLocationId(o ? o.value : "")}
          styles={selectStyles}
        />
      </div>
      <div className="kdx-field kdx-grow">
        <label htmlFor="kh-product">Producto</label>
        <Select
          inputId="kh-product"
          isClearable
          isSearchable
          placeholder="Todos los productos"
          noOptionsMessage={() => "Sin resultados"}
          options={productOptions}
          value={productOptions.find((o) => o.value === String(productId)) || null}
          onChange={(o) => setProductId(o ? o.value : "")}
          styles={selectStyles}
        />
      </div>
    </div>
  );

  const banner = (
    <div className="kdx-banner">
      <span>
        {archives.length
          ? `${fmtNum(archives.length)} ${archives.length === 1 ? "limpieza archivada" : "limpiezas archivadas"}; la última el ${formatDateTimeGt(lastArchive?.archivedAt)}. Cada serie cierra con una línea «Corte de inventario» que la deja en 0.`
          : "Todavía no hay limpiezas archivadas."}
      </span>
    </div>
  );

  return (
    <KardexPanel
      title="Kardex histórico de producto terminado"
      subtitle="Movimientos archivados al limpiar el inventario de bodega, con su valor al costo vigente en cada fecha. Solo consulta: ya no cuentan en los saldos actuales."
      fetchPage={fetchPage}
      queryKey={queryKey}
      toolbar={toolbar}
      banner={banner}
      showItem
      itemKind="product"
      showName
      showLocation
      itemLabel="Producto"
      fileName="kardex_historico"
    />
  );
}

export default ProductKardexHistorico;
