import React, { useEffect, useMemo, useRef, useState } from "react";
import { Input, Label, Modal, ModalBody } from "reactstrap";
import FilterableSelect from "components/distribution/FilterableSelect";
import { getCustomerByPhone, lookupTaxpayerByNit } from "services/kioskPosService";
import { formatPromotionOptionLabel } from "utils/productAudienceHelper";
import {
  formatCurrency,
  formatFelCustomerName,
  formatQty,
  formatVoucherDiffAlert,
  isValidGuatemalaNit,
  normalizeFelReceptorEmail,
  normalizeNit,
  POS_CARD_BRANDS,
  DEFAULT_POS_CARD_BRAND,
  MAX_MIXED_CARDS,
  extraCardsPayload,
  isEntrecuerosPosMode,
  describeEntrecuerosPriceState,
} from "./posUtils";
import {
  entrecuerosCartQuantities,
  entrecuerosVolumeKey,
  lineReceivesEntrecuerosCourtesy,
} from "utils/entrecuerosPriceLists";
import { cartLinesForEntrecuerosVolume, isUnitPriceEdited } from "./posPriceOverride";

const QUICK_CASH = [50, 100, 200, 500];

const PAYMENT_METHODS = [
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TARJETA", label: "Tarjeta" },
  { value: "MIXTO", label: "Mixto" },
];

const ENTRECUEROS_PAYMENT_METHODS = [
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
  { value: "MIXTO", label: "Mixto" },
];

const WA_MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const WA_MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
// Años de nacimiento que se ofrecen: del año en curso hacia atrás.
const WA_BIRTH_YEARS = Array.from({ length: 100 }, (_, i) => new Date().getFullYear() - i);


const EMPTY_CARDS = [];
const EMPTY_PROMOTIONS = [];

const formatPromoDate = (ymd) => {
  const [y, m, d] = String(ymd || "").slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : "";
};

/** Nombre + hasta cuándo estuvo vigente, para distinguir promociones repetidas. */
const formatPastPromotionLabel = (promo) => {
  const end = formatPromoDate(promo?.endDate);
  const start = formatPromoDate(promo?.startDate);
  let when = "desactivada";
  if (end) when = start ? `del ${start} al ${end}` : `hasta el ${end}`;
  else if (start) when = `desde el ${start}, desactivada`;
  return `${formatPromotionOptionLabel(promo)} (${when})`;
};


