import React, { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Input,
  Label,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Spinner,
  Table,
  Alert,
} from "reactstrap";
import { registerDepositSlip, addCashSessionExpense, updateKioskSalePayment, voidKioskSale, getKioskSaleById } from "services/kioskPosService";
import { formatDateTimeGt, formatPosSaleDateTime } from "utils/dateTimeHelper";
import { downloadTaxInvoiceCertifiedXml, openFelInvoiceReport } from "services/taxInvoiceService";
import EditTaxInvoiceFelModal from "components/accounting/EditTaxInvoiceFelModal";
import { useAuth } from "contexts/AuthContext";
import { canEditTaxInvoiceFel } from "utils/taxInvoiceEditHelper";
import { showError, showSuccess } from "utils/notificationHelper";
import { ProductBrandBadge } from "components/catalog/ProductBrandBadge";
import { kioskDimensionDisplayLabel } from "utils/kioskStockDimensionHelper";
import {
  formatCurrency,
  formatQty,
  getSaleInternalNumber,
  getSaleGrossDepositAmount,
  getSaleNetDepositAmount,
  isDepositApplicable,
  isSalePendingDeposit,
  POS_CARD_BRANDS,
  DEFAULT_POS_CARD_BRAND,
  formatSaleCardPaymentDetail,
  MAX_MIXED_CARDS,
  extraCardsPayload,
  getSaleExtraCards,
  getSaleFirstCardAmount,
  canCertifyKioskSaleFel,
  canVoidKioskSale,
} from "./posUtils";
import PosInvoiceEmailModal from "./PosInvoiceEmailModal";

const formatDateTime = (value) => formatDateTimeGt(value);

const paymentLabel = (method) => {
  const normalized = String(method || "").toUpperCase();
  const map = {
    EFECTIVO: "Efectivo",
    TARJETA: "Tarjeta",
    MIXTO: "Mixto",
    TRANSFERENCIA: "Transferencia (legacy)",
  };
  return map[normalized] || method || "—";
};

const felStatusBadge = (status) => {
  const normalized = String(status || "").toUpperCase();
  if (normalized === "CERTIFIED") return <Badge color="success">Certificada</Badge>;
  if (normalized === "FAILED") return <Badge color="danger">Error FEL</Badge>;
  if (normalized === "PENDING") return <Badge color="warning">Pendiente</Badge>;
  if (normalized === "SKIPPED") return <Badge color="secondary">Sin factura</Badge>;
  if (!normalized) return <Badge color="secondary">Sin FEL</Badge>;
  return <Badge color="info">{status}</Badge>;
};

