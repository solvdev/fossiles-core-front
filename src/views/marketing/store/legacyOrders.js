/**
 * Lee el CSV de pedidos de la página anterior (phpMyAdmin): una fila por producto. Devuelve un pedido por número,
 * sin ningún dato de tarjeta.
 */
const COLUMNS = ["orderid", "fecha", "hora", "estado", "nombre", "apellido", "correo", "telefono", "nit", "departamento",
  "direccionentrega", "indicaciones", "obsequio", "subtotal", "envio", "descuento", "total", "authcode", "transactionid",
  "productid", "productname", "color", "talla", "cantidad", "precioregular", "precioventa"];
const REQUIRED = ["orderid", "fecha", "nombre", "total", "productname"];
const CARD_COLUMNS = ["ccnumber", "ccexp", "ccv", "cvv"];

/** CSV con comillas dobles; acepta «""» y «\"» dentro del texto, y saltos de línea entre comillas. */
export const parseCsv = (text) => {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if ((c === "\\" || c === '"') && src[i + 1] === '"') { cell += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim()));
};

const clean = (v, max) => {
  const s = String(v ?? "").trim();
  return s === "" || s === "NULL" ? "" : s.slice(0, max);
};
const amount = (v) => {
  const n = Number(clean(v, 30).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const isoDate = (fecha, hora) => {
  const d = clean(fecha, 30).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!d || d[1] === "0000") return null;
  const t = clean(hora, 30).match(/(\d{2}):(\d{2})(?::(\d{2}))?/);
  return `${d[1]}-${d[2]}-${d[3]}T${t ? `${t[1]}:${t[2]}:${t[3] || "00"}` : "00:00:00"}`;
};

export const readLegacyOrders = (text) => {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error("El archivo está vacío.");
  const first = rows[0].map((c) => c.trim().toLowerCase());
  const hasHeader = first.includes("orderid");
  if (first.some((c) => CARD_COLUMNS.includes(c))) {
    throw new Error("Este archivo trae números de tarjeta. Bórralo y vuelve a bajarlo con la consulta que no los incluye.");
  }
  const header = hasHeader ? first : COLUMNS;
  if (!hasHeader && (rows[0].length !== COLUMNS.length || !/^\d+$/.test(first[0]))) {
    throw new Error("No reconozco las columnas. Baja el archivo con la consulta de pedidos, en formato CSV.");
  }
  const missing = REQUIRED.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`Al archivo le faltan columnas: ${missing.join(", ")}.`);

  const orders = new Map();
  (hasHeader ? rows.slice(1) : rows).forEach((cells) => {
    const r = Object.fromEntries(header.map((name, i) => [name, cells[i]]));
    const orderNumber = clean(r.orderid, 30);
    // Solo pagados: en la página anterior, estado 0 es un pedido que no se cobró.
    if (!orderNumber || (r.estado !== undefined && Number(clean(r.estado, 5)) === 0)) return;
    if (!orders.has(orderNumber)) {
      orders.set(orderNumber, {
        orderNumber,
        date: isoDate(r.fecha, r.hora),
        customerName: clean(`${clean(r.nombre, 100)} ${clean(r.apellido, 100)}`, 200),
        phone: clean(r.telefono, 50),
        email: clean(r.correo, 200),
        nit: clean(r.nit, 50),
        address: [clean(r.direccionentrega, 500), clean(r.departamento, 90)].filter(Boolean).join(", "),
        notes: [clean(r.indicaciones, 1900), clean(r.obsequio, 5) === "1" ? "Empaque de regalo" : ""].filter(Boolean).join(" | "),
        authorization: clean(r.authcode, 100),
        transactionId: clean(r.transactionid, 100),
        subtotal: amount(r.subtotal),
        shipping: amount(r.envio),
        discount: amount(r.descuento),
        total: amount(r.total),
        items: [],
      });
    }
    const name = clean(r.productname, 200);
    if (name) {
      orders.get(orderNumber).items.push({
        name, color: clean(r.color, 100), size: clean(r.talla, 50), quantity: amount(r.cantidad) || 1, unitPrice: amount(r.precioventa),
      });
    }
  });
  if (!orders.size) throw new Error("El archivo no trae pedidos pagados.");
  return [...orders.values()];
};
