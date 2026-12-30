import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Input,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Spinner,
  Table,
} from "reactstrap";
import { useNavigate } from "react-router-dom";
import {
  deleteSalesHistoryPeriod,
  downloadSalesHistoryTemplate,
  getSalesHistoryOrderSuggestion,
  getSalesHistoryPeriods,
  importSalesHistory,
} from "services/salesHistoryService";
import { showError, showSuccess } from "utils/notificationHelper";
import {
  MONTH_NAMES,
  buildHistoryOrder,
  defaultHistoryPeriod,
  lineKey,
  quantityFor,
} from "./salesHistoryOrderUtils";
import StopOrderModal from "components/production/StopOrderModal";
import "./SalesHistoryOrder.css";

const COVERAGE_OPTIONS = [
  { value: 1, label: "Solo el mes" },
  { value: 1.5, label: "Mes y medio" },
  { value: 2, label: "2 meses" },
  { value: 3, label: "3 meses" },
];

const TREND_LABEL = {
  SUBE: { text: "Se vende más ahora", className: "sho-trend-up" },
  BAJA: { text: "Se vende menos ahora", className: "sho-trend-down" },
  NUEVO: { text: "No estaba en el historial", className: "sho-trend-new" },
  SIN_VENTA_RECIENTE: { text: "Sin venta reciente", className: "sho-trend-down" },
};

const fmt = (value) => (Number(value) || 0).toLocaleString("es-GT");

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Orden de producción sugerida con el historial de un mes que el sistema no tiene (p. ej. enero 2026 para
 * producir enero 2027). Se sube el Excel de lo vendido, el sistema lo compara con la existencia de bodega y
 * kioscos y con lo que ya está en producción, y propone cuánto producir. La orden se abre ya cargada en
 * Órdenes de producción, donde se revisa y se guarda.
 */
