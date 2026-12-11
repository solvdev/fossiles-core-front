import { isPriorityOrder } from "utils/dayPlanHelper";

/** Texto sin tildes y en minúsculas, para buscar «cafe» y encontrar «Café». */
export const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Palabras de una búsqueda. */
export const searchWords = (query) => norm(query).split(/\s+/).filter(Boolean);

/** Cada palabra del filtro tiene que estar en el código, el nombre o el color («bil negro»). */
export function filterItems(items, query) {
  const words = searchWords(query);
  if (!words.length) return items;
  return items.filter((i) => {
    const text = norm(`${i.productCode} ${i.productName} ${i.colorName}`);
    return words.every((w) => text.includes(w));
  });
}

/**
 * Busca productos en todas las órdenes a la vez. Cada palabra puede estar en el producto, el
 * color, el código de la OP (o de su consolidada) o el cliente: «bil negro opk-29».
 *
 * @returns {{ order: object, item: object }[]} hasta `limit` coincidencias, en el orden del listado
 */
export function searchOrderItems(orders, query, limit = 40) {
  const words = searchWords(query);
  const out = [];
  if (!words.length) return { matches: out, total: 0 };
  let total = 0;
  (orders || []).forEach((order) => {
    const orderText = norm(`${order.code} ${order.groupCode || ""} ${order.customerName || ""}`);
    (order.items || []).forEach((item) => {
      const text = `${orderText} ${norm(`${item.productCode} ${item.productName} ${item.colorName}`)}`;
      if (!words.every((w) => text.includes(w))) return;
      total += 1;
      if (out.length < limit) out.push({ order, item });
    });
  });
  return { matches: out, total };
}

/**
 * Una OP consolidada se muestra como UNA sola orden: su código, y los productos de todas las
 * órdenes que la forman en un solo listado (cada producto con el código de su orden).
 */
export function mergeGroupOrders(members) {
  const first = members[0];
  const customers = Array.from(new Set(members.map((m) => m.customerName).filter(Boolean)));
  const dates = members.map((m) => m.deliveryDate).filter(Boolean).sort();
  return {
    ...first,
    code: first.groupCode,
    customerName: customers.join(", ") || null,
    deliveryDate: dates[0] || null,
    observations: null,
    remainingHours: members.reduce((s, m) => s + (m.remainingHours || 0), 0),
    itemCount: members.reduce((s, m) => s + (m.itemCount || 0), 0),
    remainingItemCount: members.reduce((s, m) => s + (m.remainingItemCount || 0), 0),
    items: members.flatMap((m) => (m.items || []).map((i) => ({ ...i, orderCode: m.code }))),
    memberCodes: members.map((m) => m.code),
  };
}

/** Filas del listado: las órdenes de una misma OP consolidada se juntan en una sola fila. */
export function buildOrderRows(visibleOrders, allOrders) {
  const rows = [];
  const seen = new Set();
  visibleOrders.forEach((o) => {
    if (!o.groupId) {
      rows.push({ key: `o${o.id}`, order: o, members: [o] });
      return;
    }
    if (seen.has(o.groupId)) return;
    seen.add(o.groupId);
    const members = allOrders.filter((x) => x.groupId === o.groupId && !isPriorityOrder(x));
    const list = members.length > 0 ? members : [o];
    rows.push({ key: `g${o.groupId}`, order: mergeGroupOrders(list), members: list });
  });
  return rows;
}
