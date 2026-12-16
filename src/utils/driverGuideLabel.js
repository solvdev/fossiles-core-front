/**
 * Guía de entrega para motoristas (venta en línea), en etiqueta térmica.
 * Se dibuja a 203 dpi en blanco y negro puro: es la resolución de la TSC TE200 y de la Zebra,
 * así las barras y el QR caen en puntos completos y no salen borrosos.
 */
import QRCode from "qrcode";
import logoFs from "../assets/img/fossiles-logo-fs.png";
import { formatDateGt } from "./dateTimeHelper";

const DPI = 203;

export const GUIDE_SIZES = [
  { value: "4x4", label: "4 × 4 pulgadas (TSC TE200)", width: 4, height: 4 },
  { value: "4x6", label: "4 × 6 pulgadas (Zebra)", width: 4, height: 6 },
];

export const guideSizeOf = (value) => GUIDE_SIZES.find((s) => s.value === value) || GUIDE_SIZES[0];

// ── Cobro ──

const COLLECT_METHODS = ["CONTRA_ENTREGA", "CONTRA_ENTREGA_DEPOSITO"];
const PENDING_METHODS = ["DEPOSITO_PENDIENTE", "VISALINK_PENDIENTE"];

const PAYMENT_TEXT = {
  CONTRA_ENTREGA: "CONTRA ENTREGA",
  CONTRA_ENTREGA_DEPOSITO: "CONTRA ENTREGA DEPÓSITO",
  TARJETA_PAGADO: "TARJETA",
  VISALINK_PAGADO: "VISALINK",
  VISALINK_PENDIENTE: "VISALINK PENDIENTE",
  DEPOSITO_LISTO: "DEPÓSITO",
  DEPOSITO_PENDIENTE: "DEPÓSITO PENDIENTE",
};

const PAID_METHODS = ["TARJETA_PAGADO", "VISALINK_PAGADO", "DEPOSITO_LISTO"];

