/**
 * Formato de los documentos del bot (el de la plantilla):
 *   # Preguntas frecuentes  →  ## pregunta + respuesta
 *   # Habilidades           →  ## nombre + cuándo y pasos
 * En pantalla se trabaja como lista de { key, kind: "FAQ" | "SKILL", title, body }.
 */

export const FAQ = "FAQ";
export const SKILL = "SKILL";

const HEADING = /^(#{1,6})\s+(.*)$/;
const FAQ_SECTION = /^(preguntas?( y respuestas?)?( frecuentes)?|preguntas frecuentes y respuestas|faqs?)$/;
const SKILL_SECTION = /^(habilidad(es)?|skills?)$/;
const MARKED_QUESTION = /^(?:\d+\s*[.)-]\s*)?(?:p|q|pregunta)(?:\s*\d+)?\s*[:.)-]\s*(.+)$/i;
const ANSWER_MARK = /^(?:r|a|respuesta)(?:\s*\d+)?\s*[:.)-]\s*/i;
const QUESTION_LINE = /^(?:[-•*]\s*)?(?:\d+\s*[.)-]+\s*)?(¿[^?]+\?)\s*(.*)$/;

const GENERAL = "Información general";

let counter = 0;
export const newEntry = (kind, title = "", body = "") => {
  counter += 1;
  return { key: `e${counter}`, kind, title, body };
};

const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[:.\s]+$/, "").trim();
const unbold = (s) => s.replace(/\*\*|__/g, "").trim();

const sectionKind = (title) => {
  const t = plain(title);
  if (FAQ_SECTION.test(t)) return FAQ;
  if (SKILL_SECTION.test(t)) return SKILL;
  return null;
};

/** Lee lo que ya está guardado con el formato de la plantilla, sin adivinar nada. */
export const parseSaved = (text) => {
  const entries = [];
  let kind = FAQ;
  let current = null;
  (text || "").split("\n").forEach((line) => {
    const h = line.match(HEADING);
    if (h && h[1].length === 1 && sectionKind(h[2])) {
      kind = sectionKind(h[2]);
      current = null;
    } else if (h && h[1].length === 2) {
      current = newEntry(kind, h[2].trim());
      entries.push(current);
    } else if (current) {
      current.body += `${line}\n`;
    } else if (line.trim()) {
      current = newEntry(kind, GENERAL, `${line}\n`);
      entries.push(current);
    }
  });
  return entries.map((e) => ({ ...e, body: e.body.trim() }));
};

/** Separa un documento recién subido, tenga o no el formato de la plantilla. No descarta respuestas: lo que no reconoce queda en «Información general». */
export const splitDocument = (text) => {
  const lines = (text || "").split("\n");
  const levels = lines
    .map((l) => l.match(HEADING))
    .filter((h) => h && !sectionKind(unbold(h[2])))
    .map((h) => h[1].length);
  const entryLevel = levels.includes(2) ? 2 : levels.length ? Math.min(...levels) : 0;
  const marked = lines.some((l) => MARKED_QUESTION.test(unbold(l)));

  const entries = [];
  let kind = FAQ;
  let group = "";
  let current = null;
  const start = (title, extra = {}) => {
    const skill = title.match(/^habilidad\s*:\s*(.+)$/i);
    current = { ...newEntry(skill ? SKILL : kind, skill ? skill[1] : title), group, ...extra };
    entries.push(current);
  };
  // Un título sin texto propio («Envíos») solo agrupa las preguntas que siguen.
  const asGroup = () => {
    group = current.title;
    entries.pop();
    current = null;
  };

  lines.forEach((raw) => {
    const line = raw.trim();
    const h = line.match(HEADING);
    if (h) {
      const title = unbold(h[2]);
      const level = h[1].length;
      const section = sectionKind(title);
      if (section) {
        kind = section;
        group = "";
        current = null;
        return;
      }
      if (level <= entryLevel) {
        if (level < entryLevel) group = "";
        else if (current && current.level < level && !current.body.trim()) asGroup();
        start(title, { level });
        return;
      }
    }
    const clean = unbold(line);
    const canAsk =
      kind === FAQ && (!current || current.byQuestion || (!current.body.trim() && !current.title.endsWith("?") && current.kind === FAQ));
    const question = canAsk && !h ? (marked ? clean.match(MARKED_QUESTION) : clean.match(QUESTION_LINE)) : null;
    if (question) {
      if (current && !current.byQuestion) asGroup();
      start(question[1].trim(), { byQuestion: true });
      if (question[2]) current.body = `${question[2]}\n`;
      return;
    }
    if (!line && !current) return;
    if (!current) start(GENERAL, { byQuestion: true });
    const first = !current.body.trim();
    current.body += `${first && current.kind === FAQ ? clean.replace(ANSWER_MARK, "") : raw}\n`;
  });

  // El título del documento, si no trae texto propio, no es una pregunta.
  if (entries.length > 1 && entryLevel === 2 && entries[0].level === 1 && !entries[0].body.trim()) entries.shift();

  const groups = new Set(entries.map((e) => e.group).filter(Boolean));
  return entries.map((e) => {
    const body = e.body.trim();
    const isSkill = e.kind === SKILL || (/^cu[aá]ndo\s*:/im.test(body) && /^pasos\s*:/im.test(body));
    return {
      key: e.key,
      kind: isSkill ? SKILL : FAQ,
      title: groups.size > 1 && e.group ? `${e.group}: ${e.title}` : e.title,
      body,
    };
  });
};

/** Lista → texto con el formato de la plantilla (lo que se guarda y lee el bot). */
export const toMarkdown = (entries) => {
  const block = (title, list) =>
    list.length
      ? [`# ${title}`, ...list.map((e) => `## ${e.title.trim()}\n${e.body.trim().replace(/^#{1,2}\s+/gm, "### ")}`)].join("\n\n")
      : "";
  return [
    block("Preguntas frecuentes", entries.filter((e) => e.kind === FAQ)),
    block("Habilidades", entries.filter((e) => e.kind === SKILL)),
  ].filter(Boolean).join("\n\n");
};
