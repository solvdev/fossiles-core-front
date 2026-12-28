import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Col,
  Input,
  Label,
  Nav,
  NavItem,
  NavLink,
  Row,
  TabContent,
  TabPane,
  Table,
} from "reactstrap";
import { useAuth } from "contexts/AuthContext";
import { getKioskPosContext } from "services/kioskPosService";
import {
  authorizeKioskExchange,
  listKioskExchanges,
  listPendingAuthorizations,
  listPendingReintegros,
  rejectKioskExchange,
  voidKioskExchange,
  reintegrateKioskReturn,
} from "services/kioskExchangeService";
import {
  authorizeExtraRequest,
  listPendingExtraRequests,
  rejectExtraRequest,
} from "services/kioskPosExtraService";
import { getKioscoMovimientos } from "services/kioscoInventoryService";
import { formatDateTimeGt } from "utils/dateTimeHelper";
import { showError, showSuccess } from "utils/notificationHelper";
import {
  formatKioscoMovementReference,
  formatKioscoMovementRoute,
  getKioscoMovementSignedQuantity,
} from "utils/kioskMovementHelper";
import {
  buildKioskExchangeSlipPrintHtml,
  buildKioskReturnSlipPrintHtml,
  openExchangeSlipPrintWindow,
} from "utils/kioskExchangeSlipPrint";
import { formatCurrency, formatQty } from "./pos/posUtils";
import "./KioskSales.css";
import PosAdminKioskPicker from "./pos/PosAdminKioskPicker";
import ExchangeSlipWizard from "./returns/ExchangeSlipWizard";
import ExtraRequestsAuthorizationPanel from "./returns/ExtraRequestsAuthorizationPanel";
import SimpleReturnWizard from "./returns/SimpleReturnWizard";
import KioskSlipDetailModal, { SlipStockPill } from "./returns/KioskSlipDetailModal";

const statusBadge = (status) => {
  const normalized = String(status || "").toUpperCase();
  if (normalized === "COMPLETED") return "success";
  if (normalized === "PENDING_AUTHORIZATION") return "warning";
  if (normalized === "PENDING_REINTEGRO") return "info";
  if (normalized === "REINTEGRATED") return "success";
  if (normalized === "REJECTED") return "danger";
  if (normalized === "VOID") return "secondary";
  return "secondary";
};

const statusLabel = (status) => {
  const normalized = String(status || "").toUpperCase();
  if (normalized === "PENDING_AUTHORIZATION") return "Pendiente autorización";
  if (normalized === "PENDING_REINTEGRO") return "Pendiente reintegro";
  if (normalized === "REINTEGRATED") return "Reintegrado a bodega";
  if (normalized === "COMPLETED") return "Completado";
  if (normalized === "REJECTED") return "Rechazado";
  if (normalized === "VOID") return "Anulado";
  return status || "—";
};

const ROW_ACCENT = {
  PENDING_AUTHORIZATION: "#e0a100",
  PENDING_REINTEGRO: "#2f5d9e",
  REJECTED: "#d64545",
  VOID: "#9aa0a6",
};

const rowStyle = (row) => {
  const accent = ROW_ACCENT[String(row?.status || "").toUpperCase()];
  return { cursor: "pointer", boxShadow: accent ? `inset 3px 0 0 ${accent}` : undefined };
};

const formatSlipDate = (value) => (value ? formatDateTimeGt(value) : "—");

/** "Cartera X" o, si la boleta mueve varios productos, "Cartera X +2 más" (el detalle completo va en la impresión). */
const summarizeSlipProducts = (items, fallbackName) => {
  const lines = Array.isArray(items) ? items.filter(Boolean) : [];
  if (lines.length <= 1) return lines[0]?.productName || fallbackName;
  return `${lines[0].productName || fallbackName} +${lines.length - 1} más`;
};

const formatKioskLabel = (row) => {
  const code = row?.kioskCode || "";
  const name = row?.kioskName || row?.locationName || "";
  if (code && name) return `${code} · ${name}`;
  return name || code || "—";
};

