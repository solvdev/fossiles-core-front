/** Categorías y secciones de la tienda: las mismas del menú de la página web. */
export const CATEGORIES = {
  DAMAS: ["Dama", ["billeteras", "bolsos", "cinchos", "cosmetiqueras", "monederos", "maletines", "accesorios"]],
  CABALLEROS: ["Caballero", ["cinchos", "billeteras", "portachequeras", "tarjeteros", "maletines", "accesorios"]],
  NINOS: ["Niños", ["bolsos", "cinchos"]],
};
export const NONE = "NONE";

export const money = (v) => `Q ${Number(v || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Sin acentos ni mayúsculas, para buscar y para comparar colores («Café / Negro» = «CAFE/NEGRO»). */
export const norm = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ").trim();

export const categoryOf = (p) => (CATEGORIES[p.department] ? p.department : NONE);

export const stateOf = (p) => {
  if (p.published) return p.missing.length ? ["bad", `Publicado, pero falta ${p.missing.join(", ")}`] : ["ok", "Publicado"];
  return p.missing.length ? ["", `Falta ${p.missing.join(", ")}`] : ["ready", "Listo para publicar"];
};

/** Las fotos que ya traía la página (/img/...) se ven desde la tienda; las subidas aquí son de S3. */
const STORE_URL = process.env.REACT_APP_STORE_URL || "https://fossilescorp.com";
export const imageSrc = (url) => (url && url.startsWith("/") ? `${STORE_URL}${url}` : url);