function SalesHistoryOrder() {
  const navigate = useNavigate();
  const fileInput = useRef(null);
  const initial = useMemo(() => defaultHistoryPeriod(), []);
  const [year, setYear] = useState(initial.year);
  const [month, setMonth] = useState(initial.month);
  const [growthPercent, setGrowthPercent] = useState("0");
  const [coverageMonths, setCoverageMonths] = useState(1);
  // Lo que ya hay en kioscos es un aviso: solo resta si el usuario lo pide.
  const [countKioskStock, setCountKioskStock] = useState(false);
  const [useRecentWhenHigher, setUseRecentWhenHigher] = useState(false);

  const [periods, setPeriods] = useState([]);
  const [suggestion, setSuggestion] = useState(null);
  const [loading, setLoading] = useState(false);
  const [edits, setEdits] = useState({});
  const [search, setSearch] = useState("");
  const [onlyToProduce, setOnlyToProduce] = useState(true);

  const [preview, setPreview] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  // Lo que la persona elige para las filas que no cuadraron: clave del archivo → id del sistema ("0" = omitir).
  const [productFixes, setProductFixes] = useState({});
  const [colorFixes, setColorFixes] = useState({});

  const periodLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const targetLabel = `${MONTH_NAMES[month - 1]} ${year + 1}`;
  const currentPeriod = periods.find((p) => p.periodYear === year && p.periodMonth === month) || null;
  const growthNumber = Number(growthPercent);
  const growthValid = growthPercent !== "" && Number.isFinite(growthNumber) && growthNumber >= -90 && growthNumber <= 500;

  const [stopTarget, setStopTarget] = useState(null);

  const loadPeriods = useCallback(async () => {
    try {
      setPeriods((await getSalesHistoryPeriods()) || []);
    } catch (error) {
      showError(error.message);
    }
  }, []);

  // keepEdits === true: recarga tras parar una orden, sin borrar lo que ya se escribió en «A producir».
  const loadSuggestion = useCallback(async (keepEdits) => {
    if (!growthValid) return;
    setLoading(true);
    try {
      const data = await getSalesHistoryOrderSuggestion({
        year,
        month,
        growthPercent: growthNumber,
        coverageMonths,
        useRecentWhenHigher,
        countKioskStock,
      });
      setSuggestion(data);
      if (keepEdits !== true) setEdits({});
    } catch (error) {
      showError(error.message);
    } finally {
      setLoading(false);
    }
  }, [year, month, growthNumber, growthValid, coverageMonths, useRecentWhenHigher, countKioskStock]);

  useEffect(() => {
    loadPeriods();
  }, [loadPeriods]);

  useEffect(() => {
    const timer = setTimeout(loadSuggestion, 350);
    return () => clearTimeout(timer);
  }, [loadSuggestion]);

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const result = await importSalesHistory(file, { year, month, apply: false });
      setPreview(result);
      setPreviewFile(file);
      setProductFixes({});
      setColorFixes({});
    } catch (error) {
      showError(error.message);
    } finally {
      setUploading(false);
    }
  };

  const confirmImport = async () => {
    if (!previewFile) return;
    setUploading(true);
    try {
      const toIds = (fixes) =>
        Object.fromEntries(
          Object.entries(fixes)
            .filter(([, value]) => value !== "")
            .map(([key, value]) => [key, Number(value)])
        );
      const result = await importSalesHistory(previewFile, {
        year,
        month,
        apply: true,
        corrections: { products: toIds(productFixes), colors: toIds(colorFixes) },
      });
      showSuccess(`Historial de ${periodLabel} guardado: ${fmt(result.totalUnits)} unidades.`);
      setPreview(null);
      setPreviewFile(null);
      await loadPeriods();
      await loadSuggestion();
    } catch (error) {
      showError(error.message);
    } finally {
      setUploading(false);
    }
  };

  const handleDeletePeriod = async () => {
    if (!currentPeriod) return;
    if (!window.confirm(`¿Borrar el historial de ${periodLabel}? Podrás subirlo de nuevo.`)) return;
    try {
      await deleteSalesHistoryPeriod(currentPeriod.id);
      showSuccess("Historial borrado.");
      await loadPeriods();
      await loadSuggestion();
    } catch (error) {
      showError(error.message);
    }
  };

  const handleTemplate = async () => {
    try {
      await downloadSalesHistoryTemplate();
    } catch (error) {
      showError(error.message);
    }
  };

  const lines = useMemo(() => suggestion?.lines || [], [suggestion]);

  const unmatchedProducts = preview?.unmatchedProducts || [];
  const unmatchedColors = preview?.unmatchedColors || [];
  const pendingFixes =
    unmatchedProducts.filter((item) => !productFixes[item.key]).length +
    unmatchedColors.filter((item) => !colorFixes[item.key]).length;
  const hasFixes = Object.values(productFixes).some(Boolean) || Object.values(colorFixes).some(Boolean);

  const renderFixSelect = (item, fixes, setFixes, allOptions, label) => {
    const suggestedIds = new Set((item.suggestions || []).map((option) => option.id));
    const optionText = (option) => (option.code ? `${option.code} · ${option.name}` : option.name);
    return (
      <Input
        type="select"
        bsSize="sm"
        className={fixes[item.key] ? "sho-fix-done" : ""}
        value={fixes[item.key] ?? ""}
        onChange={(e) => setFixes((prev) => ({ ...prev, [item.key]: e.target.value }))}
        aria-label={label}
      >
        <option value="">Elegir…</option>
        {item.suggestions?.length > 0 ? (
          <optgroup label="Parecidos">
            {item.suggestions.map((option) => (
              <option key={`s-${option.id}`} value={option.id}>
                {optionText(option)}
              </option>
            ))}
          </optgroup>
        ) : null}
        <option value="0">Omitir (no guardar estas filas)</option>
        <optgroup label="Todos">
          {(allOptions || [])
            .filter((option) => !suggestedIds.has(option.id))
            .map((option) => (
              <option key={option.id} value={option.id}>
                {optionText(option)}
              </option>
            ))}
        </optgroup>
      </Input>
    );
  };

  const visibleLines = useMemo(() => {
    const term = search.trim().toLowerCase();
    return lines.filter((line) => {
      if (onlyToProduce && quantityFor(line, edits) <= 0) return false;
      if (!term) return true;
      return `${line.productCode || ""} ${line.productName || ""} ${line.colorName || ""}`
        .toLowerCase()
        .includes(term);
    });
  }, [lines, search, onlyToProduce, edits]);

  const totals = useMemo(() => {
    let opk = 0;
    let opc = 0;
    lines.forEach((line) => {
      const quantity = quantityFor(line, edits);
      if (line.cincho) opc += quantity;
      else opk += quantity;
    });
    return { opk, opc, total: opk + opc };
  }, [lines, edits]);

  // Líneas que se van a producir aunque los kioscos ya tengan lo de todo el mes.
  const coveredByKiosks = useMemo(
    () =>
      lines.filter(
        (line) => quantityFor(line, edits) > 0 && line.demand > 0 && (Number(line.kioskStock) || 0) >= line.demand
      ).length,
    [lines, edits]
  );

  const openOrder = (kind) => {
    const prefill = buildHistoryOrder(kind, lines, edits, {
      year,
      month,
      growthPercent: growthNumber,
      coverageMonths,
    });
    navigate("/admin/production-orders", { state: { prefillOrder: prefill } });
  };

  const years = useMemo(() => {
    const now = new Date().getFullYear();
    return [now - 2, now - 1, now];
  }, []);

  return (
    <div className="content sho-page">
      <Card>
        <CardHeader>
          <CardTitle tag="h4">Orden por historial de ventas</CardTitle>
          <p className="sho-subtitle">
            Sube lo que se vendió en un mes que el sistema no tiene y calcula cuánto producir para ese mismo mes
            del año siguiente, descontando lo que ya hay en bodega, en kioscos y en producción.
          </p>
        </CardHeader>
        <CardBody>
          <div className="sho-step">
            <div className="sho-step-title">1. Ventas del mes</div>
            <div className="sho-row">
              <Input
                type="select"
                className="sho-select"
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                aria-label="Mes del historial"
              >
                {MONTH_NAMES.map((name, index) => (
                  <option key={name} value={index + 1}>
                    {capitalize(name)}
                  </option>
                ))}
              </Input>
              <Input
                type="select"
                className="sho-select sho-select-year"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                aria-label="Año del historial"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Input>
              <input
                ref={fileInput}
                type="file"
                accept=".xlsx,.xls"
                className="d-none"
                onChange={handleFile}
                data-testid="sho-file"
              />
              <Button
                color="primary"
                size="sm"
                className="m-0"
                disabled={uploading}
                onClick={() => fileInput.current?.click()}
              >
                {uploading ? <Spinner size="sm" /> : currentPeriod ? "Reemplazar Excel" : "Subir Excel"}
              </Button>
              <Button color="link" size="sm" className="m-0 p-0 sho-link" onClick={handleTemplate}>
                Descargar plantilla
              </Button>
            </div>
            {currentPeriod ? (
              <p className="sho-note">
                Historial de {periodLabel}: <strong>{fmt(currentPeriod.totalUnits)} unidades</strong> en{" "}
                {fmt(currentPeriod.lineCount)} productos
                {currentPeriod.fileName ? ` (${currentPeriod.fileName})` : ""}.{" "}
                <Button color="link" size="sm" className="m-0 p-0 sho-link sho-link-danger" onClick={handleDeletePeriod}>
                  Borrar
                </Button>
              </p>
            ) : (
              <p className="sho-note">
                Todavía no hay historial de {periodLabel}. Sube el Excel con código, producto, color y unidades
                vendidas.
              </p>
            )}
          </div>

          <div className="sho-step">
            <div className="sho-step-title">2. Cómo calcular la orden de {targetLabel}</div>
            <div className="sho-row">
              <label className="sho-field">
                <span>Crecimiento esperado</span>
                <div className="sho-inline">
                  <Input
                    type="number"
                    className="sho-number"
                    value={growthPercent}
                    invalid={!growthValid}
                    onChange={(e) => setGrowthPercent(e.target.value)}
                  />
                  <span>%</span>
                </div>
              </label>
              <label className="sho-field">
                <span>Existencia para cubrir</span>
                <Input
                  type="select"
                  className="sho-select"
                  value={coverageMonths}
                  onChange={(e) => setCoverageMonths(Number(e.target.value))}
                >
                  {COVERAGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Input>
              </label>
              <label className="sho-check">
                <input
                  type="checkbox"
                  checked={countKioskStock}
                  onChange={(e) => setCountKioskStock(e.target.checked)}
                />
                Descontar lo que ya está en kioscos
              </label>
              <label className="sho-check">
                <input
                  type="checkbox"
                  checked={useRecentWhenHigher}
                  onChange={(e) => setUseRecentWhenHigher(e.target.checked)}
                />
                Usar la venta reciente si es mayor
              </label>
            </div>
            <p className="sho-note">
              La venta reciente son los últimos {suggestion?.recentDays || 60} días llevados a un mes. Si incluye
              temporada alta, deja la última casilla sin marcar para no producir de más.
            </p>
          </div>

          {suggestion && !suggestion.hasHistory ? (
            <Alert color="warning" className="py-2 small">
              Sin historial de {periodLabel} la tabla solo muestra la venta reciente; no sugiere cantidades hasta
              que subas el Excel o marques «Usar la venta reciente si es mayor».
            </Alert>
          ) : null}

          {!countKioskStock && coveredByKiosks > 0 ? (
            <Alert color="warning" className="py-2 small">
              <strong>{fmt(coveredByKiosks)} producto(s)</strong> de la orden ya tienen en kioscos lo que se vendió
              en todo el mes. Están marcados en la tabla: se producen igual, a menos que les bajes la cantidad o
              marques «Descontar lo que ya está en kioscos».
            </Alert>
          ) : null}

          <div className="sho-tiles">
            <div className="sho-tile">
              <span className="sho-tile-label">Vendido en {periodLabel}</span>
              <span className="sho-tile-value">{fmt(suggestion?.totalHistory)}</span>
            </div>
            <div className="sho-tile">
              <span className="sho-tile-label">Se necesita</span>
              <span className="sho-tile-value">{fmt(suggestion?.totalDemand)}</span>
            </div>
            <div className="sho-tile">
              <span className="sho-tile-label">Ya hay o viene en producción</span>
              <span className="sho-tile-value">{fmt(suggestion?.totalAvailable)}</span>
            </div>
            <div className="sho-tile sho-tile-accent">
              <span className="sho-tile-label">A producir</span>
              <span className="sho-tile-value">{fmt(totals.total)}</span>
            </div>
          </div>

          <div className="sho-toolbar">
            <Input
              type="search"
              className="sho-search"
              placeholder="Buscar producto o color"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <label className="sho-check">
              <input type="checkbox" checked={onlyToProduce} onChange={(e) => setOnlyToProduce(e.target.checked)} />
              Solo lo que hay que producir
            </label>
            <div className="sho-actions">
              <Button color="primary" size="sm" className="m-0" disabled={totals.opk <= 0} onClick={() => openOrder("OPK")}>
                Abrir OPK sugerida ({fmt(totals.opk)})
              </Button>
              {totals.opc > 0 ? (
                <Button color="primary" outline size="sm" className="m-0" onClick={() => openOrder("OPC")}>
                  Abrir OPC de cinchos ({fmt(totals.opc)})
                </Button>
              ) : null}
            </div>
          </div>

          <div className={`sho-table-wrap${loading ? " is-busy" : ""}`}>
            {loading ? (
              <div className="sho-busy">
                <Spinner color="primary" />
              </div>
            ) : null}
            <Table responsive size="sm" className="sho-table">
              <thead>
                <tr>
                  <th title="A: los que hacen el 80% de la venta. B: hasta el 95%. C: el resto.">Venta</th>
                  <th>Producto</th>
                  <th>Color</th>
                  <th className="text-right">Vendido {capitalize(MONTH_NAMES[month - 1]).slice(0, 3)} {year}</th>
                  <th className="text-right">Reciente / mes</th>
                  <th className="text-right">Bodega</th>
                  <th className="text-right">Kioscos</th>
                  <th className="text-right">En producción</th>
                  <th className="text-right">Se necesita</th>
                  <th className="text-right">A producir</th>
                </tr>
              </thead>
              <tbody>
                {visibleLines.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center sho-empty">
                      {loading
                        ? "Calculando…"
                        : lines.length === 0
                        ? "No hay ventas que mostrar para este mes."
                        : "Nada por producir con estos criterios. Quita «Solo lo que hay que producir» para ver todo."}
                    </td>
                  </tr>
                ) : (
                  visibleLines.map((line) => {
                    const key = lineKey(line);
                    const trend = TREND_LABEL[line.trend];
                    const kioskStock = Number(line.kioskStock) || 0;
                    const kioskWarning =
                      !countKioskStock && line.demand > 0 && kioskStock >= line.demand && quantityFor(line, edits) > 0;
                    return (
                      <tr key={key}>
                        <td>
                          <span className={`sho-abc sho-abc-${line.abc}`}>{line.abc}</span>
                        </td>
                        <td>
                          <strong>{line.productCode}</strong> {line.productName}
                          {line.inactive ? <span className="sho-tag">Inactivo</span> : null}
                          {trend ? <div className={`sho-trend ${trend.className}`}>{trend.text}</div> : null}
                        </td>
                        <td>
                          {line.colorName || "—"}
                          {line.size ? ` · ${line.size}` : ""}
                        </td>
                        <td className="text-right">{fmt(line.historySold)}</td>
                        <td className="text-right">{Math.round(Number(line.recentMonthly) || 0) || "—"}</td>
                        <td className="text-right">{fmt(line.warehouseStock)}</td>
                        <td className="text-right">
                          {kioskWarning ? (
                            <span className="sho-kiosk-warn" title="En kioscos ya hay lo que se vendió en todo el mes">
                              ⚠ {fmt(kioskStock)}
                              <span className="sho-kiosk-warn-text">ya cubre el mes</span>
                            </span>
                          ) : (
                            fmt(kioskStock)
                          )}
                        </td>
                        <td className="text-right">
                          {fmt(line.inProduction)}
                          {(line.orders || []).map((o) => (
                            <div key={o.orderId}>
                              <Button
                                color="link"
                                size="sm"
                                className="p-0"
                                title="Parar esta orden y dejar solo lo que sí sigue"
                                onClick={() =>
                                  setStopTarget({
                                    orderId: o.orderId,
                                    highlight: { productCode: line.productCode, colorName: line.colorName },
                                  })
                                }
                              >
                                {o.code}: {fmt(o.pending)}
                              </Button>
                            </div>
                          ))}
                        </td>
                        <td className="text-right">{fmt(line.demand)}</td>
                        <td className="text-right">
                          <Input
                            type="number"
                            min="0"
                            className="sho-qty"
                            value={edits[key] ?? line.suggested}
                            onChange={(e) => setEdits((prev) => ({ ...prev, [key]: e.target.value }))}
                            aria-label={`A producir ${line.productCode} ${line.colorName || ""}`}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </Table>
          </div>
        </CardBody>
      </Card>

      <Modal isOpen={Boolean(preview)} toggle={() => setPreview(null)} size="lg">
        <ModalHeader toggle={() => setPreview(null)}>Revisar el Excel de {periodLabel}</ModalHeader>
        <ModalBody>
          {preview ? (
            <>
              <p className="mb-2">
                Se reconocieron <strong>{fmt(preview.lines?.length)} productos</strong> con{" "}
                <strong>{fmt(preview.totalUnits)} unidades</strong> vendidas
                {unmatchedProducts.length + unmatchedColors.length > 0 ? ", sin contar lo que falta elegir abajo" : ""}.
                {preview.replacesExisting ? ` Al guardar se reemplaza el historial que ya había de ${periodLabel}.` : ""}
              </p>
              {unmatchedProducts.length === 0 && unmatchedColors.length === 0 && !preview.issues?.length ? (
                <Alert color="success" className="py-2 small mb-0">
                  Todas las filas con venta se reconocieron.
                </Alert>
              ) : null}

              {unmatchedProducts.length > 0 || unmatchedColors.length > 0 ? (
                <Alert color="warning" className="py-2 small">
                  Hay cosas del Excel que no están igual en el sistema. Elige a qué corresponde cada una: el
                  sistema lo recuerda para la próxima vez. Lo que dejes sin elegir no se guarda.
                </Alert>
              ) : null}

              {unmatchedProducts.length > 0 ? (
                <>
                  <h6 className="sho-fix-title">Productos que no se encontraron</h6>
                  <Table size="sm" className="small sho-fix-table">
                    <thead>
                      <tr>
                        <th>En el Excel</th>
                        <th className="text-right">Unidades</th>
                        <th>Corresponde a</th>
                      </tr>
                    </thead>
                    <tbody>
                      {unmatchedProducts.map((item) => (
                        <tr key={item.key}>
                          <td>
                            {item.code && item.code.toLowerCase() !== "pendiente" ? <strong>{item.code} </strong> : null}
                            {item.name}
                            {!item.suggestions?.length ? <div className="sho-fix-hint">Sin parecidos en el sistema</div> : null}
                          </td>
                          <td className="text-right">{fmt(item.units)}</td>
                          <td className="sho-fix-cell">
                            {renderFixSelect(item, productFixes, setProductFixes, preview.products, `Producto para ${item.name}`)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </>
              ) : null}

              {unmatchedColors.length > 0 ? (
                <>
                  <h6 className="sho-fix-title">Colores que no se encontraron</h6>
                  <Table size="sm" className="small sho-fix-table">
                    <thead>
                      <tr>
                        <th>En el Excel</th>
                        <th className="text-right">Unidades</th>
                        <th>Corresponde a</th>
                      </tr>
                    </thead>
                    <tbody>
                      {unmatchedColors.map((item) => (
                        <tr key={item.key}>
                          <td>«{item.text}»</td>
                          <td className="text-right">{fmt(item.units)}</td>
                          <td className="sho-fix-cell">
                            {renderFixSelect(item, colorFixes, setColorFixes, preview.colors, `Color para ${item.text}`)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </>
              ) : null}

              {preview.issues?.length > 0 ? (
                <>
                  <h6 className="sho-fix-title">Filas con otro problema (no se guardan)</h6>
                  <div className="sho-issues">
                    <Table size="sm" className="small mb-0">
                      <thead>
                        <tr>
                          <th>Fila</th>
                          <th>Dice</th>
                          <th>Problema</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.issues.map((issue) => (
                          <tr key={`${issue.sheet}-${issue.row}`}>
                            <td>{issue.row}</td>
                            <td>{issue.text}</td>
                            <td>{issue.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </div>
                </>
              ) : null}
            </>
          ) : null}
        </ModalBody>
        <ModalFooter>
          <Button color="secondary" outline onClick={() => setPreview(null)} disabled={uploading}>
            Cancelar
          </Button>
          {pendingFixes > 0 ? <span className="sho-fix-pending">{pendingFixes} sin elegir</span> : null}
          <Button
            color="primary"
            onClick={confirmImport}
            disabled={uploading || (!preview?.lines?.length && !hasFixes)}
          >
            {uploading ? <Spinner size="sm" /> : pendingFixes > 0 ? "Guardar sin esas filas" : "Guardar historial"}
          </Button>
        </ModalFooter>
      </Modal>

      <StopOrderModal
        orderId={stopTarget ? stopTarget.orderId : null}
        highlight={stopTarget ? stopTarget.highlight : null}
        onClose={() => setStopTarget(null)}
        onChanged={() => loadSuggestion(true)}
      />
    </div>
  );
}

export default SalesHistoryOrder;