const money = (n) => `Q ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Qué debe hacer el motorista con el dinero. Solo dice «YA PAGADO» cuando la forma de pago lo confirma. */
export const guidePaymentOf = (sale) => {
  const method = String(sale?.paymentMethod || "").toUpperCase();
  const total = parseFloat(sale?.totalAmount) || 0;
  const text = PAYMENT_TEXT[method] || method.replace(/_/g, " ") || "SIN FORMA DE PAGO";
  if (total <= 0) return { text, title: "SIN COBRO", value: "Q 0.00", solid: false };
  if (COLLECT_METHODS.includes(method)) return { text, title: "MONTO A COBRAR", value: money(total), solid: true };
  if (PAID_METHODS.includes(method)) return { text, title: "YA PAGADO", value: "NO COBRAR", solid: false };
  return { text, title: PENDING_METHODS.includes(method) ? "PAGO PENDIENTE" : "REVISAR PAGO", value: money(total), solid: false };
};

// ── Código de barras Code 128 ──

const CODE128 = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 "
  + "122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 "
  + "212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 "
  + "113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 "
  + "431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 "
  + "241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 "
  + "131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112").split(" ");
const START_B = 104;
const CODE_C = 99;
const STOP = 106;

/** Anchos de barra y espacio alternados. Los dígitos finales van de dos en dos para que el código sea más corto. */
export const code128Widths = (text) => {
  const clean = String(text || "").replace(/[^\x20-\x7e]/g, "");
  const digits = /\d*$/.exec(clean)[0];
  const tail = digits.length >= 4 ? digits.slice(digits.length % 2) : "";
  const values = [START_B, ...clean.slice(0, clean.length - tail.length).split("").map((ch) => ch.charCodeAt(0) - 32)];
  if (tail) {
    values.push(CODE_C);
    for (let i = 0; i < tail.length; i += 2) values.push(Number(tail.slice(i, i + 2)));
  }
  const check = values.reduce((sum, v, i) => sum + v * Math.max(i, 1), 0) % 103;
  return [...values, check, STOP].map((v) => CODE128[v]).join("").split("").map(Number);
};

// ── Dibujo ──

const font = (weight, size) => (weight === "black"
  ? `900 ${size}px "Arial Black", Arial, sans-serif`
  : `${weight === "bold" ? 700 : 400} ${size}px Arial, sans-serif`);

const put = (ctx, text, x, y, weight, size, align = "left") => {
  ctx.font = font(weight, size);
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
};

const fitSize = (ctx, text, weight, size, width) => {
  let s = size;
  ctx.font = font(weight, s);
  while (s > 14 && ctx.measureText(text).width > width) {
    s -= 1;
    ctx.font = font(weight, s);
  }
  return s;
};

const wrap = (ctx, text, width) => {
  const lines = [];
  let line = "";
  String(text).split(/\s+/).filter(Boolean).forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width) { line = next; return; }
    if (line) lines.push(line);
    line = word;
    // Una palabra más ancha que la etiqueta (enlaces, referencias pegadas) se parte.
    while (ctx.measureText(line).width > width) {
      let n = line.length - 1;
      while (n > 1 && ctx.measureText(line.slice(0, n)).width > width) n -= 1;
      lines.push(line.slice(0, n));
      line = line.slice(n);
    }
  });
  if (line) lines.push(line);
  return lines;
};

/** Escribe el texto completo dentro del espacio, bajando la letra si hace falta. Devuelve dónde terminó. */
const block = (ctx, text, weight, size, x, top, width, maxHeight) => {
  let s = size;
  let lines;
  for (;;) {
    ctx.font = font(weight, s);
    lines = wrap(ctx, text, width);
    if (s <= 16 || lines.length * s * 1.18 <= maxHeight) break;
    s -= 1;
  }
  const lh = Math.round(s * 1.18);
  const max = Math.max(1, Math.floor(maxHeight / lh));
  if (lines.length > max) lines = [...lines.slice(0, max - 1), `${lines[max - 1].slice(0, -1)}…`];
  lines.forEach((l, i) => put(ctx, l, x, top + Math.round(s * 0.92) + i * lh, weight, s));
  return top + lines.length * lh;
};

const rule = (ctx, x1, x2, y, h = 4) => ctx.fillRect(x1, y, x2 - x1, h);

const drawBars = (ctx, text, x1, x2, y, height, module) => {
  const widths = code128Widths(text);
  const total = widths.reduce((a, b) => a + b, 0);
  // Deja a cada lado los 10 módulos en blanco que pide el lector.
  const m = Math.max(1, Math.min(module, Math.floor((x2 - x1) / (total + 20))));
  let x = Math.round((x1 + x2 - total * m) / 2);
  widths.forEach((w, i) => {
    if (i % 2 === 0) ctx.fillRect(x, y, w * m, height);
    x += w * m;
  });
};

const drawQr = (ctx, text, right, y, box) => {
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
  const s = Math.max(1, Math.floor(box / size));
  const x = right - size * s;
  data.forEach((on, i) => { if (on) ctx.fillRect(x + (i % size) * s, y + Math.floor(i / size) * s, s, s); });
  return { x, size: size * s };
};

const drawPayment = (ctx, pay, x1, y1, x2, y2, size) => {
  ctx.fillStyle = "#000";
  ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
  if (!pay.solid) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(x1 + 4, y1 + 4, x2 - x1 - 8, y2 - y1 - 8);
  }
  ctx.fillStyle = pay.solid ? "#fff" : "#000";
  const cx = Math.round((x1 + x2) / 2);
  put(ctx, pay.title, cx, y1 + 38, "bold", 28, "center");
  const s = fitSize(ctx, pay.value, "black", size, x2 - x1 - 36);
  put(ctx, pay.value, cx, Math.round((y1 + 46 + y2) / 2 + s * 0.36), "black", s, "center");
  ctx.fillStyle = "#000";
};

const M = 32;
const R = 780;

const drawSquare = (ctx, g, logo) => {
  ctx.drawImage(logo, M, 24, Math.round((142 * logo.width) / logo.height), 142);
  const qr = drawQr(ctx, g.code, R, 28, 148);
  drawBars(ctx, g.code, 150, qr.x, 28, 84, 3);
  put(ctx, g.code, Math.round((150 + qr.x) / 2), 152, "black", fitSize(ctx, g.code, "black", 36, qr.x - 180), "center");
  rule(ctx, M, R, 188);
  put(ctx, "ENTREGAR A", M, 220, "bold", 22);
  put(ctx, `Fecha: ${g.date}`, R, 222, "bold", 26, "right");
  const y = block(ctx, g.name, "black", 42, M, 230, R - M, 100);
  put(ctx, "DIRECCIÓN", M, y + 26, "bold", 22);
  block(ctx, g.address, "bold", 33, M, y + 34, R - M, 492 - (y + 34));
  put(ctx, "TELÉFONO", M, 518, "bold", 22);
  put(ctx, g.phone, M, 566, "black", fitSize(ctx, g.phone, "black", 42, R - M));
  rule(ctx, M, R, 588);
  put(ctx, "FORMA DE PAGO", M, 622, "bold", 22);
  block(ctx, g.pay.text, "black", 34, M, 634, 330, 84);
  put(ctx, "Recibido:", M, 776, "bold", 22);
  rule(ctx, M + 108, 362, 776, 2);
  drawPayment(ctx, g.pay, 384, 604, R, 784, 66);
};

const drawTall = (ctx, g, logo) => {
  const w = Math.round((150 * logo.width) / logo.height);
  ctx.drawImage(logo, M, 28, w, 150);
  const x = M + w + 26;
  put(ctx, "GUÍA DE ENTREGA", x, 72, "black", 38);
  ["Km. 17 Carretera San Juan Sacatepéquez", "17-05, Zona 6 de Mixco, Guatemala", "PBX: 2462-5700"]
    .forEach((t, i) => put(ctx, t, x, 108 + i * 30, "normal", 24));
  rule(ctx, M, R, 196);
  drawBars(ctx, g.code, M, R, 214, 112, 4);
  put(ctx, g.code, 406, 384, "black", fitSize(ctx, g.code, "black", 48, R - M), "center");
  rule(ctx, M, R, 404);
  put(ctx, "ENTREGAR A", M, 438, "bold", 22);
  put(ctx, `Fecha: ${g.date}`, R, 440, "bold", 26, "right");
  const y = block(ctx, g.name, "black", 44, M, 450, R - M, 106);
  put(ctx, "DIRECCIÓN", M, y + 30, "bold", 22);
  block(ctx, g.address, "bold", 36, M, y + 40, R - M, 728 - (y + 40));
  put(ctx, "TELÉFONO", M, 758, "bold", 22);
  put(ctx, g.phone, M, 812, "black", fitSize(ctx, g.phone, "black", 46, R - M));
  rule(ctx, M, R, 836);
  const qr = drawQr(ctx, g.code, R - 8, 872, 210);
  put(ctx, "Escanear guía", qr.x + Math.round(qr.size / 2), 872 + qr.size + 36, "bold", 22, "center");
  const right = qr.x - 44;
  put(ctx, "FORMA DE PAGO", M, 870, "bold", 22);
  put(ctx, g.pay.text, M, 918, "black", fitSize(ctx, g.pay.text, "black", 40, right - M));
  drawPayment(ctx, g.pay, M, 940, right, 1112, 78);
  put(ctx, "Recibido por:", M, 1190, "bold", 24);
  rule(ctx, M + 165, R, 1192, 2);
};

const toBlackAndWhite = (ctx, width, height) => {
  const img = ctx.getImageData(0, 0, width, height);
  const px = img.data;
  for (let i = 0; i < px.length; i += 4) {
    const v = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11 < 140 ? 0 : 255;
    px[i] = v;
    px[i + 1] = v;
    px[i + 2] = v;
    px[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
};

const loadLogo = () => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error("No se pudo cargar el logo de la guía."));
  img.src = logoFs;
});

/** Una imagen PNG por venta, del tamaño exacto de la etiqueta. */
export const renderDriverGuides = async (sales, sizeValue) => {
  const size = guideSizeOf(sizeValue);
  const logo = await loadLogo();
  return sales.map((sale) => {
    const canvas = document.createElement("canvas");
    canvas.width = size.width * DPI;
    canvas.height = size.height * DPI;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#000";
    const guide = {
      code: String(sale.shipmentNumber || "").trim(),
      name: String(sale.customerName || "").trim() || "SIN NOMBRE",
      address: String(sale.address || "").trim() || "SIN DIRECCIÓN",
      phone: [sale.phone, sale.phone2].map((p) => String(p || "").trim()).filter(Boolean).join(" / ") || "SIN TELÉFONO",
      date: formatDateGt(new Date()),
      pay: guidePaymentOf(sale),
    };
    (size.value === "4x6" ? drawTall : drawSquare)(ctx, guide, logo);
    toBlackAndWhite(ctx, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  });
};

/** Documento de impresión: una etiqueta por hoja, sin márgenes y a tamaño real. */
export const buildDriverGuidesHtml = (images, sizeValue) => {
  const { width, height } = guideSizeOf(sizeValue);
  return `<!DOCTYPE html><html><head><meta charset="UTF-8" /><title>Guías de motorista (${images.length})</title><style>
@page { size: ${width}in ${height}in; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
img { display: block; width: ${width}in; height: ${height}in; image-rendering: pixelated; break-inside: avoid; }
img + img { break-before: page; }
</style></head><body>${images.map((src) => `<img src="${src}" alt="Guía" />`).join("")}</body></html>`;
};