function PosCheckoutModal({
  isOpen,
  onClose,
  cartItemCount,
  estimatedSubtotal,
  estimatedDiscount,
  estimatedTotal,
  promotions,
  /** Promociones que ya terminaron: solo llegan si el usuario es administrador. */
  pastPromotions = EMPTY_PROMOTIONS,
  canUsePastPromotions = false,
  selectedPromotionId,
  onPromotionChange,
  notes,
  onNotesChange,
  comments,
  onCommentsChange,
  saving,
  onConfirm,
  /** Miraflores: precios editados = total final, sin descuento encima. */
  lockFinalPrices = false,
  posMode = "STANDARD",
  cart = [],
  /** Promociones dinámicas: el descuento puede depender del método de pago (lo recalcula el back). */
  onPaymentMethodChange,
  promotionHints = [],
  estimatingDiscount = false,
  /** Código de cliente (garantía de una compra anterior): descuento solo con el mismo celular. */
  customerCode = "",
  onCustomerCodeChange,
  onPhoneChange,
  customerCodeInfo = null,
  /** WhatsApp: qué está activo (factura, ofertas, descuento con código). Null o apagado = cobro de siempre. */
  wa = null,
}) {
  const [paymentMethod, setPaymentMethod] = useState("EFECTIVO");
  useEffect(() => {
    if (typeof onPaymentMethodChange === "function") {
      onPaymentMethodChange(isOpen ? paymentMethod : null);
    }
  }, [isOpen, paymentMethod, onPaymentMethodChange]);
  const [amountReceived, setAmountReceived] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [cardAmount, setCardAmount] = useState("");
  const [cardAuthNumber, setCardAuthNumber] = useState("");
  const [cardLast4, setCardLast4] = useState("");
  const [cardBrand, setCardBrand] = useState(DEFAULT_POS_CARD_BRAND);
  const [cardVoucherAmount, setCardVoucherAmount] = useState("");
  const [splitTwoCards, setSplitTwoCards] = useState(false);
  const [card1Amount, setCard1Amount] = useState("");
  const [card2Amount, setCard2Amount] = useState("");
  const [card2AuthNumber, setCard2AuthNumber] = useState("");
  const [card2Last4, setCard2Last4] = useState("");
  const [card2Brand, setCard2Brand] = useState(DEFAULT_POS_CARD_BRAND);
  const [card2VoucherAmount, setCard2VoucherAmount] = useState("");
  // Pago MIXTO: tarjetas 2 a 4 (la tarjeta 1 usa los campos de arriba).
  const [mixExtraCards, setMixExtraCards] = useState([]);
  const [chargeWithoutDiscount, setChargeWithoutDiscount] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [customerTaxId, setCustomerTaxId] = useState("CF");
  const [customerName, setCustomerName] = useState("CONSUMIDOR FINAL");
  const [invoiceEmail, setInvoiceEmail] = useState("");
  const [invoicePhone, setInvoicePhone] = useState("");
  const [whatsappName, setWhatsappName] = useState("");
  const [whatsappGender, setWhatsappGender] = useState("");
  const [whatsappBirthDay, setWhatsappBirthDay] = useState("");
  const [whatsappBirthMonth, setWhatsappBirthMonth] = useState("");
  const [whatsappBirthYear, setWhatsappBirthYear] = useState("");
  useEffect(() => {
    if (typeof onPhoneChange === "function") onPhoneChange(isOpen ? invoicePhone : "");
  }, [isOpen, invoicePhone, onPhoneChange]);
  const [invoiceContactError, setInvoiceContactError] = useState("");
  // Cliente que ya compró con este celular: su código es único y sus datos se llenan solos.
  const [knownCustomer, setKnownCustomer] = useState(null);
  const [autoCodeNote, setAutoCodeNote] = useState("");
  const autoCodeRef = useRef("");
  const taxIdRef = useRef(customerTaxId);
  taxIdRef.current = customerTaxId;
  const waActive = Boolean(wa?.active);
  const phoneDigits = String(invoicePhone || "").replace(/\D/g, "");
  const phoneKey = waActive && isOpen && phoneDigits.length >= 8 ? phoneDigits.slice(-8) : "";
  useEffect(() => {
    setKnownCustomer(null);
    setAutoCodeNote("");
    if (!phoneKey) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const found = await getCustomerByPhone(phoneKey);
        if (cancelled || !found?.found) return;
        setKnownCustomer(found);
        // Solo se llena lo que la encargada no haya escrito ya.
        setWhatsappName((prev) => prev || found.name || "");
        setWhatsappGender((prev) => prev || found.gender || "");
        if (found.birthDay && found.birthMonth) {
          setWhatsappBirthMonth((prev) => prev || String(found.birthMonth));
          setWhatsappBirthDay((prev) => prev || String(found.birthDay));
        }
        if (found.birthYear) setWhatsappBirthYear((prev) => prev || String(found.birthYear));
        if (found.taxId && found.taxName && normalizeNit(taxIdRef.current || "CF") === "CF") {
          setCustomerTaxId(found.taxId);
          setCustomerName(formatFelCustomerName(found.taxName));
        }
      } catch (err) {
        // Sin conexión con el módulo de WhatsApp el cobro sigue igual, llenado a mano.
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [phoneKey]);
  // Si hoy su código tiene un descuento programado, se pone solo en el cobro.
  const knownCode = knownCustomer?.code || "";
  const knownHasDiscount = Boolean(knownCustomer?.discounts?.length);
  useEffect(() => {
    if (!knownCode || !knownHasDiscount || lockFinalPrices) return;
    if (String(customerCode || "").trim() || typeof onCustomerCodeChange !== "function") return;
    if (autoCodeRef.current === `${phoneKey}:${knownCode}`) return; // ya se puso una vez: si la borran, no vuelve
    autoCodeRef.current = `${phoneKey}:${knownCode}`;
    onCustomerCodeChange(knownCode);
  }, [knownCode, knownHasDiscount, lockFinalPrices, customerCode, onCustomerCodeChange, phoneKey]);
  // Un código puesto por el sistema que al final no aplica (p. ej. compra mínima) se quita solo: no debe trabar el cobro.
  const codeBlocked = Boolean(customerCodeInfo?.blocking);
  const codeBlockedMessage = customerCodeInfo?.message || "";
  useEffect(() => {
    if (!codeBlocked || !knownCode || estimatingDiscount) return;
    if (autoCodeRef.current !== `${phoneKey}:${knownCode}`) return;
    if (String(customerCode || "").trim().toUpperCase() !== knownCode.toUpperCase()) return;
    if (typeof onCustomerCodeChange !== "function") return;
    setAutoCodeNote(codeBlockedMessage);
    onCustomerCodeChange("");
  }, [codeBlocked, codeBlockedMessage, knownCode, estimatingDiscount, customerCode, onCustomerCodeChange, phoneKey]);
  useEffect(() => {
    if (!isOpen) autoCodeRef.current = "";
  }, [isOpen]);
  const [taxLookupLoading, setTaxLookupLoading] = useState(false);
  const [taxLookupError, setTaxLookupError] = useState("");
  const [requestInvoice, setRequestInvoice] = useState(false);
  const [shippingSheetNumber, setShippingSheetNumber] = useState("");
  const entrecueros = isEntrecuerosPosMode({ posMode });
  const paymentMethods = entrecueros ? ENTRECUEROS_PAYMENT_METHODS : PAYMENT_METHODS;
  const checkoutTiers = useMemo(() => {
    if (!entrecueros) return [];
    const volumeCart = cartLinesForEntrecuerosVolume(cart);
    const { qtyByKey, courtesyActive } = entrecuerosCartQuantities(volumeCart);
    const seen = new Set();
    const rows = volumeCart.reduce((acc, line) => {
      const key = entrecuerosVolumeKey(line);
      if (seen.has(key)) return acc;
      seen.add(key);
      const groupedQty = qtyByKey[key];
      const groupQty = groupedQty != null ? groupedQty : Number(line.quantity || 0);
      const courtesy = lineReceivesEntrecuerosCourtesy(line, groupedQty || 0, courtesyActive);
      const state = describeEntrecuerosPriceState(line, groupQty, courtesy);
      acc.push({
        key,
        productId: line.productId,
        productName: line.productName,
        productCode: line.productCode,
        priceOverridden: false,
        ...state,
      });
      return acc;
    }, []);
    (cart || []).forEach((line) => {
      if (!isUnitPriceEdited(line)) return;
      rows.push({
        key: line.key || `${line.productId}-edited`,
        productId: line.productId,
        productName: line.productName,
        productCode: line.productCode,
        priceOverridden: true,
        qty: Number(line.quantity || 0),
        unitPrice: Number(line.unitPrice || 0),
        tiers: [],
      });
    });
    return rows;
  }, [cart, entrecueros]);

  useEffect(() => {
    if (!isOpen) return;
    setPaymentMethod("EFECTIVO");
    setAmountReceived("");
    setCashAmount("");
    setCardAmount("");
    setCardAuthNumber("");
    setCardLast4("");
    setCardBrand(DEFAULT_POS_CARD_BRAND);
    setCardVoucherAmount("");
    setSplitTwoCards(false);
    setCard1Amount("");
    setCard2Amount("");
    setCard2AuthNumber("");
    setCard2Last4("");
    setCard2Brand(DEFAULT_POS_CARD_BRAND);
    setCard2VoucherAmount("");
    setMixExtraCards([]);
    setChargeWithoutDiscount(Boolean(lockFinalPrices));
    setNotesOpen(Boolean(notes));
    setCustomerTaxId("CF");
    setCustomerName("CONSUMIDOR FINAL");
    setInvoiceEmail("");
    setInvoicePhone("");
    setWhatsappName("");
    setWhatsappGender("");
    setWhatsappBirthDay("");
    setWhatsappBirthMonth("");
    setWhatsappBirthYear("");
    setInvoiceContactError("");
    setTaxLookupError("");
    setRequestInvoice(false);
    setShippingSheetNumber("");
  }, [isOpen, notes, lockFinalPrices]);

  const lookupTaxId = async () => {
    const nit = normalizeNit(customerTaxId);
    setTaxLookupError("");
    if (!nit || nit === "CF") {
      setCustomerTaxId("CF");
      setCustomerName("CONSUMIDOR FINAL");
      return;
    }
    if (!isValidGuatemalaNit(nit)) {
      setTaxLookupError("El NIT ingresado no es válido en Guatemala.");
      return;
    }
    try {
      setTaxLookupLoading(true);
      const result = await lookupTaxpayerByNit(nit);
      setCustomerTaxId(result?.taxId || nit);
      setCustomerName(formatFelCustomerName(result?.customerName || ""));
      if (!result?.customerName) {
        setTaxLookupError("La consulta no devolvió nombre de cliente.");
      }
    } catch (err) {
      setTaxLookupError(err.message || "No se pudo consultar el NIT.");
      setCustomerName("");
    } finally {
      setTaxLookupLoading(false);
    }
  };

  const handleTaxIdChange = (value) => {
    setCustomerTaxId(value);
    setTaxLookupError("");
    if (normalizeNit(value) === "CF") {
      setCustomerName("CONSUMIDOR FINAL");
    }
  };

  const noDiscount = lockFinalPrices || chargeWithoutDiscount;
  const checkoutDiscount = noDiscount ? 0 : Number(estimatedDiscount || 0);
  const checkoutTotal = noDiscount
    ? Number(estimatedSubtotal || 0)
    : Number(estimatedTotal || 0);

  const expectedCard1Amount = useMemo(() => {
    if (paymentMethod === "TARJETA" && splitTwoCards) {
      return Number(card1Amount || 0);
    }
    if (paymentMethod === "TARJETA") {
      return checkoutTotal;
    }
    if (paymentMethod === "MIXTO") {
      return Number(cardAmount || 0);
    }
    return 0;
  }, [paymentMethod, splitTwoCards, card1Amount, cardAmount, checkoutTotal]);

  const expectedCard2Amount = useMemo(
    () => (paymentMethod === "TARJETA" && splitTwoCards ? Number(card2Amount || 0) : 0),
    [paymentMethod, splitTwoCards, card2Amount]
  );

  // Prefill voucher con el monto de factura (editable si el terminal cobró distinto).
  useEffect(() => {
    if (paymentMethod === "TARJETA" && !splitTwoCards && checkoutTotal > 0) {
      setCardVoucherAmount(String(checkoutTotal.toFixed(2)));
      setCard2VoucherAmount("");
    }
  }, [paymentMethod, splitTwoCards, checkoutTotal]);

  useEffect(() => {
    if (paymentMethod === "TARJETA" && splitTwoCards) {
      if (Number(card1Amount || 0) > 0) {
        setCardVoucherAmount(String(Number(card1Amount).toFixed(2)));
      }
      if (Number(card2Amount || 0) > 0) {
        setCard2VoucherAmount(String(Number(card2Amount).toFixed(2)));
      }
    }
  }, [paymentMethod, splitTwoCards, card1Amount, card2Amount]);

  useEffect(() => {
    if (paymentMethod === "MIXTO" && Number(cardAmount || 0) > 0) {
      setCardVoucherAmount(String(Number(cardAmount).toFixed(2)));
    }
  }, [paymentMethod, cardAmount]);

  const changePreview = useMemo(() => {
    if (paymentMethod !== "EFECTIVO" && paymentMethod !== "MIXTO") return 0;
    const total = checkoutTotal;
    if (paymentMethod === "MIXTO") {
      const cash = Number(cashAmount || 0);
      const received = Number(amountReceived || cash);
      return Math.max(0, received - cash);
    }
    const received = Number(amountReceived || 0);
    return Math.max(0, received - total);
  }, [paymentMethod, amountReceived, cashAmount, checkoutTotal]);

  const cashInsufficient =
    paymentMethod === "EFECTIVO" && Number(amountReceived || 0) < checkoutTotal;

  const requiresCardData =
    !entrecueros
    && (paymentMethod === "TARJETA" || (paymentMethod === "MIXTO" && Number(cardAmount || 0) > 0));
  const requiresTransferRef =
    entrecueros
    && (paymentMethod === "TRANSFERENCIA" || (paymentMethod === "MIXTO" && Number(cardAmount || 0) > 0));
  const transferRefIncomplete = requiresTransferRef && !cardAuthNumber.trim();
  const card1DataIncomplete =
    requiresCardData
    && (
      !cardAuthNumber.trim()
      || !/^\d{4}$/.test(cardLast4.trim())
      || !cardBrand.trim()
      || !(Number(cardVoucherAmount || 0) > 0)
    );
  const splitAmountsInvalid =
    paymentMethod === "TARJETA"
    && splitTwoCards
    && (
      Number(card1Amount || 0) <= 0
      || Number(card2Amount || 0) <= 0
      || Math.abs(Number(card1Amount || 0) + Number(card2Amount || 0) - checkoutTotal) > 0.009
    );
  // En MIXTO se pueden cobrar hasta 4 tarjetas distintas: la 1 más las adicionales.
  const mixExtras = paymentMethod === "MIXTO" && !entrecueros ? mixExtraCards : EMPTY_CARDS;
  const mixExtrasTotal = mixExtras.reduce((sum, card) => sum + Number(card.amount || 0), 0);
  const mixCardsTotal = Number(cardAmount || 0) + mixExtrasTotal;
  const mixRemaining = checkoutTotal - Number(cashAmount || 0) - mixCardsTotal;
  const mixtoInvalid = paymentMethod === "MIXTO" && Math.abs(mixRemaining) > 0.009;
  const mixExtrasIncomplete = mixExtras.some(
    (card) =>
      !(Number(card.amount || 0) > 0)
      || !card.authNumber.trim()
      || !/^\d{4}$/.test(card.last4.trim())
      || !card.brand.trim()
      || !(Number(card.voucherAmount || 0) > 0)
  ) || (mixExtras.length > 0 && !(Number(cardAmount || 0) > 0));
  const updateMixExtraCard = (index, patch) =>
    setMixExtraCards((prev) => prev.map((card, i) => (i === index ? { ...card, ...patch } : card)));
  const addMixExtraCard = () =>
    setMixExtraCards((prev) =>
      prev.length >= MAX_MIXED_CARDS - 1
        ? prev
        : [
          ...prev,
          {
            // Propone lo que falta por cubrir, editable.
            amount: mixRemaining > 0.009 ? mixRemaining.toFixed(2) : "",
            voucherAmount: mixRemaining > 0.009 ? mixRemaining.toFixed(2) : "",
            authNumber: "",
            last4: "",
            brand: DEFAULT_POS_CARD_BRAND,
          },
        ]
    );
  const removeMixExtraCard = (index) =>
    setMixExtraCards((prev) => prev.filter((_, i) => i !== index));
  const card2DataIncomplete =
    paymentMethod === "TARJETA"
    && splitTwoCards
    && (
      !card2AuthNumber.trim()
      || !/^\d{4}$/.test(card2Last4.trim())
      || !card2Brand.trim()
      || !(Number(card2VoucherAmount || 0) > 0)
    );
  const cardDataIncomplete = card1DataIncomplete || card2DataIncomplete || mixExtrasIncomplete;

  const voucher1Diff = requiresCardData
    ? Number(cardVoucherAmount || 0) - expectedCard1Amount
    : 0;
  const voucher2Diff =
    paymentMethod === "TARJETA" && splitTwoCards
      ? Number(card2VoucherAmount || 0) - expectedCard2Amount
      : 0;
  const showVoucher1Diff = requiresCardData && Math.abs(voucher1Diff) > 0.009;
  const showVoucher2Diff =
    paymentMethod === "TARJETA" && splitTwoCards && Math.abs(voucher2Diff) > 0.009;

  const promotionOptions = useMemo(
    () =>
      (promotions || []).map((promo) => ({
        value: String(promo.id),
        label: formatPromotionOptionLabel(promo),
      })),
    [promotions]
  );

  const pastPromotionOptions = useMemo(
    () =>
      (pastPromotions || []).map((promo) => ({
        value: String(promo.id),
        label: formatPastPromotionLabel(promo),
      })),
    [pastPromotions]
  );
  const pastPromotionSelected = pastPromotionOptions.some(
    (option) => option.value === String(selectedPromotionId || "")
  );

  const nitInvalid =
    normalizeNit(customerTaxId) !== "CF" &&
    !isValidGuatemalaNit(customerTaxId) &&
    String(customerTaxId || "").trim() !== "";

  const invoiceIncomplete =
    normalizeNit(customerTaxId) !== "CF" && !String(customerName || "").trim();
  const shippingSheetIncomplete = entrecueros && !String(shippingSheetNumber || "").trim();

  const canConfirm =
    !saving
    && !cashInsufficient
    && !nitInvalid
    && !invoiceIncomplete
    && !shippingSheetIncomplete
    && !taxLookupLoading
    && !cardDataIncomplete
    && !transferRefIncomplete
    && !splitAmountsInvalid
    && !mixtoInvalid;

  const setExact = () => setAmountReceived(String(checkoutTotal.toFixed(2)));

  const addCash = (value) => {
    const current = Number(amountReceived || 0);
    setAmountReceived(String((current + value).toFixed(2)));
  };

  const handleConfirm = () => {
    const normalizedTaxId = normalizeNit(customerTaxId || "CF") || "CF";
    const normalizedEmail = normalizeFelReceptorEmail(invoiceEmail);
    if (normalizedEmail) {
      const parts = normalizedEmail.split(";");
      const invalid = parts.some((part) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(part));
      if (invalid) {
        setInvoiceContactError(
          "Ingrese un correo válido. Varios correos: sepárelos con punto y coma (;) sin espacios."
        );
        return;
      }
    }
    setInvoiceContactError("");
    const codeText = String(customerCode || "").trim();
    if (codeText && !noDiscount) {
      if (String(invoicePhone || "").replace(/\D/g, "").length < 8) {
        setInvoiceContactError("El código de cliente solo vale con el celular de su compra: ingrésalo arriba o borra el código.");
        return;
      }
      if (estimatingDiscount || !customerCodeInfo) {
        setInvoiceContactError("Revisando el código de cliente… intenta de nuevo en un momento.");
        return;
      }
      if (customerCodeInfo.blocking) {
        setInvoiceContactError(`${customerCodeInfo.message} Borra el código para cobrar sin él.`);
        return;
      }
    }

    const waProfileOk = Boolean(wa?.active) && String(invoicePhone || "").replace(/\D/g, "").length >= 8;
    onConfirm({
      paymentMethod,
      amountReceived: amountReceived ? Number(amountReceived) : null,
      cashAmount: cashAmount ? Number(cashAmount) : null,
      cardAmount:
        paymentMethod === "TRANSFERENCIA"
          ? checkoutTotal
          : paymentMethod === "TARJETA" && splitTwoCards
            ? Number(card1Amount)
            : mixExtras.length > 0
              // MIXTO con varias tarjetas: va el total de tarjeta; el desglose en card2..card4.
              ? Number(mixCardsTotal.toFixed(2))
              : cardAmount
                ? Number(cardAmount)
                : null,
      cardAuthNumber: (requiresCardData || requiresTransferRef) ? cardAuthNumber.trim() : null,
      cardLast4: requiresCardData ? cardLast4.trim() : null,
      cardBrand: requiresCardData ? cardBrand.trim() : null,
      cardVoucherAmount: requiresCardData ? Number(cardVoucherAmount) : null,
      ...(mixExtras.length > 0
        ? extraCardsPayload(mixExtras)
        : {
          ...extraCardsPayload([]),
          card2Amount:
            paymentMethod === "TARJETA" && splitTwoCards ? Number(card2Amount) : null,
          card2AuthNumber:
            paymentMethod === "TARJETA" && splitTwoCards ? card2AuthNumber.trim() : null,
          card2Last4:
            paymentMethod === "TARJETA" && splitTwoCards ? card2Last4.trim() : null,
          card2Brand:
            paymentMethod === "TARJETA" && splitTwoCards ? card2Brand.trim() : null,
          card2VoucherAmount:
            paymentMethod === "TARJETA" && splitTwoCards ? Number(card2VoucherAmount) : null,
        }),
      promotionId: noDiscount ? null : (selectedPromotionId || null),
      chargeWithoutDiscount: noDiscount,
      notes: notes || null,
      comments: comments || null,
      customerTaxId: normalizedTaxId,
      customerName:
        normalizedTaxId === "CF"
          ? "CONSUMIDOR FINAL"
          : String(customerName || "").trim(),
      invoiceEmail: normalizedEmail || null,
      invoicePhone: String(invoicePhone || "").trim() || null,
      whatsappName: String(whatsappName || "").trim() || null,
      whatsappGender: waProfileOk ? whatsappGender || null : null,
      // El cumpleaños solo viaja completo: día y mes.
      whatsappBirthDay: waProfileOk && whatsappBirthDay && whatsappBirthMonth ? Number(whatsappBirthDay) : null,
      whatsappBirthMonth: waProfileOk && whatsappBirthDay && whatsappBirthMonth ? Number(whatsappBirthMonth) : null,
      whatsappBirthYear: waProfileOk && whatsappBirthYear ? Number(whatsappBirthYear) : null,
      whatsappOffers: Boolean(wa?.active && String(invoicePhone || "").replace(/\D/g, "").length >= 8),
      requestInvoice: entrecueros ? Boolean(requestInvoice) : true,
      shippingSheetNumber: entrecueros ? String(shippingSheetNumber || "").trim() : null,
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      toggle={onClose}
      centered
      className="kiosk-pos-checkout-modal"
    >
      <div className="kiosk-pos-checkout-header">
        <h5 className="modal-title">Cobrar venta</h5>
        <button type="button" className="close" onClick={onClose} aria-label="Cerrar">
          <span aria-hidden="true">&times;</span>
        </button>
      </div>

      <ModalBody>
        <div className="kiosk-pos-checkout-metrics">
          <div className="kiosk-pos-metric">
            <div className="kiosk-pos-metric-value">{formatQty(cartItemCount)}</div>
            <div className="kiosk-pos-metric-label">ítems</div>
          </div>
          {checkoutDiscount > 0 && (
            <div className="kiosk-pos-metric">
              <div className="kiosk-pos-metric-value strikethrough">{formatCurrency(estimatedSubtotal)}</div>
              <div className="kiosk-pos-metric-label">subtotal</div>
            </div>
          )}
          <div className="kiosk-pos-metric">
            <div className="kiosk-pos-metric-value primary">{formatCurrency(checkoutTotal)}</div>
            <div className="kiosk-pos-metric-label">{estimatingDiscount ? "calculando promoción…" : "total a cobrar"}</div>
          </div>
        </div>
        {(promotionHints || []).map((hint, i) => (
          <div key={`checkout-hint-${i}`} className="pos-promo-hint mb-2">
            {hint}
          </div>
        ))}

        {lockFinalPrices && !entrecueros ? (
          <div className="kiosk-pos-checkout-section">
            <div className="text-muted small">
              Precios editados: se cobra y factura exactamente el total mostrado (sin descuento adicional).
            </div>
          </div>
        ) : entrecueros ? (
          <div className="kiosk-pos-checkout-section">
            <div className="text-muted small mb-2">
              Precio por cantidad del mismo código. 4 piezas cobran el precio de 3+.
            </div>
            {checkoutTiers.map((row) => (
              <div key={`chk-tier-${row.key}`} className="kiosk-pos-tier-block mb-2">
                <div className="kiosk-pos-item-sub mb-1">
                  {row.productCode} · {formatQty(row.qty)} pzas
                </div>
                {row.priceOverridden ? (
                  <div className="kiosk-pos-tier-hint">
                    Precio editado: {formatCurrency(row.unitPrice)} c/u
                  </div>
                ) : (
                  <>
                    <div className="kiosk-pos-tier-row">
                      {row.tiers.map((tier) => (
                        <span
                          key={`${row.key}-${tier.minQty}`}
                          className={`kiosk-pos-tier-chip ${row.active.minQty === tier.minQty ? "active" : ""}`}
                        >
                          {tier.label} {formatCurrency(tier.unitPrice)}
                        </span>
                      ))}
                    </div>
                    <div className="kiosk-pos-tier-hint">
                      Precio vigente {row.active.label}: {formatCurrency(row.active.unitPrice)} c/u
                      {row.next
                        ? `. Faltan ${formatQty(row.missing)} para ${row.next.label} a ${formatCurrency(row.next.unitPrice)}.`
                        : "."}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="kiosk-pos-checkout-section">
            <div className="custom-control custom-checkbox mb-0">
              <Input
                type="checkbox"
                id="pos-charge-without-discount"
                checked={chargeWithoutDiscount}
                onChange={(e) => setChargeWithoutDiscount(e.target.checked)}
              />
              <Label className="custom-control-label" for="pos-charge-without-discount">
                Cobrar sin descuento (precio normal)
              </Label>
            </div>
            <div className="text-muted small mt-1">
              Ignora las promociones automáticas; cobra el subtotal de catálogo.
            </div>
          </div>
        )}

        <div className="kiosk-pos-checkout-section">
          <Label className="kiosk-pos-label">Datos de facturación</Label>
          <div className="d-flex flex-wrap align-items-end" style={{ gap: 8 }}>
            <div style={{ flex: "1 1 140px" }}>
              <Label className="kiosk-pos-label small mb-1">NIT / CF</Label>
              <Input
                className="kiosk-pos-input-lg"
                value={customerTaxId}
                onChange={(e) => handleTaxIdChange(e.target.value)}
                onBlur={lookupTaxId}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    lookupTaxId();
                  }
                }}
                placeholder="CF o NIT"
                disabled={taxLookupLoading}
              />
            </div>
            <button
              type="button"
              className="kiosk-pos-quick-btn kiosk-pos-quick-exact"
              onClick={() => {
                setCustomerTaxId("CF");
                setCustomerName("CONSUMIDOR FINAL");
                setTaxLookupError("");
              }}
              disabled={taxLookupLoading}
            >
              CF
            </button>
            <button
              type="button"
              className="kiosk-pos-quick-btn kiosk-pos-quick-add"
              onClick={lookupTaxId}
              disabled={taxLookupLoading}
            >
              {taxLookupLoading ? "Consultando..." : "Consultar NIT"}
            </button>
          </div>
          <Label className="kiosk-pos-label mt-2 small mb-1">Nombre en factura</Label>
          <Input
            className="kiosk-pos-input-lg"
            value={customerName}
            readOnly={normalizeNit(customerTaxId) !== "CF"}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Se llena al consultar el NIT"
          />
          {taxLookupError && <div className="text-danger small mt-1">{taxLookupError}</div>}
          {nitInvalid && <div className="text-danger small mt-1">NIT inválido</div>}
          {invoiceIncomplete && !taxLookupError && (
            <div className="text-warning small mt-1">Consulte el NIT para obtener el nombre en factura</div>
          )}
          <Label className="kiosk-pos-label mt-2 small mb-1">
            Correo para factura <span className="text-muted">(opcional)</span>
          </Label>
          <Input
            type="email"
            className="kiosk-pos-input-lg"
            value={invoiceEmail}
            onChange={(e) => {
              setInvoiceEmail(e.target.value);
              setInvoiceContactError("");
            }}
            placeholder="cliente@correo.com"
            disabled={saving}
          />
          <small className="text-muted d-block mt-1">
            Varios correos: punto y coma sin espacios. Vacío = certificar sin envío.
          </small>
          <Label className="kiosk-pos-label mt-2 small mb-1">
            Teléfono / celular <span className="text-muted">(opcional)</span>
          </Label>
          <Input
            className="kiosk-pos-input-lg"
            value={invoicePhone}
            onChange={(e) => setInvoicePhone(e.target.value)}
            placeholder="Ej. 50212345678"
            disabled={saving}
          />
          {wa?.active && String(invoicePhone || "").replace(/\D/g, "").length >= 8 && (
            <div
              className="mt-2 rounded"
              style={{ background: "#e3f3ec", border: "1px solid #b5dec9", padding: "12px 14px", color: "#0a4f39" }}
            >
              <div className="d-flex" style={{ gap: 10 }}>
                <i className="fa fa-whatsapp" style={{ color: "#0b6e4f", fontSize: 20, marginTop: 1 }} aria-hidden="true" />
                <div>
                  {wa.invoiceActive && (
                    <div style={{ fontWeight: 600, fontSize: 14 }}>
                      Al certificar, el cliente recibe por WhatsApp su factura y su garantía de {wa.warrantyMonths} meses.
                    </div>
                  )}
                </div>
              </div>
              {knownCustomer && (
                <div
                  className="mt-2 rounded"
                  style={{ background: "#fff", border: "1px solid #b5dec9", padding: "8px 12px", fontSize: 13 }}
                  role="status"
                >
                  <div style={{ fontWeight: 700 }}>
                    Cliente que ya compró{knownCustomer.name ? `: ${knownCustomer.name}` : ""} · código {knownCustomer.code}
                  </div>
                  <div>
                    Es su código de siempre: no se le genera otro y le llega el mismo con esta factura.
                    {Number(knownCustomer.purchases) > 0 ? ` Compras anteriores: ${knownCustomer.purchases}.` : ""}
                  </div>
                  {(knownCustomer.discounts || []).map((text) => (
                    <div key={text} style={{ fontWeight: 600, color: "#0b6e4f" }}>🎁 {text}</div>
                  ))}
                </div>
              )}
              <div className="d-flex flex-wrap mt-2" style={{ gap: 16 }}>
                <div>
                  <div className="small mb-1" style={{ fontWeight: 600, color: "#0a4f39" }}>¿Hombre o mujer?</div>
                  <div className="d-flex" style={{ gap: 6 }} role="group" aria-label="Sexo del cliente">
                    {[["HOMBRE", "Hombre"], ["MUJER", "Mujer"]].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={whatsappGender === value}
                        disabled={saving}
                        onClick={() => setWhatsappGender(whatsappGender === value ? "" : value)}
                        style={{
                          minHeight: 44,
                          padding: "0 16px",
                          borderRadius: 8,
                          fontWeight: 600,
                          border: `1px solid ${whatsappGender === value ? "#0b6e4f" : "#b5dec9"}`,
                          background: whatsappGender === value ? "#0b6e4f" : "#fff",
                          color: whatsappGender === value ? "#fff" : "#0a4f39",
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label for="pos-wa-bday" className="small mb-1" style={{ fontWeight: 600, color: "#0a4f39" }}>
                    Fecha de nacimiento (día, mes y año)
                  </Label>
                  <div className="d-flex" style={{ gap: 6 }}>
                    <Input
                      id="pos-wa-bday"
                      type="select"
                      aria-label="Día de nacimiento"
                      value={whatsappBirthDay}
                      onChange={(e) => setWhatsappBirthDay(e.target.value)}
                      disabled={saving}
                      style={{ minHeight: 44, width: 90 }}
                    >
                      <option value="">Día</option>
                      {Array.from({ length: WA_MONTH_DAYS[Number(whatsappBirthMonth) - 1] || 31 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </Input>
                    <Input
                      type="select"
                      aria-label="Mes de nacimiento"
                      value={whatsappBirthMonth}
                      onChange={(e) => {
                        const month = e.target.value;
                        setWhatsappBirthMonth(month);
                        if (month && Number(whatsappBirthDay) > WA_MONTH_DAYS[Number(month) - 1]) setWhatsappBirthDay("");
                      }}
                      disabled={saving}
                      style={{ minHeight: 44, width: 150 }}
                    >
                      <option value="">Mes</option>
                      {WA_MONTHS.map((m, i) => (
                        <option key={m} value={i + 1}>{m}</option>
                      ))}
                    </Input>
                    <Input
                      type="select"
                      aria-label="Año de nacimiento"
                      value={whatsappBirthYear}
                      onChange={(e) => setWhatsappBirthYear(e.target.value)}
                      disabled={saving}
                      style={{ minHeight: 44, width: 110 }}
                    >
                      <option value="">Año</option>
                      {WA_BIRTH_YEARS.map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </Input>
                  </div>
                </div>
              </div>
              <div className="small mt-1" style={{ color: "#245e49" }}>
                {wa.birthdayEnabled
                  ? `Opcionales. En su cumpleaños recibe un saludo y ${wa.birthdayBenefit} con su código.`
                  : "Opcionales. Sirven para mandarle ofertas que sí le interesen y saludarle en su cumpleaños."}
              </div>
              {normalizeNit(customerTaxId) === "CF" && (
                <>
                  <Label for="pos-wa-name" className="small mb-1 mt-2" style={{ fontWeight: 600, color: "#0a4f39" }}>
                    ¿Cómo se llama el cliente? (para saludarle por WhatsApp)
                  </Label>
                  <Input
                    id="pos-wa-name"
                    className="kiosk-pos-input-lg"
                    value={whatsappName}
                    onChange={(e) => setWhatsappName(e.target.value)}
                    placeholder="Ej. María"
                    disabled={saving}
                  />
                  <div className="small mt-1" style={{ color: "#245e49" }}>
                    La factura sigue saliendo a CF; el nombre solo se usa en el mensaje. Si lo dejas vacío dice «¡Hola 👋!».
                  </div>
                </>
              )}
            </div>
          )}
          {wa?.invoiceActive && String(invoicePhone || "").replace(/\D/g, "").length < 8 && (
            <div className="mt-2 small text-muted">
              Con el celular, el cliente recibe su factura y su garantía por WhatsApp. Sin celular, la venta sigue igual.
            </div>
          )}
          {!lockFinalPrices && (
            <>
              <Label for="pos-customer-code" className="kiosk-pos-label mt-3 small mb-1">
                Código de cliente <span className="text-muted">(opcional)</span>
              </Label>
              <Input
                id="pos-customer-code"
                className="kiosk-pos-input-lg"
                value={customerCode}
                onChange={(e) => typeof onCustomerCodeChange === "function"
                  && onCustomerCodeChange(e.target.value.toUpperCase())}
                placeholder="Ej. FOS-7K3P"
                autoComplete="off"
                disabled={saving || noDiscount}
              />
              {String(customerCode || "").trim() && (
                String(invoicePhone || "").replace(/\D/g, "").length < 8 ? (
                  <div className="small mt-1 text-warning">
                    Ingresa el celular del cliente: el código solo vale con el mismo celular de su compra.
                  </div>
                ) : estimatingDiscount || !customerCodeInfo ? (
                  <div className="small mt-1 text-muted">Revisando el código…</div>
                ) : (
                  <div
                    className={`small mt-1 ${customerCodeInfo.applied ? "text-success" : customerCodeInfo.blocking ? "text-danger" : "text-muted"}`}
                    role="status"
                  >
                    {customerCodeInfo.applied
                      ? `✓ ${customerCodeInfo.name ? `${customerCodeInfo.name} · ` : ""}${customerCodeInfo.message} Descuento: Q ${customerCodeInfo.discount.toFixed(2)}`
                      : customerCodeInfo.message}
                  </div>
                )
              )}
              {!String(customerCode || "").trim() && (
                <div className="small mt-1 text-muted">
                  {autoCodeNote
                    ? `El código ${knownCode} no da descuento en esta compra: ${autoCodeNote}`
                    : knownCode
                      ? `Su código es ${knownCode}. Escríbelo solo si hoy tiene un descuento.`
                      : "Con el celular del cliente aparece solo su código si ya compró antes."}
                </div>
              )}
            </>
          )}
          {invoiceContactError && <div className="text-danger small mt-1">{invoiceContactError}</div>}
          <div className="text-muted small mt-2">
            Al confirmar se genera la venta y se certifica la factura electrónica de una vez.
          </div>
        </div>

        {!lockFinalPrices && (
          <div className={`kiosk-pos-checkout-section ${noDiscount ? "opacity-50" : ""}`}>
            <Label className="kiosk-pos-label">Promoción</Label>
            <div className="d-flex flex-wrap mb-2" style={{ gap: 8 }}>
              <button
                type="button"
                className={`kiosk-pos-quick-btn ${selectedPromotionId === "__percent_10" ? "kiosk-pos-quick-exact" : ""}`}
                onClick={() => onPromotionChange(selectedPromotionId === "__percent_10" ? "" : "__percent_10")}
                disabled={noDiscount}
              >
                10% OFF
              </button>
              <button
                type="button"
                className={`kiosk-pos-quick-btn ${selectedPromotionId === "__percent_15" ? "kiosk-pos-quick-exact" : ""}`}
                onClick={() => onPromotionChange(selectedPromotionId === "__percent_15" ? "" : "__percent_15")}
                disabled={noDiscount}
              >
                15% OFF
              </button>
              <button
                type="button"
                className={`kiosk-pos-quick-btn ${selectedPromotionId === "__percent_20" ? "kiosk-pos-quick-exact" : ""}`}
                onClick={() => onPromotionChange(selectedPromotionId === "__percent_20" ? "" : "__percent_20")}
                disabled={noDiscount}
              >
                20% OFF
              </button>
            </div>
            <FilterableSelect
              value={pastPromotionSelected ? "" : selectedPromotionId}
              onChange={onPromotionChange}
              options={promotionOptions}
              placeholder="Buscar promoción..."
              emptyLabel="Sin promoción"
              inputClassName="kiosk-pos-promo-select"
              disabled={noDiscount}
            />
            {canUsePastPromotions && (
              <div className="mt-2">
                <Label className="kiosk-pos-label">Promoción anterior (solo administración)</Label>
                <FilterableSelect
                  value={pastPromotionSelected ? selectedPromotionId : ""}
                  onChange={onPromotionChange}
                  options={pastPromotionOptions}
                  placeholder={
                    pastPromotionOptions.length
                      ? "Buscar una promoción que ya terminó..."
                      : "No hay promociones anteriores en este kiosco"
                  }
                  emptyLabel="Sin promoción anterior"
                  inputClassName="kiosk-pos-promo-select"
                  disabled={noDiscount || !pastPromotionOptions.length}
                />
                {pastPromotionSelected && !noDiscount && !estimatingDiscount && !(checkoutDiscount > 0) && (
                  <div className="text-danger small mt-1">
                    Esta promoción no da descuento con estos productos o esta forma de pago.
                  </div>
                )}
              </div>
            )}
            {checkoutDiscount > 0 && (
              <div className="kiosk-pos-promo-discount">Descuento aplicado: -{formatCurrency(checkoutDiscount)}</div>
            )}
            {noDiscount && estimatedSubtotal > 0 && (
              <div className="kiosk-pos-promo-discount">Precio normal: {formatCurrency(estimatedSubtotal)}</div>
            )}
          </div>
        )}

        <div className="kiosk-pos-checkout-section">
          {entrecueros && (
            <>
              <div className="form-check mb-3">
                <Label className="form-check-label" for="pos-request-invoice">
                  <Input
                    type="checkbox"
                    id="pos-request-invoice"
                    checked={requestInvoice}
                    onChange={(e) => setRequestInvoice(e.target.checked)}
                  />
                  <span className="form-check-sign" />
                  Facturar FEL
                </Label>
              </div>
              <div className="text-muted small mb-3">
                Si no factura, el número interno es el de la hoja de envío y igual rebaja inventario.
              </div>
              <Label className="kiosk-pos-label" for="pos-shipping-sheet">
                No. hoja de envío
              </Label>
              <input
                id="pos-shipping-sheet"
                className="kiosk-pos-cash-input mb-3"
                type="text"
                inputMode="numeric"
                maxLength={40}
                value={shippingSheetNumber}
                onChange={(e) => setShippingSheetNumber(e.target.value)}
                placeholder="Ej. 1842"
                autoComplete="off"
              />
            </>
          )}
          <Label className="kiosk-pos-label">Forma de pago</Label>
          <div className="kiosk-pos-payment-tabs">
            {paymentMethods.map((method) => (
              <button
                key={method.value}
                type="button"
                className={`kiosk-pos-payment-tab ${paymentMethod === method.value ? "active" : ""}`}
                onClick={() => {
                  setPaymentMethod(method.value);
                  if (method.value !== "TARJETA") {
                    setSplitTwoCards(false);
                  }
                }}
              >
                {method.label}
              </button>
            ))}
          </div>
        </div>

        {paymentMethod === "EFECTIVO" && (
          <div className="kiosk-pos-checkout-section">
            <Label className="kiosk-pos-label">Monto recibido</Label>
            <input
              className="kiosk-pos-cash-input"
              type="number"
              inputMode="numeric"
              min="0"
              step="0.01"
              value={amountReceived}
              onChange={(e) => setAmountReceived(e.target.value)}
            />
            <div className="kiosk-pos-quick-cash">
              <button type="button" className="kiosk-pos-quick-btn kiosk-pos-quick-exact" onClick={setExact}>
                EXACTO
              </button>
              {QUICK_CASH.map((value) => (
                <button
                  key={`cash-${value}`}
                  type="button"
                  className="kiosk-pos-quick-btn kiosk-pos-quick-add"
                  onClick={() => addCash(value)}
                >
                  +{value}
                </button>
              ))}
            </div>
            <div className="kiosk-pos-change-box">
              <div className="kiosk-pos-change-label">Cambio</div>
              {changePreview > 0 ? (
                <div className="kiosk-pos-change-value">{formatCurrency(changePreview)}</div>
              ) : (
                <div className="kiosk-pos-change-empty">— Sin cambio —</div>
              )}
            </div>
          </div>
        )}

        {paymentMethod === "TRANSFERENCIA" && (
          <div className="kiosk-pos-checkout-section">
            <Label className="kiosk-pos-label">Número de referencia</Label>
            <Input
              className="kiosk-pos-input-lg"
              value={cardAuthNumber}
              onChange={(e) => setCardAuthNumber(e.target.value)}
              placeholder="No. transferencia o depósito"
            />
          </div>
        )}

        {paymentMethod === "TARJETA" && (
          <div className="kiosk-pos-checkout-section">
            <div className="custom-control custom-checkbox mb-3">
              <Input
                type="checkbox"
                id="pos-split-two-cards"
                checked={splitTwoCards}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setSplitTwoCards(checked);
                  if (checked) {
                    setCard1Amount("");
                    setCard2Amount("");
                  }
                }}
              />
              <Label className="custom-control-label" for="pos-split-two-cards">
                Dividir pago en dos tarjetas
              </Label>
            </div>

            {splitTwoCards && (
              <div className="kiosk-pos-mixto-grid mb-3">
                <div>
                  <Label className="kiosk-pos-label">Monto tarjeta 1</Label>
                  <Input
                    className="kiosk-pos-input-lg"
                    type="number"
                    min="0"
                    step="0.01"
                    value={card1Amount}
                    onChange={(e) => {
                      const value = e.target.value;
                      setCard1Amount(value);
                      const first = Number(value || 0);
                      const total = checkoutTotal;
                      if (first > 0 && total > first) {
                        setCard2Amount(String((total - first).toFixed(2)));
                      } else if (!value) {
                        setCard2Amount("");
                      }
                    }}
                  />
                </div>
                <div>
                  <Label className="kiosk-pos-label">Monto tarjeta 2</Label>
                  <Input
                    className="kiosk-pos-input-lg"
                    type="number"
                    min="0"
                    step="0.01"
                    value={card2Amount}
                    onChange={(e) => setCard2Amount(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="kiosk-pos-label mb-2">{splitTwoCards ? "Tarjeta 1" : "Datos de tarjeta"}</div>
            <div className="kiosk-pos-mixto-grid">
              <div>
                <Label className="kiosk-pos-label">Marca de tarjeta</Label>
                <Input
                  type="select"
                  className="kiosk-pos-input-lg"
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
              <div>
                <Label className="kiosk-pos-label">Número de voucher</Label>
                <Input
                  className="kiosk-pos-input-lg"
                  value={cardAuthNumber}
                  onChange={(e) => setCardAuthNumber(e.target.value)}
                  placeholder="Ej: 123456"
                />
              </div>
              <div>
                <Label className="kiosk-pos-label">Últimos 4 dígitos de la tarjeta</Label>
                <Input
                  className="kiosk-pos-input-lg"
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="0000"
                  maxLength={4}
                  inputMode="numeric"
                />
              </div>
              <div>
                <Label className="kiosk-pos-label">Monto del voucher</Label>
                <Input
                  className="kiosk-pos-input-lg"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={cardVoucherAmount}
                  onChange={(e) => setCardVoucherAmount(e.target.value)}
                  placeholder={expectedCard1Amount > 0 ? expectedCard1Amount.toFixed(2) : "0.00"}
                />
              </div>
            </div>
            {showVoucher1Diff && (
              <div
                className="alert alert-warning py-2 mt-2 mb-0"
                role="alert"
                style={{ fontSize: "0.9rem" }}
              >
                <strong>{formatVoucherDiffAlert(voucher1Diff, expectedCard1Amount)}</strong>
              </div>
            )}

            {splitTwoCards && (
              <>
                <div className="kiosk-pos-label mb-2 mt-3">Tarjeta 2</div>
                <div className="kiosk-pos-mixto-grid">
                  <div>
                    <Label className="kiosk-pos-label">Marca de tarjeta</Label>
                    <Input
                      type="select"
                      className="kiosk-pos-input-lg"
                      value={card2Brand}
                      onChange={(e) => setCard2Brand(e.target.value)}
                    >
                      {POS_CARD_BRANDS.map((brand) => (
                        <option key={`card2-${brand.value}`} value={brand.value}>
                          {brand.label}
                        </option>
                      ))}
                    </Input>
                  </div>
                  <div>
                    <Label className="kiosk-pos-label">Número de voucher</Label>
                    <Input
                      className="kiosk-pos-input-lg"
                      value={card2AuthNumber}
                      onChange={(e) => setCard2AuthNumber(e.target.value)}
                      placeholder="Ej: 654321"
                    />
                  </div>
                  <div>
                    <Label className="kiosk-pos-label">Últimos 4 dígitos de la tarjeta</Label>
                    <Input
                      className="kiosk-pos-input-lg"
                      value={card2Last4}
                      onChange={(e) => setCard2Last4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      placeholder="0000"
                      maxLength={4}
                      inputMode="numeric"
                    />
                  </div>
                  <div>
                    <Label className="kiosk-pos-label">Monto del voucher</Label>
                    <Input
                      className="kiosk-pos-input-lg"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={card2VoucherAmount}
                      onChange={(e) => setCard2VoucherAmount(e.target.value)}
                      placeholder={expectedCard2Amount > 0 ? expectedCard2Amount.toFixed(2) : "0.00"}
                    />
                  </div>
                </div>
                {showVoucher2Diff && (
                  <div
                    className="alert alert-warning py-2 mt-2 mb-0"
                    role="alert"
                    style={{ fontSize: "0.9rem" }}
                  >
                    <strong>{formatVoucherDiffAlert(voucher2Diff, expectedCard2Amount)}</strong>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {paymentMethod === "MIXTO" && (
          <div className="kiosk-pos-checkout-section">
            <div className="kiosk-pos-mixto-grid">
              <div>
                <Label className="kiosk-pos-label">Efectivo (parte)</Label>
                <Input
                  className="kiosk-pos-input-lg"
                  type="number"
                  min="0"
                  step="0.01"
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                />
              </div>
              <div>
                <Label className="kiosk-pos-label">
                  {entrecueros ? "Transferencia (parte)" : mixExtras.length > 0 ? "Tarjeta 1 (parte)" : "Tarjeta (parte)"}
                </Label>
                <Input
                  className="kiosk-pos-input-lg"
                  type="number"
                  min="0"
                  step="0.01"
                  value={cardAmount}
                  onChange={(e) => setCardAmount(e.target.value)}
                />
              </div>
              <div className="full-width">
                <Label className="kiosk-pos-label">Recibido efectivo</Label>
                <Input
                  className="kiosk-pos-input-lg"
                  type="number"
                  min="0"
                  step="0.01"
                  value={amountReceived}
                  onChange={(e) => setAmountReceived(e.target.value)}
                />
              </div>
              {requiresTransferRef && (
                <div className="full-width">
                  <Label className="kiosk-pos-label">Número de referencia</Label>
                  <Input
                    className="kiosk-pos-input-lg"
                    value={cardAuthNumber}
                    onChange={(e) => setCardAuthNumber(e.target.value)}
                    placeholder="No. transferencia o depósito"
                  />
                </div>
              )}
              {requiresCardData && (
                <>
                  <div>
                    <Label className="kiosk-pos-label">Marca de tarjeta</Label>
                    <Input
                      type="select"
                      className="kiosk-pos-input-lg"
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
                  <div>
                    <Label className="kiosk-pos-label">Número de voucher</Label>
                    <Input
                      className="kiosk-pos-input-lg"
                      value={cardAuthNumber}
                      onChange={(e) => setCardAuthNumber(e.target.value)}
                      placeholder="Ej: 123456"
                    />
                  </div>
                  <div>
                    <Label className="kiosk-pos-label">Últimos 4 dígitos de la tarjeta</Label>
                    <Input
                      className="kiosk-pos-input-lg"
                      value={cardLast4}
                      onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      placeholder="0000"
                      maxLength={4}
                      inputMode="numeric"
                    />
                  </div>
                  <div>
                    <Label className="kiosk-pos-label">Monto del voucher</Label>
                    <Input
                      className="kiosk-pos-input-lg"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={cardVoucherAmount}
                      onChange={(e) => setCardVoucherAmount(e.target.value)}
                      placeholder={expectedCard1Amount > 0 ? expectedCard1Amount.toFixed(2) : "0.00"}
                    />
                  </div>
                </>
              )}
            </div>
            {showVoucher1Diff && (
              <div
                className="alert alert-warning py-2 mt-2 mb-0"
                role="alert"
                style={{ fontSize: "0.9rem" }}
              >
                <strong>{formatVoucherDiffAlert(voucher1Diff, expectedCard1Amount)}</strong>
              </div>
            )}
            {mixExtras.map((card, index) => {
              const cardNumber = index + 2;
              const voucherDiff = Number(card.voucherAmount || 0) - Number(card.amount || 0);
              return (
                <div key={`mix-card-${cardNumber}`} className="mt-3">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <div className="kiosk-pos-label mb-0">Tarjeta {cardNumber}</div>
                    <button
                      type="button"
                      className="btn btn-link btn-sm text-danger p-0"
                      onClick={() => removeMixExtraCard(index)}
                    >
                      Quitar
                    </button>
                  </div>
                  <div className="kiosk-pos-mixto-grid">
                    <div>
                      <Label className="kiosk-pos-label">Tarjeta {cardNumber} (parte)</Label>
                      <Input
                        className="kiosk-pos-input-lg"
                        type="number"
                        min="0"
                        step="0.01"
                        value={card.amount}
                        onChange={(e) => {
                          const value = e.target.value;
                          // El voucher se propone igual al monto; se edita si el terminal cobró distinto.
                          updateMixExtraCard(index, {
                            amount: value,
                            voucherAmount: Number(value || 0) > 0 ? Number(value).toFixed(2) : "",
                          });
                        }}
                      />
                    </div>
                    <div>
                      <Label className="kiosk-pos-label">Marca de tarjeta</Label>
                      <Input
                        type="select"
                        className="kiosk-pos-input-lg"
                        value={card.brand}
                        onChange={(e) => updateMixExtraCard(index, { brand: e.target.value })}
                      >
                        {POS_CARD_BRANDS.map((brand) => (
                          <option key={`mix-${cardNumber}-${brand.value}`} value={brand.value}>
                            {brand.label}
                          </option>
                        ))}
                      </Input>
                    </div>
                    <div>
                      <Label className="kiosk-pos-label">Número de voucher</Label>
                      <Input
                        className="kiosk-pos-input-lg"
                        value={card.authNumber}
                        onChange={(e) => updateMixExtraCard(index, { authNumber: e.target.value })}
                        placeholder="Ej: 123456"
                      />
                    </div>
                    <div>
                      <Label className="kiosk-pos-label">Últimos 4 dígitos de la tarjeta</Label>
                      <Input
                        className="kiosk-pos-input-lg"
                        value={card.last4}
                        onChange={(e) =>
                          updateMixExtraCard(index, { last4: e.target.value.replace(/\D/g, "").slice(0, 4) })
                        }
                        placeholder="0000"
                        maxLength={4}
                        inputMode="numeric"
                      />
                    </div>
                    <div className="full-width">
                      <Label className="kiosk-pos-label">Monto del voucher</Label>
                      <Input
                        className="kiosk-pos-input-lg"
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={card.voucherAmount}
                        onChange={(e) => updateMixExtraCard(index, { voucherAmount: e.target.value })}
                        placeholder={Number(card.amount || 0) > 0 ? Number(card.amount).toFixed(2) : "0.00"}
                      />
                    </div>
                  </div>
                  {Number(card.amount || 0) > 0 && Math.abs(voucherDiff) > 0.009 && (
                    <div
                      className="alert alert-warning py-2 mt-2 mb-0"
                      role="alert"
                      style={{ fontSize: "0.9rem" }}
                    >
                      <strong>{formatVoucherDiffAlert(voucherDiff, Number(card.amount || 0))}</strong>
                    </div>
                  )}
                </div>
              );
            })}
            {!entrecueros && requiresCardData && mixExtraCards.length < MAX_MIXED_CARDS - 1 && (
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm mt-3"
                onClick={addMixExtraCard}
              >
                + Agregar otra tarjeta ({mixExtraCards.length + 1} de {MAX_MIXED_CARDS})
              </button>
            )}
            {mixExtras.length > 0 && (
              <div className="text-muted small mt-2">
                Efectivo {formatCurrency(Number(cashAmount || 0))} + {mixExtras.length + 1} tarjetas{" "}
                {formatCurrency(mixCardsTotal)}
                {Math.abs(mixRemaining) > 0.009
                  ? mixRemaining > 0
                    ? ` · Falta ${formatCurrency(mixRemaining)}`
                    : ` · Sobra ${formatCurrency(-mixRemaining)}`
                  : " · Completo"}
              </div>
            )}
            <div className="kiosk-pos-change-box mt-3">
              <div className="kiosk-pos-change-label">Cambio efectivo</div>
              {changePreview > 0 ? (
                <div className="kiosk-pos-change-value">{formatCurrency(changePreview)}</div>
              ) : (
                <div className="kiosk-pos-change-empty">— Sin cambio —</div>
              )}
            </div>
          </div>
        )}

        <div className="kiosk-pos-checkout-section">
          {!notesOpen ? (
            <button type="button" className="kiosk-pos-notes-toggle" onClick={() => setNotesOpen(true)}>
              Nota de venta (opcional)
            </button>
          ) : (
            <>
              <Label className="kiosk-pos-label">Nota de venta (opcional)</Label>
              <textarea
                className="kiosk-pos-notes-textarea"
                value={notes}
                onChange={(e) => onNotesChange(e.target.value)}
                placeholder="Ej: cliente pidió empaque para regalo"
              />
            </>
          )}
        </div>
      </ModalBody>

      <div className="kiosk-pos-checkout-footer">
        <button
          type="button"
          className="kiosk-pos-btn-confirm"
          onClick={handleConfirm}
          disabled={!canConfirm || estimatingDiscount}
        >
          {saving
            ? "Procesando..."
            : entrecueros && !requestInvoice
              ? `Confirmar venta ${formatCurrency(checkoutTotal)}`
              : `Confirmar y facturar ${formatCurrency(checkoutTotal)}`}
        </button>
        <button type="button" className="kiosk-pos-btn-cancel" onClick={onClose} disabled={saving}>
          Cancelar
        </button>
        <p className="kiosk-pos-confirm-hint mb-0">
          {entrecueros && !requestInvoice
            ? "Al confirmar se registra la venta y se rebaja inventario, sin factura FEL."
            : "Al confirmar se registra la venta y se certifica la factura electrónica."}
        </p>
        {cashInsufficient && (
          <p className="kiosk-pos-confirm-hint">El monto recibido no cubre el total</p>
        )}
        {!cashInsufficient && shippingSheetIncomplete && (
          <p className="kiosk-pos-confirm-hint">Indica el número de hoja de envío</p>
        )}
        {!cashInsufficient && transferRefIncomplete && (
          <p className="kiosk-pos-confirm-hint">Indica el número de referencia de la transferencia o depósito</p>
        )}
        {!cashInsufficient && cardDataIncomplete && (
          <p className="kiosk-pos-confirm-hint">Indica marca, número de voucher, últimos 4 dígitos y monto del voucher</p>
        )}
        {!cashInsufficient && !cardDataIncomplete && !transferRefIncomplete && mixtoInvalid && (
          <p className="kiosk-pos-confirm-hint">
            Efectivo + {entrecueros ? "transferencia" : mixExtras.length > 0 ? "tarjetas" : "tarjeta"} deben sumar el total ({formatCurrency(checkoutTotal)})
          </p>
        )}
        {!cashInsufficient && !cardDataIncomplete && splitAmountsInvalid && (
          <p className="kiosk-pos-confirm-hint">
            Los montos de las dos tarjetas deben sumar el total ({formatCurrency(checkoutTotal)})
          </p>
        )}
      </div>
    </Modal>
  );
}

export default PosCheckoutModal;