const slipMatchesSearch = (row, query) => {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    row.slipNumber,
    row.kioskCode,
    row.kioskName,
    row.originalSaleNumber,
    row.returnedProductName,
    row.returnedProductCode,
    ...(row.returnedItems || []).flatMap((line) => [line.productName, line.productCode]),
    row.givenProductName,
    row.givenProductCode,
    row.reason,
    row.createdByName,
    row.status,
    statusLabel(row.status),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
};

const depositMatchesSearch = (row, query) => {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    row.locationName,
    row.productCode,
    row.productName,
    row.colorName,
    row.reason,
    row.username,
    formatKioscoMovementReference(row),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
};

function KioskReturns() {
  const { hasAnyRole } = useAuth();
  const [activeTab, setActiveTab] = useState("EXCHANGES");
  const [selectedKiosk, setSelectedKiosk] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [posContext, setPosContext] = useState(null);
  const [exchanges, setExchanges] = useState([]);
  const [returns, setReturns] = useState([]);
  const [depositReturns, setDepositReturns] = useState([]);
  const [pendingAuthorizations, setPendingAuthorizations] = useState([]);
  const [pendingExtras, setPendingExtras] = useState([]);
  const [pendingReintegros, setPendingReintegros] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [detailSlip, setDetailSlip] = useState(null);
  const [initialTabChosen, setInitialTabChosen] = useState(false);
  const [exchangeWizardOpen, setExchangeWizardOpen] = useState(false);
  const [returnWizardOpen, setReturnWizardOpen] = useState(false);

  const isAdmin = Boolean(posContext?.admin);
  /** Solo admin/supervisión gestiona devoluciones; encargadas de kiosko solo cambios. */
  const canManageReturns = isAdmin;
  /** Autorizar cambios: solo admin/logística (acceso global); encargadas no. */
  const canAuthorizeExchanges =
    isAdmin
    || hasAnyRole(["ADMIN", "ADMINISTRADOR", "LOGISTICA", "LOGISTICO", "LOGIST"]);
  const canApproveExchanges = canAuthorizeExchanges;
  /** Admin/logística (y roles con acceso global POS): listado de todos los kioskos. */
  const canViewAllKiosks = isAdmin;
  const adminKiosks = useMemo(
    () => (Array.isArray(posContext?.kiosks) ? posContext.kiosks : []),
    [posContext]
  );

  const selectedKioskCode = useMemo(() => {
    if (canViewAllKiosks) {
      if (!selectedKiosk) return "";
      const match = adminKiosks.find((k) => String(k.kioskId) === String(selectedKiosk));
      return match?.kioskCode || "";
    }
    return posContext?.kioskCode || "";
  }, [canViewAllKiosks, adminKiosks, selectedKiosk, posContext]);

  const selectedKioskName = useMemo(() => {
    if (canViewAllKiosks) {
      if (!selectedKiosk) return "";
      const match = adminKiosks.find((k) => String(k.kioskId) === String(selectedKiosk));
      return match?.kioskName || "";
    }
    return posContext?.kioskName || "";
  }, [canViewAllKiosks, adminKiosks, selectedKiosk, posContext]);

  const selectedKioskLabel = useMemo(() => {
    if (canViewAllKiosks && !selectedKiosk) return "Todos los kioskos";
    if (!selectedKioskName && !selectedKioskCode) return "Kiosko";
    if (selectedKioskCode && selectedKioskName) return `${selectedKioskCode} · ${selectedKioskName}`;
    return selectedKioskName || selectedKioskCode;
  }, [canViewAllKiosks, selectedKiosk, selectedKioskCode, selectedKioskName]);

  const loadDepositReturns = async (kioskId, kioskList = []) => {
    const loadOne = async (id) => {
      const movements = await getKioscoMovimientos(Number(id)).catch(() => []);
      return (Array.isArray(movements) ? movements : [])
        .filter((movement) => String(movement.movementType || "").toUpperCase() === "DEVOLUCION_DEPOSITO");
    };
    if (kioskId) {
      return (await loadOne(kioskId)).sort(
        (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
      );
    }
    const ids = (kioskList || []).map((k) => k.kioskId).filter(Boolean);
    if (!ids.length) return [];
    const batches = await Promise.all(ids.map((id) => loadOne(id)));
    return batches
      .flat()
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  };

  const loadData = async (
    kioskId = selectedKiosk,
    manageReturns = canManageReturns,
    authorizeExchanges = canAuthorizeExchanges,
    viewAll = canViewAllKiosks,
    kioskList = adminKiosks
  ) => {
    if (!kioskId && !viewAll) {
      setExchanges([]);
      setReturns([]);
      setDepositReturns([]);
      setPendingAuthorizations([]);
      setPendingExtras([]);
      setPendingReintegros([]);
      return;
    }
    try {
      setLoading(true);
      setError("");
      const kioskLocationId = kioskId ? Number(kioskId) : undefined;
      const [exchangeRows, authorizationRows, extraRows, reintegroRows, depositRows] = await Promise.all([
        listKioskExchanges(kioskLocationId),
        authorizeExchanges ? listPendingAuthorizations(kioskLocationId) : Promise.resolve([]),
        authorizeExchanges ? listPendingExtraRequests(kioskLocationId) : Promise.resolve([]),
        manageReturns ? listPendingReintegros(kioskLocationId) : Promise.resolve([]),
        manageReturns ? loadDepositReturns(kioskId, kioskList) : Promise.resolve([]),
      ]);
      const allRows = Array.isArray(exchangeRows) ? exchangeRows : [];
      setExchanges(allRows.filter((row) => String(row.slipType || "EXCHANGE").toUpperCase() === "EXCHANGE"));
      setReturns(
        manageReturns
          ? allRows.filter((row) => String(row.slipType || "").toUpperCase() === "RETURN")
          : []
      );
      setDepositReturns(manageReturns && Array.isArray(depositRows) ? depositRows : []);
      setPendingAuthorizations(Array.isArray(authorizationRows) ? authorizationRows : []);
      setPendingExtras(authorizeExchanges && Array.isArray(extraRows) ? extraRows : []);
      setPendingReintegros(manageReturns && Array.isArray(reintegroRows) ? reintegroRows : []);
    } catch (err) {
      setError(err.message || "Error al cargar devoluciones y boletas.");
    } finally {
      setLoading(false);
    }
  };

  const loadContext = async (kioskIdOverride) => {
    try {
      setLoading(true);
      setError("");
      const ctx = await getKioskPosContext(
        kioskIdOverride || (selectedKiosk || undefined),
        {}
      );
      setPosContext(ctx || null);
      const adminAccess = Boolean(ctx?.admin);
      const authorizeAccess =
        adminAccess
        || hasAnyRole(["ADMIN", "ADMINISTRADOR", "LOGISTICA", "LOGISTICO", "LOGIST"]);
      const kioskList = Array.isArray(ctx?.kiosks) ? ctx.kiosks : [];

      if (adminAccess && (kioskIdOverride === "" || kioskIdOverride == null) && !selectedKiosk) {
        setSelectedKiosk("");
        await loadData(null, adminAccess, authorizeAccess, true, kioskList);
        return;
      }

      if (adminAccess && kioskIdOverride === "") {
        setSelectedKiosk("");
        await loadData(null, adminAccess, authorizeAccess, true, kioskList);
        return;
      }

      const resolvedId = kioskIdOverride
        ? String(kioskIdOverride)
        : ctx?.kioskId
          ? String(ctx.kioskId)
          : "";
      if (adminAccess && !kioskIdOverride) {
        // Primera carga admin/logística: listado general, sin forzar un kiosko.
        setSelectedKiosk("");
        await loadData(null, adminAccess, authorizeAccess, true, kioskList);
        return;
      }
      if (resolvedId) {
        setSelectedKiosk(resolvedId);
        await loadData(resolvedId, adminAccess, authorizeAccess, adminAccess, kioskList);
      }
    } catch (err) {
      setError(err.message || "Error al cargar el kiosko.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadContext();
  }, []);

  useEffect(() => {
    if (!canAuthorizeExchanges && activeTab === "AUTHORIZATIONS") {
      setActiveTab("EXCHANGES");
    }
    if (
      !canManageReturns
      && (activeTab === "DEPOSIT_RETURNS" || activeTab === "RETURNS" || activeTab === "REINTEGROS")
    ) {
      setActiveTab("EXCHANGES");
    }
  }, [canAuthorizeExchanges, canManageReturns, activeTab]);

  useEffect(() => {
    if (initialTabChosen || loading) return;
    if (canAuthorizeExchanges && (pendingAuthorizations.length > 0 || pendingExtras.length > 0)) {
      setActiveTab("AUTHORIZATIONS");
    }
    if (posContext) setInitialTabChosen(true);
  }, [initialTabChosen, loading, canAuthorizeExchanges, pendingAuthorizations, pendingExtras, posContext]);

  const handleKioskChange = async (nextKioskId) => {
    const next = nextKioskId ? String(nextKioskId) : "";
    setSelectedKiosk(next);
    await loadContext(next);
  };

  const openExchangeWizard = () => {
    if (!selectedKiosk) {
      setError("Selecciona un kiosko para registrar la boleta de cambio.");
      return;
    }
    setError("");
    setExchangeWizardOpen(true);
  };

  const openReturnWizard = () => {
    if (!selectedKiosk) {
      setError("Selecciona un kiosko para registrar la devolución.");
      return;
    }
    setError("");
    setReturnWizardOpen(true);
  };

  const filteredExchanges = useMemo(
    () =>
      exchanges.filter(
        (row) =>
          slipMatchesSearch(row, searchQuery)
          && (!statusFilter || String(row.status || "").toUpperCase() === statusFilter)
      ),
    [exchanges, searchQuery, statusFilter]
  );

  const filteredReturns = useMemo(
    () =>
      returns.filter(
        (row) =>
          slipMatchesSearch(row, searchQuery)
          && (!statusFilter || String(row.status || "").toUpperCase() === statusFilter)
      ),
    [returns, searchQuery, statusFilter]
  );

  const filteredDepositReturns = useMemo(
    () => depositReturns.filter((row) => depositMatchesSearch(row, searchQuery)),
    [depositReturns, searchQuery]
  );

  const filteredPendingReintegros = useMemo(
    () => pendingReintegros.filter((row) => slipMatchesSearch(row, searchQuery)),
    [pendingReintegros, searchQuery]
  );

  const filteredPendingAuthorizations = useMemo(
    () =>
      pendingAuthorizations
        .filter((row) => slipMatchesSearch(row, searchQuery))
        .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)),
    [pendingAuthorizations, searchQuery]
  );

  /** Las acciones devuelven true si se completaron (el modal de detalle se cierra). */
  const handleReintegrate = async (slip) => {
    try {
      await reintegrateKioskReturn(slip.id, selectedKiosk || slip.kioskLocationId);
      showSuccess(`Devolución ${slip.slipNumber} reintegrada a bodega.`);
      await loadData();
      return true;
    } catch (err) {
      showError(err.message || "No se pudo reintegrar la devolución.");
      return false;
    }
  };

  const handleAuthorize = async (slip) => {
    try {
      await authorizeKioskExchange(slip.id, selectedKiosk || slip.kioskLocationId);
      showSuccess(`Cambio ${slip.slipNumber} autorizado. El inventario del kiosko se actualizó.`);
      await loadData();
      return true;
    } catch (err) {
      showError(err.message || "No se pudo autorizar el cambio.");
      await loadData();
      return false;
    }
  };

  const handleReject = async (slip, reason) => {
    try {
      await rejectKioskExchange(slip.id, selectedKiosk || slip.kioskLocationId, reason);
      showSuccess(`Cambio ${slip.slipNumber} rechazado.`);
      await loadData();
      return true;
    } catch (err) {
      showError(err.message || "No se pudo rechazar el cambio.");
      return false;
    }
  };

  const handleVoid = async (slip, reason) => {
    try {
      await voidKioskExchange(slip.id, selectedKiosk || slip.kioskLocationId, reason);
      showSuccess(`Boleta ${slip.slipNumber} anulada. El kiosko ya puede registrarla de nuevo.`);
      await loadData();
      return true;
    } catch (err) {
      showError(err.message || "No se pudo anular la boleta de cambio.");
      return false;
    }
  };

  const handleAuthorizeExtra = async (row) => {
    try {
      await authorizeExtraRequest(row.id);
      showSuccess(`Complemento ${row.requestNumber} autorizado. El cajero ya puede cobrar.`);
    } catch (err) {
      showError(err.message || "No se pudo autorizar el complemento.");
    }
    await loadData();
  };

  const handleRejectExtra = async (row, reason) => {
    try {
      await rejectExtraRequest(row.id, reason);
      showSuccess(`Complemento ${row.requestNumber} rechazado.`);
      await loadData();
      return true;
    } catch (err) {
      showError(err.message || "No se pudo rechazar el complemento.");
      return false;
    }
  };

  const handlePrintSlip = (slip) => {
    if (String(slip?.slipType || "EXCHANGE").toUpperCase() === "RETURN") {
      openExchangeSlipPrintWindow(buildKioskReturnSlipPrintHtml(slip));
    } else {
      openExchangeSlipPrintWindow(buildKioskExchangeSlipPrintHtml(slip));
    }
  };

  return (
    <div className="content">
      <Row>
        <Col md="12">
          <Card>
            <CardHeader>
              <Row className="align-items-center">
                <Col md="6">
                  <CardTitle tag="h4">Devoluciones y Cambios</CardTitle>
                </Col>
                <Col md="6" className="text-right">
                  <Button
                    color="primary"
                    className="btn-round mr-2"
                    onClick={openExchangeWizard}
                    disabled={!selectedKiosk}
                    title={!selectedKiosk && canViewAllKiosks ? "Elige un kiosko en el filtro para registrar" : undefined}
                  >
                    <i className="nc-icon nc-simple-add" /> Boleta de cambio
                  </Button>
                  {canManageReturns && (
                    <Button
                      color="info"
                      className="btn-round"
                      onClick={openReturnWizard}
                      disabled={!selectedKiosk}
                      title={!selectedKiosk && canViewAllKiosks ? "Elige un kiosko en el filtro para registrar" : undefined}
                    >
                      <i className="nc-icon nc-simple-add" /> Devolución
                    </Button>
                  )}
                </Col>
              </Row>
            </CardHeader>
            <CardBody>
              {error && <Alert color="danger">{error}</Alert>}
              <p className="text-muted">
                {canManageReturns
                  ? "Boletas de cambio: devuelve un producto a precio vendido y factura el nuevo a precio catálogo. Devoluciones a bodega registran la salida del inventario kiosko hacia bodega (sin venta POS). Devoluciones de cliente quedan ligadas a la venta original."
                  : "Boletas de cambio: devuelve un producto a precio vendido y factura el nuevo a precio catálogo. Las devoluciones a bodega las gestiona supervisión."}
              </p>
              <Row className="mb-3 align-items-end">
                <Col md={canViewAllKiosks ? "4" : "5"}>
                  <Label>Kiosko</Label>
                  {canViewAllKiosks && adminKiosks.length > 0 ? (
                    <PosAdminKioskPicker
                      kiosks={adminKiosks}
                      selectedKioskId={selectedKiosk}
                      selectedLabel={selectedKioskLabel}
                      allowAll
                      allLabel="Todos los kioskos"
                      onSelect={(id) => void handleKioskChange(id)}
                    />
                  ) : (
                    <div>
                      <Badge color="primary" pill className="mr-2">
                        {selectedKioskCode || "—"}
                      </Badge>
                      <span>{selectedKioskName || "Tu kiosko asignado"}</span>
                    </div>
                  )}
                </Col>
                <>
                    <Col md="4">
                      <Label>Buscar</Label>
                      <Input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Boleta, venta, producto, kiosko…"
                      />
                    </Col>
                    <Col md="4">
                      <Label>Estado</Label>
                      <Input
                        type="select"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                      >
                        <option value="">Todos</option>
                        <option value="COMPLETED">Completado</option>
                        <option value="PENDING_AUTHORIZATION">Pendiente autorización</option>
                        <option value="PENDING_REINTEGRO">Pendiente reintegro</option>
                        <option value="REINTEGRATED">Reintegrado a bodega</option>
                        <option value="REJECTED">Rechazado</option>
                        <option value="VOID">Anulado</option>
                      </Input>
                    </Col>
                </>
              </Row>
              {canViewAllKiosks && !selectedKiosk && (
                <p className="text-muted small mb-3">
                  Viendo el listado de todos los kioskos. Para registrar un cambio o devolución, elige un kiosko en el filtro.
                </p>
              )}

              <Nav tabs className="mb-3">
                <NavItem>
                  <NavLink
                    className={activeTab === "EXCHANGES" ? "active" : ""}
                    onClick={() => setActiveTab("EXCHANGES")}
                    style={{ cursor: "pointer" }}
                  >
                    Boletas de cambio
                    {filteredExchanges.length > 0 ? ` (${filteredExchanges.length})` : ""}
                  </NavLink>
                </NavItem>
                {canManageReturns && (
                  <>
                    <NavItem>
                      <NavLink
                        className={activeTab === "DEPOSIT_RETURNS" ? "active" : ""}
                        onClick={() => setActiveTab("DEPOSIT_RETURNS")}
                        style={{ cursor: "pointer" }}
                      >
                        Devoluciones a bodega
                        {filteredDepositReturns.length > 0 ? ` (${filteredDepositReturns.length})` : ""}
                      </NavLink>
                    </NavItem>
                    <NavItem>
                      <NavLink
                        className={activeTab === "RETURNS" ? "active" : ""}
                        onClick={() => setActiveTab("RETURNS")}
                        style={{ cursor: "pointer" }}
                      >
                        Devoluciones de cliente
                        {filteredReturns.length > 0 ? ` (${filteredReturns.length})` : ""}
                      </NavLink>
                    </NavItem>
                    <NavItem>
                      <NavLink
                        className={activeTab === "REINTEGROS" ? "active" : ""}
                        onClick={() => setActiveTab("REINTEGROS")}
                        style={{ cursor: "pointer" }}
                      >
                        Pendientes reintegro
                        {filteredPendingReintegros.length > 0 && (
                          <Badge color="info" pill className="ml-2">{filteredPendingReintegros.length}</Badge>
                        )}
                      </NavLink>
                    </NavItem>
                  </>
                )}
                {canAuthorizeExchanges && (
                  <NavItem>
                    <NavLink
                      className={activeTab === "AUTHORIZATIONS" ? "active" : ""}
                      onClick={() => setActiveTab("AUTHORIZATIONS")}
                      style={{ cursor: "pointer" }}
                    >
                      Autorizaciones pendientes
                      {filteredPendingAuthorizations.length + pendingExtras.length > 0 && (
                        <Badge color="warning" pill className="ml-2">
                          {filteredPendingAuthorizations.length + pendingExtras.length}
                        </Badge>
                      )}
                    </NavLink>
                  </NavItem>
                )}
              </Nav>

              <TabContent activeTab={activeTab}>
                <TabPane tabId="EXCHANGES">
                  {loading ? (
                    <p>Cargando...</p>
                  ) : filteredExchanges.length === 0 ? (
                    <p>No hay boletas de cambio registradas.</p>
                  ) : (
                    <Table responsive>
                      <thead className="text-primary">
                        <tr>
                          <th>No.</th>
                          <th>Fecha</th>
                          <th>Kiosko</th>
                          <th>Venta orig.</th>
                          <th>Devuelto</th>
                          <th>Nuevo</th>
                          <th>Diferencia</th>
                          <th>Estado</th>
                          <th className="text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredExchanges.map((row) => (
                          <tr key={row.id} style={rowStyle(row)} onClick={() => setDetailSlip(row)}>
                            <td>{row.slipNumber}</td>
                            <td>{formatSlipDate(row.createdAt)}</td>
                            <td>{formatKioskLabel(row)}</td>
                            <td>{row.originalSaleNumber}</td>
                            <td>{summarizeSlipProducts(row.returnedItems, row.returnedProductName)}</td>
                            <td>{summarizeSlipProducts(row.givenItems, row.givenProductName)}</td>
                            <td>{formatCurrency(row.differenceAmount)}</td>
                            <td><Badge color={statusBadge(row.status)}>{statusLabel(row.status)}</Badge></td>
                            <td className="text-right text-nowrap" onClick={(e) => e.stopPropagation()}>
                              <Button color="link" size="sm" className="p-0 mr-2" onClick={() => setDetailSlip(row)}>
                                Ver detalle
                              </Button>
                              <Button color="default" size="sm" onClick={() => handlePrintSlip(row)}>
                                Imprimir
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </TabPane>

                <TabPane tabId="DEPOSIT_RETURNS">
                  {loading ? (
                    <p>Cargando...</p>
                  ) : filteredDepositReturns.length === 0 ? (
                    <p>
                      No hay devoluciones a bodega registradas
                      {selectedKiosk ? " para este kiosko" : ""}.
                      {" "}Regístralas con el botón <strong>Devolución</strong> → tipo &quot;Devolución a bodega&quot;.
                    </p>
                  ) : (
                    <Table responsive>
                      <thead className="text-primary">
                        <tr>
                          <th>Fecha</th>
                          <th>Kiosko</th>
                          <th>Producto</th>
                          <th>Color</th>
                          <th>Cant.</th>
                          <th>Destino</th>
                          <th>Boleta física</th>
                          <th>Motivo</th>
                          <th>Usuario</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredDepositReturns.map((row) => (
                          <tr key={row.id}>
                            <td>{row.createdAt ? formatDateTimeGt(row.createdAt) : "—"}</td>
                            <td>{row.locationName || "—"}</td>
                            <td>
                              {row.productCode ? `${row.productCode} · ` : ""}
                              {row.productName || row.productId || "—"}
                            </td>
                            <td>{row.colorName || "—"}</td>
                            <td>{getKioscoMovementSignedQuantity(row)}</td>
                            <td>{formatKioscoMovementRoute(row)}</td>
                            <td>{formatKioscoMovementReference(row)}</td>
                            <td>{row.reason || "—"}</td>
                            <td>{row.username || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </TabPane>

                <TabPane tabId="RETURNS">
                  {loading ? (
                    <p>Cargando...</p>
                  ) : filteredReturns.length === 0 ? (
                    <p>No hay devoluciones de cliente registradas.</p>
                  ) : (
                    <Table responsive>
                      <thead className="text-primary">
                        <tr>
                          <th>No.</th>
                          <th>Fecha</th>
                          <th>Kiosko</th>
                          <th>Venta</th>
                          <th>Producto</th>
                          <th>Cant.</th>
                          <th>Motivo</th>
                          <th>Apto</th>
                          <th>Estado</th>
                          <th className="text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredReturns.map((row) => (
                          <tr key={row.id} style={rowStyle(row)} onClick={() => setDetailSlip(row)}>
                            <td>{row.slipNumber}</td>
                            <td>{formatSlipDate(row.createdAt)}</td>
                            <td>{formatKioskLabel(row)}</td>
                            <td>{row.originalSaleNumber}</td>
                            <td>{row.returnedProductName}</td>
                            <td>{formatQty(row.returnedQuantity)}</td>
                            <td>{row.reason}</td>
                            <td>{row.apto ? "Sí" : "No"}</td>
                            <td><Badge color={statusBadge(row.status)}>{statusLabel(row.status)}</Badge></td>
                            <td className="text-right text-nowrap" onClick={(e) => e.stopPropagation()}>
                              <Button color="link" size="sm" className="p-0 mr-2" onClick={() => setDetailSlip(row)}>
                                Ver detalle
                              </Button>
                              <Button color="default" size="sm" onClick={() => handlePrintSlip(row)}>
                                Imprimir
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </TabPane>

                <TabPane tabId="REINTEGROS">
                  {loading ? (
                    <p>Cargando...</p>
                  ) : filteredPendingReintegros.length === 0 ? (
                    <p>
                      No hay devoluciones pendientes de reintegro a bodega.
                      {" "}Al registrar una devolución de cliente apta, confirma aquí la salida del kiosko para que aparezca en <strong>Sal.</strong> del conteo.
                    </p>
                  ) : (
                    <Table responsive>
                      <thead className="text-primary">
                        <tr>
                          <th>No.</th>
                          <th>Fecha</th>
                          <th>Kiosko</th>
                          <th>Producto</th>
                          <th>Cant.</th>
                          <th>Motivo</th>
                          <th className="text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPendingReintegros.map((row) => (
                          <tr key={row.id} style={rowStyle(row)} onClick={() => setDetailSlip(row)}>
                            <td>{row.slipNumber}</td>
                            <td>{formatSlipDate(row.createdAt)}</td>
                            <td>{formatKioskLabel(row)}</td>
                            <td>{row.returnedProductName}</td>
                            <td>{formatQty(row.returnedQuantity)}</td>
                            <td>{row.reason || "—"}</td>
                            <td className="text-right text-nowrap" onClick={(e) => e.stopPropagation()}>
                              <Button color="link" size="sm" className="p-0 mr-2" onClick={() => setDetailSlip(row)}>
                                Revisar
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </TabPane>

                {canAuthorizeExchanges && (
                  <TabPane tabId="AUTHORIZATIONS">
                    {!loading && (
                      <ExtraRequestsAuthorizationPanel
                        rows={pendingExtras}
                        onAuthorize={handleAuthorizeExtra}
                        onReject={handleRejectExtra}
                      />
                    )}
                    {loading ? (
                      <p>Cargando...</p>
                    ) : filteredPendingAuthorizations.length === 0 ? (
                      <p>
                        {pendingExtras.length > 0
                          ? "No hay cambios pendientes de autorización."
                          : "No hay cambios ni complementos pendientes de autorización."}
                      </p>
                    ) : (
                      <Table responsive hover>
                        <thead className="text-primary">
                          <tr>
                            <th>Boleta</th>
                            <th>Solicitada</th>
                            <th>Kiosko</th>
                            <th>Solicitante</th>
                            <th>Ingresa</th>
                            <th>Sale</th>
                            <th>Motivo</th>
                            <th>Stock</th>
                            <th className="text-right">Acciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredPendingAuthorizations.map((row) => (
                            <tr key={row.id} style={rowStyle(row)} onClick={() => setDetailSlip(row)}>
                              <td>{row.slipNumber}</td>
                              <td>{formatSlipDate(row.createdAt)}</td>
                              <td>{formatKioskLabel(row)}</td>
                              <td>{row.createdByName || "—"}</td>
                              <td>{summarizeSlipProducts(row.returnedItems, row.returnedProductName)}</td>
                              <td>{summarizeSlipProducts(row.givenItems, row.givenProductName)}</td>
                              <td style={{ maxWidth: 220 }}>{row.reason || "—"}</td>
                              <td><SlipStockPill slip={row} /></td>
                              <td className="text-right text-nowrap" onClick={(e) => e.stopPropagation()}>
                                <Button color="primary" size="sm" className="btn-round" onClick={() => setDetailSlip(row)}>
                                  Revisar
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    )}
                  </TabPane>
                )}
              </TabContent>
            </CardBody>
          </Card>
        </Col>
      </Row>

      <ExchangeSlipWizard
        isOpen={exchangeWizardOpen}
        onClose={() => setExchangeWizardOpen(false)}
        kioskLocationId={selectedKiosk ? Number(selectedKiosk) : null}
        kioskCode={selectedKioskCode}
        kioskName={selectedKioskName}
        isAdmin={isAdmin}
        onCompleted={() => void loadData()}
      />
      <SimpleReturnWizard
        isOpen={canManageReturns && returnWizardOpen}
        onClose={() => setReturnWizardOpen(false)}
        kioskLocationId={selectedKiosk ? Number(selectedKiosk) : null}
        onCompleted={() => void loadData()}
      />

      <KioskSlipDetailModal
        isOpen={detailSlip != null}
        slip={detailSlip}
        onClose={() => setDetailSlip(null)}
        canAuthorize={canApproveExchanges}
        canReintegrate={canManageReturns}
        onAuthorize={handleAuthorize}
        onReject={handleReject}
        onVoid={handleVoid}
        onReintegrate={handleReintegrate}
        onPrint={handlePrintSlip}
      />
    </div>
  );
}

export default KioskReturns;
