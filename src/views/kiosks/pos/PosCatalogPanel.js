import React, { useMemo, useState } from "react";
import { Alert, Card, CardBody, Input } from "reactstrap";
import {
  buildCategoryOptions,
  buildColorOptions,
  filterPosInventory,
  formatCurrency,
  formatQty,
  getColorSwatch,
  groupInventoryByProduct,
  POS_CATALOG_VIEWS,
  POS_COLOR_SWATCHES,
  posVariantNeedsSizePick,
  posVariantStockQty,
  posVariantChipLabel,
  normalizePosHardwareCondition,
  resolvePosProductImageUrl,
  variantLineKeyFor,
  sortPackagingInventory,
  isEntrecuerosPosMode,
  ENTRECUEROS_CATALOG_GROUPS,
  listEntrecuerosPriceTiers,
  buildBrandOptions,
} from "./posUtils";
import { PRODUCT_AUDIENCE_OPTIONS } from "utils/productAudienceHelper";
import { entrecuerosPosCanAddItem } from "utils/kioskPackagingHelper";

function PosCatalogPanel({
  inventory,
  productSearch,
  onSearchChange,
  catalogView,
  onCatalogViewChange,
  categoryFilter,
  onCategoryFilterChange,
  audienceFilter,
  onAudienceFilterChange,
  colorFilter,
  onColorFilterChange,
  cartQtyByColorKey,
  onAddProduct,
  onPickSizedVariant,
  posMode = "STANDARD",
}) {
  const entrecueros = isEntrecuerosPosMode({ posMode });
  const [catalogGroup, setCatalogGroup] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const catalogInventory = useMemo(() => {
    if (!entrecueros) return inventory;
    return (inventory || []).filter((item) => entrecuerosPosCanAddItem(true, item));
  }, [inventory, entrecueros]);
  const effectiveCatalogView = entrecueros ? "PRODUCTS" : catalogView;
  const categoryOptions = useMemo(() => buildCategoryOptions(catalogInventory), [catalogInventory]);
  const colorOptions = useMemo(() => buildColorOptions(catalogInventory), [catalogInventory]);
  const brandOptions = useMemo(() => buildBrandOptions(catalogInventory), [catalogInventory]);
  const isPackagingView = effectiveCatalogView === "PACKAGING";

  const filteredInventory = useMemo(
    () =>
      filterPosInventory(catalogInventory, {
        search: productSearch,
        categoryFilter: entrecueros ? "" : categoryFilter,
        audienceFilter,
        colorFilter,
        catalogView: effectiveCatalogView,
        catalogGroup: entrecueros ? catalogGroup : "",
        brandFilter: entrecueros ? brandFilter : "",
      }),
    [catalogInventory, productSearch, categoryFilter, audienceFilter, colorFilter, effectiveCatalogView, catalogGroup, brandFilter, entrecueros]
  );

  const groupedProducts = useMemo(
    () => groupInventoryByProduct(filteredInventory),
    [filteredInventory]
  );

  const packagingItems = useMemo(
    () => sortPackagingInventory(filteredInventory),
    [filteredInventory]
  );

  const handleCategoryClick = (option) => {
    if (option.disabled || option.id == null) return;
    const next = String(categoryFilter) === String(option.id) ? "" : String(option.id);
    onCategoryFilterChange(next);
  };

  const handleColorClick = (color, disabled) => {
    if (disabled) return;
    const next = colorFilter === color ? "" : color;
    onColorFilterChange(next);
  };

  const handleCatalogViewChange = (nextView) => {
    onCatalogViewChange(nextView);
    if (nextView === "PACKAGING") {
      onCategoryFilterChange("");
      onAudienceFilterChange("");
      onColorFilterChange("");
      setCatalogGroup("");
      setBrandFilter("");
    }
  };

  const handleAddProduct = (item) => {
    if (!entrecuerosPosCanAddItem(entrecueros, item)) return;
    onAddProduct(item);
  };

  const handlePickSizedVariant = (variant) => {
    if (!entrecuerosPosCanAddItem(entrecueros, variant)) return;
    onPickSizedVariant(variant);
  };

  const resultCount = isPackagingView ? packagingItems.length : groupedProducts.length;
  const hasActiveFilters = Boolean(
    String(productSearch || "").trim() || categoryFilter || audienceFilter || colorFilter || catalogGroup || brandFilter
  );
  // Si la búsqueda deja una sola opción con stock, Enter la agrega sin tocar la pantalla.
  const sellable = filteredInventory.filter((item) => posVariantStockQty(item) > 0);
  const singleVariant =
    String(productSearch || "").trim() && sellable.length === 1 ? sellable[0] : null;

  const clearAllFilters = () => {
    onSearchChange("");
    onCategoryFilterChange("");
    onAudienceFilterChange("");
    onColorFilterChange("");
    setCatalogGroup("");
    setBrandFilter("");
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === "Escape") {
      onSearchChange("");
      return;
    }
    if (e.key !== "Enter" || !singleVariant) return;
    e.preventDefault();
    if (!isPackagingView && posVariantNeedsSizePick(singleVariant)) {
      handlePickSizedVariant(singleVariant);
    } else {
      handleAddProduct(singleVariant);
    }
    onSearchChange("");
  };

  return (
    <Card className="kiosk-pos-block kiosk-pos-catalog">
      <CardBody>
        <div className="kiosk-pos-search-wrap">
          <i className="nc-icon nc-zoom-split" />
          <Input
            className="kiosk-pos-search-input"
            value={productSearch}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            autoFocus
            autoComplete="off"
            placeholder={isPackagingView ? "Buscar empaque SUM-…" : "Buscar código, nombre o color"}
          />
          {productSearch ? (
            <button
              type="button"
              className="kiosk-pos-search-clear"
              onClick={() => onSearchChange("")}
              title="Borrar búsqueda (Esc)"
              aria-label="Borrar búsqueda"
            >
              ×
            </button>
          ) : null}
        </div>
        {hasActiveFilters && (
          <div className="kiosk-pos-search-summary">
            <span>
              {resultCount === 1 ? "1 resultado" : `${resultCount} resultados`}
              {singleVariant ? " · Enter para agregarlo" : ""}
            </span>
            <button type="button" className="kiosk-pos-search-reset" onClick={clearAllFilters}>
              Quitar filtros
            </button>
          </div>
        )}

        {!entrecueros && (
          <div className="kiosk-pos-filter-row">
            <span className="kiosk-pos-filter-label">Vista</span>
            <div className="kiosk-pos-chips">
              {POS_CATALOG_VIEWS.map((option) => (
                <button
                  key={`view-${option.value}`}
                  type="button"
                  className={`kiosk-pos-chip ${catalogView === option.value ? "active" : ""}`}
                  onClick={() => handleCatalogViewChange(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {!isPackagingView && (
          <>
            <div className="kiosk-pos-filter-row">
              <span className="kiosk-pos-filter-label">{entrecueros ? "Variante" : "Categoría"}</span>
              <div className="kiosk-pos-chips">
                <button
                  type="button"
                  className={`kiosk-pos-chip ${entrecueros ? (!catalogGroup ? "active" : "") : (!categoryFilter ? "active" : "")}`}
                  onClick={() => {
                    if (entrecueros) setCatalogGroup("");
                    else onCategoryFilterChange("");
                  }}
                >
                  Todas
                </button>
                {entrecueros
                  ? ENTRECUEROS_CATALOG_GROUPS.map((option) => (
                    <button
                      key={`ec-group-${option.value}`}
                      type="button"
                      className={`kiosk-pos-chip ${catalogGroup === option.value ? "active" : ""}`}
                      onClick={() =>
                        setCatalogGroup(catalogGroup === option.value ? "" : option.value)
                      }
                    >
                      {option.label}
                    </button>
                  ))
                  : categoryOptions.map((option) => (
                    <button
                      key={`cat-${option.label}-${option.id || "none"}`}
                      type="button"
                      className={`kiosk-pos-chip ${
                        option.id != null && String(categoryFilter) === String(option.id) ? "active" : ""
                      } ${option.disabled ? "disabled" : ""}`}
                      onClick={() => handleCategoryClick(option)}
                      disabled={option.disabled}
                    >
                      {option.label}
                    </button>
                  ))}
              </div>
            </div>

            {entrecueros ? (
              <div className="kiosk-pos-filter-row">
                <span className="kiosk-pos-filter-label">Marca</span>
                <div className="kiosk-pos-chips">
                  <button
                    type="button"
                    className={`kiosk-pos-chip ${!brandFilter ? "active" : ""}`}
                    onClick={() => setBrandFilter("")}
                  >
                    Todas
                  </button>
                  <button
                    type="button"
                    className={`kiosk-pos-chip ${brandFilter === "NONE" ? "active" : ""}`}
                    onClick={() => setBrandFilter(brandFilter === "NONE" ? "" : "NONE")}
                  >
                    Sin marca
                  </button>
                  {brandOptions.map((option) => (
                    <button
                      key={`brand-${option.value}`}
                      type="button"
                      className={`kiosk-pos-chip ${brandFilter === option.value ? "active" : ""} ${
                        option.disabled ? "disabled" : ""
                      }`}
                      onClick={() => {
                        if (option.disabled) return;
                        setBrandFilter(brandFilter === option.value ? "" : option.value);
                      }}
                      disabled={option.disabled}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="kiosk-pos-filter-row">
              <span className="kiosk-pos-filter-label">Línea</span>
              <div className="kiosk-pos-chips">
                <button
                  type="button"
                  className={`kiosk-pos-chip ${!audienceFilter ? "active" : ""}`}
                  onClick={() => onAudienceFilterChange("")}
                >
                  Todas
                </button>
                {PRODUCT_AUDIENCE_OPTIONS.map((option) => (
                  <button
                    key={`aud-${option.value}`}
                    type="button"
                    className={`kiosk-pos-chip ${
                      audienceFilter === option.value ? "active" : ""
                    }`}
                    onClick={() =>
                      onAudienceFilterChange(audienceFilter === option.value ? "" : option.value)
                    }
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="kiosk-pos-filter-row mb-3">
              <span className="kiosk-pos-filter-label">Color</span>
              <div className="kiosk-pos-chips">
                <button
                  type="button"
                  className={`kiosk-pos-chip ${!colorFilter ? "active" : ""}`}
                  onClick={() => onColorFilterChange("")}
                >
                  Todos los colores
                </button>
                {colorOptions.map(({ color, disabled }) => {
                  const swatch = POS_COLOR_SWATCHES[color] || "#ccc";
                  return (
                    <button
                      key={`color-${color}`}
                      type="button"
                      className={`kiosk-pos-chip ${colorFilter === color ? "active" : ""} ${
                        disabled ? "disabled" : ""
                      }`}
                      onClick={() => handleColorClick(color, disabled)}
                      disabled={disabled}
                    >
                      <span className="kiosk-pos-color-dot" style={{ backgroundColor: swatch }} />
                      {color}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {isPackagingView && (
          <Alert color="info" className="py-2 mb-3">
            Empaques <strong>SUM-</strong> con precio de catálogo. Solo se pueden vender si hay stock en el kiosko.
          </Alert>
        )}

        {filteredInventory.length === 0 && (
          <Alert color="warning" className="mb-3">
            {isPackagingView
              ? "No hay empaques SUM- con stock en el kiosko."
              : "No hay productos con stock disponible para los filtros actuales."}
          </Alert>
        )}

        {isPackagingView ? (
          <div className="kiosk-pos-packaging-grid">
            {packagingItems.map((item) => {
              const variantKey = variantLineKeyFor(item.productId, item.colorId, item.hardwareCondition);
              const qtyInCart = cartQtyByColorKey[variantKey] || 0;
              const stock = posVariantStockQty(item);
              const outOfStock = stock <= 0;
              const stockLow = stock > 0 && stock <= 3;
              const price = Number(item.suggestedUnitPrice || 0);

              return (
                <button
                  key={variantKey}
                  type="button"
                  className={`kiosk-pos-packaging-card ${outOfStock ? "disabled" : ""}`}
                  onClick={outOfStock ? undefined : () => handleAddProduct(item)}
                  disabled={outOfStock}
                  title={
                    outOfStock
                      ? `${item.productCode} · Sin stock en kiosko`
                      : `${item.productCode} · Stock: ${formatQty(stock)} · ${formatCurrency(price)}`
                  }
                >
                  {qtyInCart > 0 && (
                    <span className="kiosk-pos-qty-badge">{formatQty(qtyInCart)}</span>
                  )}
                  <div className="kiosk-pos-packaging-code">{item.productCode}</div>
                  <div className="kiosk-pos-item-name">{item.productName}</div>
                  <div className="kiosk-pos-item-price">{formatCurrency(price)}</div>
                  <div
                    className={`kiosk-pos-packaging-stock ${
                      outOfStock ? "out" : stockLow ? "low" : ""
                    }`}
                  >
                    {outOfStock ? "Sin stock" : `Stock: ${formatQty(stock)}`}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="kiosk-pos-inventory-grid">
            {groupedProducts.map((group) => {
              const imageUrl = resolvePosProductImageUrl(group, { entreCueros: entrecueros });
              const groupKey = group.groupKey || group.productId;

              return (
                <div key={groupKey} className="kiosk-pos-product-card">
                  {imageUrl ? (
                    <img src={imageUrl} alt={group.productName} className="kiosk-pos-product-image" loading="lazy" decoding="async" />
                  ) : (
                    <div className="kiosk-pos-product-placeholder">
                      <i className="nc-icon nc-image" />
                    </div>
                  )}
                  <div className="kiosk-pos-product-code">{group.productCode}</div>
                  <div className="kiosk-pos-item-name">{group.productName}</div>
                  <div className="kiosk-pos-item-price">{formatCurrency(group.suggestedUnitPrice)}</div>
                  {entrecueros && listEntrecuerosPriceTiers(group).length > 1 && (
                    <div className="kiosk-pos-item-tiers">
                      {listEntrecuerosPriceTiers(group).map((tier) => (
                        <span key={`tier-${groupKey}-${tier.minQty}`}>
                          {tier.label} {formatCurrency(tier.unitPrice)}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="kiosk-pos-variant-chips">
                    {group.variants.map((variant) => {
                      const variantKey = variantLineKeyFor(
                        variant.productId,
                        variant.colorId,
                        variant.hardwareCondition
                      );
                      const needsSize = posVariantNeedsSizePick(variant);
                      const qtyInCart = cartQtyByColorKey[variantKey] || 0;
                      const stock = posVariantStockQty(variant);
                      const stockLow = stock <= 3;
                      const outOfStock = stock <= 0;
                      const chipLabel = posVariantChipLabel(variant, group.variants, { entreCueros: entrecueros });
                      const swatch = getColorSwatch(variant.colorName);
                      const hardwareHint = variant.hardwareLabel || "";

                      return (
                        <button
                          key={variantKey}
                          type="button"
                          className={`kiosk-pos-variant-chip ${needsSize ? "needs-size" : ""} ${
                            stockLow ? "low-stock" : ""
                          } ${outOfStock ? "disabled" : ""} ${
                            !entrecueros && normalizePosHardwareCondition(variant.hardwareCondition) === "VIEJO"
                              ? "hardware-viejo"
                              : ""
                          }`}
                          onClick={
                            outOfStock
                              ? undefined
                              : () =>
                                  needsSize ? handlePickSizedVariant(variant) : handleAddProduct(variant)
                          }
                          disabled={outOfStock}
                          title={`${chipLabel} · Stock: ${formatQty(stock)}${
                            hardwareHint ? ` · ${hardwareHint}` : ""
                          }${needsSize ? " · Toca para elegir talla" : ""}${
                            outOfStock ? " · Sin stock para venta" : ""
                          }`}
                        >
                          {qtyInCart > 0 && (
                            <span className="kiosk-pos-qty-badge">{formatQty(qtyInCart)}</span>
                          )}
                          <span className="kiosk-pos-color-dot" style={{ backgroundColor: swatch }} />
                          <span className="kiosk-pos-variant-chip-label">{chipLabel}</span>
                          <span className="kiosk-pos-variant-chip-stock">
                            {needsSize ? "Talla" : formatQty(stock)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export default PosCatalogPanel;