function PosSaleDetailModal({
  isOpen,
  onClose,
  sale,
  loading,
  cashSession,
  cashSessionOpen,
  kioskLocationId,
  onSaleUpdated,
}) {
  const { hasRole, hasAnyRole, hasPermission } = useAuth();
  const canEditFel = canEditTaxInvoiceFel({ hasRole, hasAnyRole, hasPermission });
  const [downloadingXml, setDownloadingXml] = useState(false);
  const [felEditOpen, setFelEditOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("EFECTIVO");
  const [amountReceived, setAmountReceived] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [cardAmount, setCardAmount] = useState("");
  const [cardAuthNumber, setCardAuthNumber] = useState("");
  const [cardLast4, setCardLast4] = useState("");
  const [cardBrand, setCardBrand] = useState(DEFAULT_POS_CARD_BRAND);
  const [cardVoucherAmount, setCardVoucherAmount] = useState("");
  // Tarjetas 2 a 4; cardAmount es el monto propio de la tarjeta 1.
  const [extraCards, setExtraCards] = useState([]);
  const [savingPayment, setSavingPayment] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidConfirmOpen, setVoidConfirmOpen] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [depositSlipNumber, setDepositSlipNumber] = useState("");
  const [depositBank, setDepositBank] = useState("GT_CONTINENTAL");
  const [savingDeposit, setSavingDeposit] = useState(false);
  const [disbursementAmount, setDisbursementAmount] = useState("");
  const [disbursementDescription, setDisbursementDescription] = useState("");
  const [savingDisbursement, setSavingDisbursement] = useState(false);
  const [felCertOpen, setFelCertOpen] = useState(false);

  useEffect(() => {
    if (!sale) return;
    setDepositSlipNumber(sale.depositSlipNumber || "");
    setDepositBank(sale.depositBank || "GT_CONTINENTAL");
    setEditingPayment(false);
    setFelCertOpen(false);
  }, [sale?.id, sale?.paymentMethod, sale?.depositSlipNumber, sale?.depositBank]);

  if (!isOpen) return null;

  // Se carga cada vez que se abre la corrección: cancelar a medias no deja tarjetas quitadas.
  const openPaymentEditor = () => {
    const firstCardAmount = getSaleFirstCardAmount(sale);
    const firstCardText = firstCardAmount > 0 ? firstCardAmount.toFixed(2) : "";
    setPaymentMethod(String(sale.paymentMethod || "EFECTIVO").toUpperCase());
    setAmountReceived(sale.amountReceived != null ? String(sale.amountReceived) : "");
    setCashAmount(sale.cashAmount != null ? String(sale.cashAmount) : "");
    setCardAmount(firstCardText);
    setCardAuthNumber(sale.cardAuthNumber || "");
    setCardLast4(sale.cardLast4 || "");
    setCardBrand(sale.cardBrand || DEFAULT_POS_CARD_BRAND);
    setCardVoucherAmount(sale.cardVoucherAmount != null ? String(sale.cardVoucherAmount) : firstCardText);
    setExtraCards(
      getSaleExtraCards(sale).map((card) => ({
        amount: String(card.amount),
        voucherAmount: String(card.voucherAmount ?? card.amount),
        authNumber: card.authNumber || "",
        last4: card.last4 || "",
        brand: card.brand || DEFAULT_POS_CARD_BRAND,
      }))
    );
    setEditingPayment(true);
  };

  const isVoid = String(sale?.status || "").toUpperCase() === "VOID";
  const canEditPayment =
    Boolean(cashSessionOpen) &&
    !isVoid &&
    String(sale?.status || "").toUpperCase() === "COMPLETED";
  const canVoidSale = canVoidKioskSale(sale, cashSessionOpen ? cashSession : null);
  const depositApplicable = isDepositApplicable(sale);
  const pendingDeposit = isSalePendingDeposit(sale);
  const grossDepositAmount = getSaleGrossDepositAmount(sale);
  const disbursementsTotal = Number(sale?.disbursementsTotal ?? 0);
  const netDepositAmount = getSaleNetDepositAmount(sale);
  const saleDisbursements = Array.isArray(sale?.disbursements) ? sale.disbursements : [];
  const saleItems = Array.isArray(sale?.items) ? sale.items : [];
  // Marca / variante vendida (Entrecueros). En kioscos con herraje NUEVO/VIEJO no hay nada que mostrar.
  const showBrandColumn = saleItems.some(
    (item) => kioskDimensionDisplayLabel(item.hardwareCondition, { entreCueros: true }) !== "—"
  );
  const canManageDisbursements =
    Boolean(cashSessionOpen) &&
    !isVoid &&
    depositApplicable &&
    cashSession?.id &&
    Number(sale?.cashSessionId) === Number(cashSession.id);
  const requiresCardData =
    paymentMethod === "TARJETA" || (paymentMethod === "MIXTO" && Number(cardAmount || 0) > 0);
  // Tarjeta se puede dividir en dos; Mixto acepta hasta cuatro.
  const maxCards = paymentMethod === "MIXTO" ? MAX_MIXED_CARDS : paymentMethod === "TARJETA" ? 2 : 0;
  const activeExtraCards = maxCards > 0 ? extraCards : [];
  const hasExtraCards = activeExtraCards.length > 0;
  const cardsTotal =
    Number(cardAmount || 0) + activeExtraCards.reduce((sum, card) => sum + Number(card.amount || 0), 0);
  const paymentRemaining =
    Number(sale?.totalAmount || 0) - cardsTotal - (paymentMethod === "MIXTO" ? Number(cashAmount || 0) : 0);
  const cardDataIncomplete =
    (requiresCardData
      && (
        !cardAuthNumber.trim()
        || !/^\d{4}$/.test(cardLast4.trim())
        || !cardBrand.trim()
        || !(Number(cardVoucherAmount || 0) > 0)
      ))
    || activeExtraCards.some(
      (card) =>
        !card.authNumber.trim()
        || !/^\d{4}$/.test(card.last4.trim())
        || !card.brand.trim()
        || !(Number(card.voucherAmount || 0) > 0)
    );
  let paymentError = "";
  if (hasExtraCards && activeExtraCards.length + 1 > maxCards) {
    paymentError = `El pago con Tarjeta acepta hasta ${maxCards} tarjetas: quita las que sobran o usa Mixto.`;
  } else if (cardDataIncomplete) {
    paymentError = "Indica marca, número de voucher, últimos 4 dígitos y monto del voucher.";
  } else if (
    hasExtraCards
    && (!(Number(cardAmount || 0) > 0) || activeExtraCards.some((card) => !(Number(card.amount || 0) > 0)))
  ) {
    paymentError = "Cada tarjeta debe llevar un monto mayor a cero.";
  } else if ((paymentMethod === "MIXTO" || hasExtraCards) && Math.abs(paymentRemaining) > 0.009) {
    paymentError = `El pago debe sumar ${formatCurrency(sale?.totalAmount)}: ${
      paymentRemaining > 0 ? "falta" : "sobra"
    } ${formatCurrency(Math.abs(paymentRemaining))}.`;
  }

  const updateExtraCard = (index, patch) =>
    setExtraCards((prev) => prev.map((card, i) => (i === index ? { ...card, ...patch } : card)));
  const addExtraCard = () =>
    setExtraCards((prev) => [
      ...prev,
      { amount: "", voucherAmount: "", authNumber: "", last4: "", brand: DEFAULT_POS_CARD_BRAND },
    ]);

  const handleRegisterDeposit = async () => {
    if (!sale?.id || !depositSlipNumber.trim()) {
      showError("Indica el número de boleta de depósito.");
      return;
    }
    if (!depositBank) {
      showError("Selecciona el banco donde depositaste (G&T Continental, Industrial o BANRURAL).");
      return;
    }
    if (netDepositAmount <= 0) {
      showError("Esta venta no requiere boleta: el efectivo fue totalmente desembolsado.");
      return;
    }
    try {
      setSavingDeposit(true);
      const updated = await registerDepositSlip(
        sale.id,
        {
          depositSlipNumber: depositSlipNumber.trim(),
          depositBank,
        },
        kioskLocationId ? Number(kioskLocationId) : undefined
      );
      showSuccess("Boleta de depósito registrada.");
      if (onSaleUpdated) onSaleUpdated(updated);
    } catch (err) {
      showError(err.message || "No se pudo registrar la boleta de depósito.");
    } finally {
      setSavingDeposit(false);
    }
  };

  const handleAddDisbursement = async () => {
    if (!cashSession?.id || !sale?.id) return;
    const amount = Number(disbursementAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      showError("Ingresa un monto válido para el desembolso.");
      return;
    }
    if (!disbursementDescription.trim()) {
      showError("Describe para qué fue el desembolso.");
      return;
    }
    try {
      setSavingDisbursement(true);
      await addCashSessionExpense(cashSession.id, {
        amount,
        description: disbursementDescription.trim(),
        kioskSaleId: sale.id,
      });
      setDisbursementAmount("");
      setDisbursementDescription("");
      showSuccess("Desembolso registrado.");
      let updated = sale;
      try {
        updated = await getKioskSaleById(
          sale.id,
          kioskLocationId ? Number(kioskLocationId) : undefined
        );
      } catch (_) {
        /* mantener venta actual si falla la recarga */
      }
      if (onSaleUpdated) {
        await onSaleUpdated(updated);
      }
    } catch (err) {
      showError(err.message || "No se pudo registrar el desembolso.");
    } finally {
      setSavingDisbursement(false);
    }
  };

  const invoice = sale?.invoice || null;
  const felStatus = invoice?.status || sale?.felStatus;
  const felUuid = invoice?.felUuid || sale?.felUuid;
  const felSerie = invoice?.felSerie || sale?.felSerie;
  const felNumero = invoice?.felNumero || sale?.felNumero;
  const felError = invoice?.felError || sale?.felError;
  const internalNumber = getSaleInternalNumber(sale);
  const canDownloadXml = felStatus === "CERTIFIED" && invoice?.hasCertifiedXml && invoice?.id;
  const canDownloadFelReport = Boolean(felUuid);
  const needsFelCertification =
    Boolean(sale?.id)
    && canCertifyKioskSaleFel(sale, kioskLocationId);

  const handleDownloadFelReport = () => {
    try {
      openFelInvoiceReport(felUuid);
    } catch (err) {
      showError(err.message || "No se pudo abrir la factura FEL.");
    }
  };

  const handleDownloadXml = async () => {
    if (!invoice?.id) return;
    try {
      setDownloadingXml(true);
      await downloadTaxInvoiceCertifiedXml(invoice.id);
    } catch (err) {
      showError(err.message || "No se pudo descargar el XML certificado.");
    } finally {
      setDownloadingXml(false);
    }
  };

  const handleSavePayment = async () => {
    if (!sale?.id) return;
    if (paymentError) {
      showError(paymentError);
      return;
    }
    try {
      setSavingPayment(true);
      const updated = await updateKioskSalePayment(
        sale.id,
        {
          paymentMethod,
          amountReceived: amountReceived !== "" ? Number(amountReceived) : null,
          cashAmount: cashAmount !== "" ? Number(cashAmount) : null,
          // En Mixto va el total de tarjeta; en Tarjeta dividida, solo el de la tarjeta 1.
          cardAmount:
            paymentMethod === "MIXTO" && hasExtraCards
              ? Number(cardsTotal.toFixed(2))
              : cardAmount !== ""
                ? Number(cardAmount)
                : null,
          cardAuthNumber: requiresCardData ? cardAuthNumber.trim() : null,
          cardLast4: requiresCardData ? cardLast4.trim() : null,
          cardBrand: requiresCardData ? cardBrand.trim() : null,
          cardVoucherAmount: requiresCardData ? Number(cardVoucherAmount) : null,
          ...extraCardsPayload(activeExtraCards),
        },
        kioskLocationId ? Number(kioskLocationId) : undefined
      );
      showSuccess("Forma de pago actualizada.");
      setEditingPayment(false);
      if (onSaleUpdated) onSaleUpdated(updated);
    } catch (err) {
      showError(err.message || "No se pudo corregir el pago.");
    } finally {
      setSavingPayment(false);
    }
  };

  const handleVoidSale = async () => {
    if (!sale?.id || !voidReason.trim()) {
      showError("Indica el motivo de anulación.");
      return;
    }
    try {
      setVoiding(true);
      const updated = await voidKioskSale(
        sale.id,
        { reason: voidReason.trim() },
        kioskLocationId ? Number(kioskLocationId) : undefined
      );
      showSuccess("Venta anulada correctamente.");
      setVoidConfirmOpen(false);
      setVoidReason("");
      if (onSaleUpdated) onSaleUpdated(updated);
    } catch (err) {
      showError(err.message || "No se pudo anular la venta.");
    } finally {
      setVoiding(false);
    }
  };

  return (
    <>
    <Modal isOpen={isOpen} toggle={felCertOpen ? undefined : onClose} size="lg" className="kiosk-pos-sale-detail-modal">
      <ModalHeader toggle={felCertOpen ? undefined : onClose}>
        Detalle de venta {sale?.saleNumber ? `· ${sale.saleNumber}` : ""}
        {sale?.testSale && (
          <Badge color="warning" className="ml-2">
            Venta de prueba
          </Badge>
        )}
        {isVoid && (
          <Badge color="danger" className="ml-2">
            Anulada
          </Badge>
        )}
      </ModalHeader>
      <ModalBody>
        {loading && (
          <div className="text-center py-4">
            <Spinner /> Cargando detalle...
          </div>
        )}

        {!loading && !sale && (
          <p className="text-muted mb-0">No se encontró la venta.</p>
        )}

        {!loading && sale && (
          <>
            <div className="kiosk-pos-sale-detail-grid mb-3">
              <div>
                <div className="kiosk-pos-detail-label">Fecha</div>
                <div>{formatPosSaleDateTime(sale)}</div>
              </div>
              <div>
                <div className="kiosk-pos-detail-label">Kiosko</div>
                <div>{sale.kioskName || "—"}</div>
              </div>
              <div>
                <div className="kiosk-pos-detail-label">Vendedor</div>
                <div>{sale.soldByName || sale.soldByUsername || "—"}</div>
              </div>
              <div>
                <div className="kiosk-pos-detail-label">Forma de pago</div>
                <div>
                  {paymentLabel(sale.paymentMethod)}
                  {formatSaleCardPaymentDetail(sale) && (
                    <>
                      <br />
                      <span className="text-muted">{formatSaleCardPaymentDetail(sale)}</span>
                    </>
                  )}
                </div>
              </div>
              <div>
                <div className="kiosk-pos-detail-label">Cliente / NIT</div>
                <div>
                  {sale.customerName || "CONSUMIDOR FINAL"}
                  <br />
                  <span className="text-muted">{sale.customerTaxId || "CF"}</span>
                </div>
              </div>
              <div>
                <div className="kiosk-pos-detail-label">Estado</div>
                <div>{sale.status || "—"}</div>
              </div>
              <div>
                <div className="kiosk-pos-detail-label">No. interno</div>
                <div>{internalNumber || "—"}</div>
              </div>
              {sale.shippingSheetNumber ? (
                <div>
                  <div className="kiosk-pos-detail-label">Hoja de envío</div>
                  <div>{sale.shippingSheetNumber}</div>
                </div>
              ) : null}
            </div>

            {(sale.promotionName || sale.notes || sale.comments) && (
              <div className="kiosk-pos-sale-detail-notes mb-3">
                {sale.promotionName && (
                  <div>
                    <strong>Promoción:</strong> {sale.promotionName}
                    {sale.discountAmount != null && Number(sale.discountAmount) > 0 && (
                      <span> (−{formatCurrency(sale.discountAmount)})</span>
                    )}
                  </div>
                )}
                {sale.notes && (
                  <div>
                    <strong>Notas:</strong> {sale.notes}
                  </div>
                )}
                {sale.comments && (
                  <div>
                    <strong>Comentarios:</strong> {sale.comments}
                  </div>
                )}
              </div>
            )}

            {canEditPayment && (
              <div className="mb-3 p-3 border rounded">
                {!editingPayment ? (
                  <Button color="info" size="sm" outline onClick={openPaymentEditor}>
                    Corregir pago
                  </Button>
                ) : (
                  <>
                    <Label className="kiosk-pos-label">Forma de pago</Label>
                    <Input
                      type="select"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="mb-2"
                    >
                      <option value="EFECTIVO">Efectivo</option>
                      <option value="TARJETA">Tarjeta</option>
                      <option value="MIXTO">Mixto</option>
                    </Input>
                    {paymentMethod === "EFECTIVO" && (
                      <>
                        <Label className="kiosk-pos-label">Monto recibido</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={amountReceived}
                          onChange={(e) => setAmountReceived(e.target.value)}
                          className="mb-2"
                        />
                      </>
                    )}
                    {paymentMethod === "MIXTO" && (
                      <div className="row">
                        <div className="col-md-6">
                          <Label className="kiosk-pos-label">Efectivo</Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={cashAmount}
                            onChange={(e) => setCashAmount(e.target.value)}
                          />
                        </div>
                        <div className="col-md-6">
                          <Label className="kiosk-pos-label">{hasExtraCards ? "Tarjeta 1" : "Tarjeta"}</Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={cardAmount}
                            onChange={(e) => setCardAmount(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                    {paymentMethod === "TARJETA" && hasExtraCards && (
                      <>
                        <Label className="kiosk-pos-label">Monto tarjeta 1</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={cardAmount}
                          onChange={(e) => setCardAmount(e.target.value)}
                          className="mb-2"
                        />
                      </>
                    )}
                    {requiresCardData && (
                      <div className="row">
                        <div className="col-md-3">
                          <Label className="kiosk-pos-label">Marca de tarjeta</Label>
                          <Input
                            type="select"
                            value={cardBrand}
                            onChange={(e) => setCardBrand(e.target.value)}
                          >
                            {POS_CARD_BRANDS.map((brand) => (
                              <option key={brand.value} value={brand.value}>
                                {brand.label}
                              </option>
                            ))}
                          </Input>
                        </div>
                        <div className="col-md-3">
                          <Label className="kiosk-pos-label">Número de voucher</Label>
                          <Input
                            value={cardAuthNumber}
                            onChange={(e) => setCardAuthNumber(e.target.value)}
                            placeholder="Ej: 123456"
                          />
                        </div>
                        <div className="col-md-3">
                          <Label className="kiosk-pos-label">Últimos 4 dígitos</Label>
                          <Input
                            value={cardLast4}
                            onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                            placeholder="0000"
                            maxLength={4}
                            inputMode="numeric"
                          />
                        </div>
                        <div className="col-md-3">
                          <Label className="kiosk-pos-label">Monto del voucher</Label>
                          <Input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={cardVoucherAmount}
                            onChange={(e) => setCardVoucherAmount(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                    {activeExtraCards.map((card, index) => (
                      <div key={`extra-card-${index + 2}`} className="mt-3 pt-2 border-top">
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <strong>Tarjeta {index + 2}</strong>
                          <button
                            type="button"
                            className="btn btn-link btn-sm text-danger p-0 m-0"
                            onClick={() => setExtraCards((prev) => prev.filter((_, i) => i !== index))}
                          >
                            Quitar
                          </button>
                        </div>
                        <div className="row">
                          <div className="col-md-4">
                            <Label className="kiosk-pos-label">Monto</Label>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={card.amount}
                              onChange={(e) =>
                                updateExtraCard(index, { amount: e.target.value, voucherAmount: e.target.value })
                              }
                            />
                          </div>
                          <div className="col-md-4">
                            <Label className="kiosk-pos-label">Marca de tarjeta</Label>
                            <Input
                              type="select"
                              value={card.brand}
                              onChange={(e) => updateExtraCard(index, { brand: e.target.value })}
                            >
                              {POS_CARD_BRANDS.map((brand) => (
                                <option key={brand.value} value={brand.value}>
                                  {brand.label}
                                </option>
                              ))}
                            </Input>
                          </div>
                          <div className="col-md-4">
                            <Label className="kiosk-pos-label">Número de voucher</Label>
                            <Input
                              value={card.authNumber}
                              onChange={(e) => updateExtraCard(index, { authNumber: e.target.value })}
                              placeholder="Ej: 123456"
                            />
                          </div>
                          <div className="col-md-4">
                            <Label className="kiosk-pos-label">Últimos 4 dígitos</Label>
                            <Input
                              value={card.last4}
                              onChange={(e) =>
                                updateExtraCard(index, { last4: e.target.value.replace(/\D/g, "").slice(0, 4) })
                              }
                              placeholder="0000"
                              maxLength={4}
                              inputMode="numeric"
                            />
                          </div>
                          <div className="col-md-4">
                            <Label className="kiosk-pos-label">Monto del voucher</Label>
                            <Input
                              type="number"
                              min="0.01"
                              step="0.01"
                              value={card.voucherAmount}
                              onChange={(e) => updateExtraCard(index, { voucherAmount: e.target.value })}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                    {requiresCardData && activeExtraCards.length + 1 < maxCards && (
                      <Button color="secondary" size="sm" outline onClick={addExtraCard}>
                        + Agregar otra tarjeta ({activeExtraCards.length + 1} de {maxCards})
                      </Button>
                    )}
                    {paymentError && <p className="text-danger small mt-1 mb-0">{paymentError}</p>}
                    <div className="mt-2">
                      <Button
                        color="success"
                        size="sm"
                        className="mr-2"
                        onClick={handleSavePayment}
                        disabled={savingPayment || Boolean(paymentError)}
                      >
                        {savingPayment ? <Spinner size="sm" /> : "Guardar pago"}
                      </Button>
                      <Button color="secondary" size="sm" outline onClick={() => setEditingPayment(false)}>
                        Cancelar
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}

            {depositApplicable && (
              <div className="kiosk-pos-sale-detail-disbursements mb-3 p-3 bg-light rounded">
                <strong className="d-block mb-2">Desembolsos de esta venta</strong>
                <div className="small mb-2">
                  Efectivo: <strong>{formatCurrency(grossDepositAmount)}</strong>
                  {" · "}
                  Desembolsos: <strong>{formatCurrency(disbursementsTotal)}</strong>
                  {" · "}
                  A depositar: <strong>{formatCurrency(netDepositAmount)}</strong>
                </div>
                {saleDisbursements.length > 0 && (
                  <Table responsive size="sm" className="mb-2">
                    <thead>
                      <tr>
                        <th>Hora</th>
                        <th>Descripción</th>
                        <th className="text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {saleDisbursements.map((row) => (
                        <tr key={row.id || `${row.createdAt}-${row.amount}`}>
                          <td>{formatDateTime(row.createdAt)}</td>
                          <td>{row.description || "—"}</td>
                          <td className="text-right">{formatCurrency(row.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                )}
                {canManageDisbursements ? (
                  <div className="d-flex flex-wrap align-items-end" style={{ gap: 12 }}>
                    <div style={{ minWidth: 120 }}>
                      <Label className="kiosk-pos-label mb-1">Monto</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={disbursementAmount}
                        onChange={(e) => setDisbursementAmount(e.target.value)}
                        placeholder="0.00"
                      />
                    </div>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <Label className="kiosk-pos-label mb-1">Descripción</Label>
                      <Input
                        value={disbursementDescription}
                        onChange={(e) => setDisbursementDescription(e.target.value)}
                        placeholder="Ej. compra de insumo"
                      />
                    </div>
                    <Button color="warning" outline size="sm" onClick={handleAddDisbursement} disabled={savingDisbursement}>
                      {savingDisbursement ? <Spinner size="sm" /> : "Agregar desembolso"}
                    </Button>
                  </div>
                ) : (
                  <div className="small text-muted mb-0">
                    {saleDisbursements.length === 0
                      ? "Sin desembolsos ligados a esta venta."
                      : "Solo puedes agregar desembolsos mientras la caja de la venta sigue abierta."}
                  </div>
                )}
              </div>
            )}

            <div
              className={`kiosk-pos-sale-detail-deposit mb-3 p-3 rounded${
                pendingDeposit ? " kiosk-pos-sale-detail-deposit-pending" : " bg-light"
              }`}
            >
              <div className="d-flex align-items-center justify-content-between mb-2">
                <strong>Boleta de depósito</strong>
                {sale.depositSlipNumber ? (
                  <Badge color="success" className="kiosk-pos-deposit-state-badge">
                    Aplica · Registrada
                  </Badge>
                ) : pendingDeposit ? (
                  <Badge color="warning" className="kiosk-pos-deposit-state-badge">
                    Aplica · Pendiente
                  </Badge>
                ) : depositApplicable ? (
                  <Badge color="secondary" className="kiosk-pos-deposit-state-badge">
                    Sin depósito
                  </Badge>
                ) : (
                  <Badge color="secondary" className="kiosk-pos-deposit-state-badge">
                    No aplica
                  </Badge>
                )}
              </div>
              {depositApplicable && pendingDeposit && (
                <Alert color="warning" className="py-2 mb-2">
                  Esta venta incluye efectivo y aún no tiene boleta de depósito registrada.
                  Depósito neto: <strong>{formatCurrency(netDepositAmount)}</strong>
                  {disbursementsTotal > 0 && (
                    <span className="d-block small mt-1 mb-0 text-muted">
                      Efectivo {formatCurrency(grossDepositAmount)} − desembolsos{" "}
                      {formatCurrency(disbursementsTotal)}
                    </span>
                  )}
                </Alert>
              )}
              {depositApplicable && !pendingDeposit && netDepositAmount <= 0 && !sale.depositSlipNumber && (
                <Alert color="info" className="py-2 mb-2">
                  El efectivo de esta venta fue totalmente desembolsado. No requiere boleta de depósito.
                </Alert>
              )}
              {sale.depositSlipNumber ? (
                <>
                  <div className="small mb-1">
                    <strong>Número:</strong> {sale.depositSlipNumber}
                  </div>
                  <div className="small mb-1">
                    <strong>Banco:</strong>{" "}
                    {sale.depositBankName
                      || (sale.depositBank === "INDUSTRIAL"
                        ? "Banco Industrial"
                        : sale.depositBank === "BANRURAL"
                          ? "BANRURAL"
                          : "Banco G&T Continental")}
                  </div>
                  {sale.depositRecordedAt && (
                    <div className="small text-muted">
                      Registrada {formatDateTime(sale.depositRecordedAt)}
                      {sale.depositRecordedByName ? ` por ${sale.depositRecordedByName}` : ""}
                    </div>
                  )}
                </>
              ) : depositApplicable && pendingDeposit ? (
                <>
                  <Label className="kiosk-pos-label">Banco del depósito *</Label>
                  <div className="d-flex flex-wrap mb-2" style={{ gap: 8 }}>
                    <Button
                      type="button"
                      size="sm"
                      color={depositBank === "GT_CONTINENTAL" ? "primary" : "secondary"}
                      outline={depositBank !== "GT_CONTINENTAL"}
                      onClick={() => setDepositBank("GT_CONTINENTAL")}
                      disabled={savingDeposit}
                    >
                      Banco G&T Continental
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      color={depositBank === "INDUSTRIAL" ? "primary" : "secondary"}
                      outline={depositBank !== "INDUSTRIAL"}
                      onClick={() => setDepositBank("INDUSTRIAL")}
                      disabled={savingDeposit}
                    >
                      Banco Industrial
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      color={depositBank === "BANRURAL" ? "primary" : "secondary"}
                      outline={depositBank !== "BANRURAL"}
                      onClick={() => setDepositBank("BANRURAL")}
                      disabled={savingDeposit}
                    >
                      BANRURAL
                    </Button>
                  </div>
                  <Label className="kiosk-pos-label">Número de boleta *</Label>
                  <Input
                    type="text"
                    maxLength={40}
                    value={depositSlipNumber}
                    onChange={(e) => setDepositSlipNumber(e.target.value)}
                    placeholder="Ej. 1234567890"
                    className="mb-2"
                  />
                  <Button
                    color="warning"
                    size="sm"
                    onClick={handleRegisterDeposit}
                    disabled={savingDeposit || !depositSlipNumber.trim() || !depositBank}
                  >
                    {savingDeposit ? <Spinner size="sm" /> : "Registrar boleta"}
                  </Button>
                  {sale?.testSale ? (
                    <div className="small text-muted mt-2 mb-0">
                      Venta de prueba: la boleta se registra igual para validar el flujo operativo.
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="small text-muted mb-0">
                  Solo aplica a ventas completadas en efectivo o mixtas con efectivo.
                </div>
              )}
            </div>

            <div className="kiosk-pos-sale-detail-fel mb-3 p-3 bg-light rounded">
              <div className="d-flex align-items-center justify-content-between mb-2">
                <strong>Factura electrónica (FEL)</strong>
                {felStatusBadge(felStatus)}
              </div>
              {(felSerie || felNumero) && (
                <div className="small mb-1">
                  <strong>Serie / Número:</strong> {felSerie || "—"} / {felNumero || "—"}
                </div>
              )}
              {internalNumber && (
                <div className="small mb-1">
                  <strong>No. interno:</strong> {internalNumber}
                </div>
              )}
              {felUuid && (
                <div className="small mb-1">
                  <strong>Autorización UUID:</strong> {felUuid}
                </div>
              )}
              {felError && (
                <div className="small text-danger mb-1">
                  <strong>Error:</strong> {felError}
                </div>
              )}
              {invoice?.felCertifiedAt && (
                <div className="small mb-1">
                  <strong>Fecha emisión:</strong> {formatDateTime(invoice.felCertifiedAt)}
                </div>
              )}
              <div className="d-flex flex-wrap mt-2" style={{ gap: "0.5rem" }}>
                {needsFelCertification && (
                  <Button color="primary" size="sm" type="button" onClick={() => setFelCertOpen(true)}>
                    Certificar factura
                  </Button>
                )}
                {canEditFel && invoice?.id && (
                  <Button color="warning" size="sm" outline type="button" onClick={() => setFelEditOpen(true)}>
                    Corregir factura FEL
                  </Button>
                )}
                {canDownloadFelReport && (
                  <Button color="primary" size="sm" outline type="button" onClick={handleDownloadFelReport}>
                    Descargar factura PDF
                  </Button>
                )}
                {canDownloadXml && (
                  <Button color="success" size="sm" type="button" onClick={handleDownloadXml} disabled={downloadingXml}>
                    {downloadingXml ? "Descargando..." : "Descargar XML certificado"}
                  </Button>
                )}
              </div>
            </div>

            <EditTaxInvoiceFelModal
              isOpen={felEditOpen}
              toggle={() => setFelEditOpen(false)}
              invoiceId={invoice?.id}
              initialValues={{
                felUuid,
                felSerie,
                felNumero,
                felCertifiedAt: invoice?.felCertifiedAt || sale?.felCertifiedAt,
              }}
              onSaved={async () => {
                try {
                  const refreshed = await getKioskSaleById(
                    sale.id,
                    kioskLocationId ? Number(kioskLocationId) : undefined
                  );
                  if (onSaleUpdated) await onSaleUpdated(refreshed);
                } catch {
                  if (onSaleUpdated) await onSaleUpdated();
                }
              }}
            />

            <h6 className="mb-2">Productos vendidos</h6>
            <Table responsive size="sm" className="mb-3">
              <thead className="text-primary">
                <tr>
                  <th>Código</th>
                  <th>Producto</th>
                  {showBrandColumn && <th>Marca</th>}
                  <th>Color</th>
                  <th>Cant.</th>
                  <th>P. unit.</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {saleItems.map((item) => (
                  <tr key={item.id || `${item.productId}-${item.colorId}`}>
                    <td>{item.productCode || "—"}</td>
                    <td>
                      {item.productName || "—"}
                      {item.extraRequestId && item.extraDescription ? (
                        <div className="text-muted small">
                          + Complemento: {item.extraDescription} ({formatCurrency(item.extraAmount)} c/u)
                        </div>
                      ) : null}
                    </td>
                    {showBrandColumn && (
                      <td>
                        {kioskDimensionDisplayLabel(item.hardwareCondition, { entreCueros: true }) !== "—" ? (
                          <ProductBrandBadge value={item.hardwareCondition} entreCueros className="ml-0" />
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    <td>{item.colorName || "—"}</td>
                    <td>{formatQty(item.quantity)}</td>
                    <td>{formatCurrency(item.unitPrice)}</td>
                    <td>{formatCurrency(item.lineTotal)}</td>
                  </tr>
                ))}
                {saleItems.length === 0 && (
                  <tr>
                    <td colSpan={showBrandColumn ? 7 : 6} className="text-center text-muted">
                      Sin líneas de detalle.
                    </td>
                  </tr>
                )}
              </tbody>
            </Table>

            <div className="kiosk-pos-sale-detail-totals">
              <div className="d-flex justify-content-between">
                <span>Subtotal</span>
                <strong>{formatCurrency(sale.subtotal ?? sale.totalAmount)}</strong>
              </div>
              {sale.discountAmount != null && Number(sale.discountAmount) > 0 && (
                <div className="d-flex justify-content-between text-success">
                  <span>Descuento</span>
                  <strong>−{formatCurrency(sale.discountAmount)}</strong>
                </div>
              )}
              <div className="d-flex justify-content-between kiosk-pos-sale-detail-total-row">
                <span>Total cobrado</span>
                <strong>{formatCurrency(sale.totalAmount)}</strong>
              </div>
              {sale.paymentMethod === "EFECTIVO" && sale.amountReceived != null && (
                <>
                  <div className="d-flex justify-content-between text-muted small">
                    <span>Recibido</span>
                    <span>{formatCurrency(sale.amountReceived)}</span>
                  </div>
                  {Number(sale.changeAmount || 0) > 0 && (
                    <div className="d-flex justify-content-between text-muted small">
                      <span>Cambio</span>
                      <span>{formatCurrency(sale.changeAmount)}</span>
                    </div>
                  )}
                </>
              )}
              {sale.paymentMethod === "MIXTO" && (
                <>
                  <div className="d-flex justify-content-between text-muted small">
                    <span>Efectivo</span>
                    <span>{formatCurrency(sale.cashAmount)}</span>
                  </div>
                  <div className="d-flex justify-content-between text-muted small">
                    <span>Tarjeta</span>
                    <span>{formatCurrency(sale.cardAmount)}</span>
                  </div>
                </>
              )}
              <div className="d-flex justify-content-between text-muted small mt-1">
                <span>Total unidades</span>
                <span>{formatQty(sale.totalItems)}</span>
              </div>
            </div>
          </>
        )}
      </ModalBody>
      <ModalFooter>
        {canVoidSale && !voidConfirmOpen && (
          <Button color="danger" outline onClick={() => setVoidConfirmOpen(true)}>
            Anular venta
          </Button>
        )}
        {voidConfirmOpen && (
          <div className="d-flex flex-wrap align-items-center mr-auto">
            <Input
              type="text"
              placeholder="Motivo de anulación"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              className="mr-2 mb-2"
              style={{ minWidth: 220 }}
            />
            <Button color="danger" size="sm" className="mr-2 mb-2" onClick={handleVoidSale} disabled={voiding}>
              {voiding ? <Spinner size="sm" /> : "Confirmar anulación"}
            </Button>
            <Button color="secondary" size="sm" outline className="mb-2" onClick={() => setVoidConfirmOpen(false)}>
              Cancelar
            </Button>
          </div>
        )}
        <Button color="secondary" onClick={onClose}>
          Cerrar
        </Button>
      </ModalFooter>
    </Modal>

    <PosInvoiceEmailModal
      isOpen={felCertOpen}
      sale={sale}
      kioskLocationId={kioskLocationId}
      onClose={() => setFelCertOpen(false)}
      onComplete={async (refreshed) => {
        setFelCertOpen(false);
        if (onSaleUpdated) await onSaleUpdated(refreshed);
      }}
    />
    </>
  );
}

export default PosSaleDetailModal;
