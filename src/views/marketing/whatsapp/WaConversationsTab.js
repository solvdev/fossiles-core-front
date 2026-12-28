import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Input, Modal, ModalBody, Spinner } from "reactstrap";
import { useAuth } from "contexts/AuthContext";
import { formatWaDate, formatWaPhone, formatWaShort, getWaChatLabels, getWaConversationCounts, getWaConversations, getWaConversationsPulse, getWaQuickReplies, getWaThread, replyWaImage, replyWaImageLink, replyWaThread, saveWaChatLabel, setWaBotPaused, setWaChatLabel, waBotTake, setWaContactBlocked, splitWaTags, updateWaContact, waErrorInfo, WA_PURPOSE_LABEL, WA_STATUS_LABEL, waChannelLabel, waNetworkOf } from "services/whatsappService";
import WaMenuImage from "./WaMenuImage";
import WaEmojiPicker from "./WaEmojiPicker";
import WaChatSale from "./WaChatSale";
import WaPendingOrder from "./WaPendingOrder";
import WaQuickReplies, { fillQuickReply, quickReplyShortcut } from "./WaQuickReplies";
import { prepareImage } from "./waImages";
import { showError, showSuccess, showWarning } from "utils/notificationHelper";

/** Pestañas de la bandeja: quién tiene el chat. El servidor manda «status» en cada chat y filtra por él. */
const TABS = [
  { key: "POR_ATENDER", text: "Por atender", count: "pending" },
  { key: "BOT", text: "Con el bot", count: "bot" },
  { key: "ASESOR", text: "Con asesor", count: "advisor" },
  { key: "VENDIDO", text: "Ventas", count: "sold" },
  { key: "TODOS", text: "Todos" },
];

/** Canal: por dónde escribe el cliente. Un chat está en uno solo. */
const CHANNELS = [
  { key: "WA_LINEA", text: "WhatsApp venta en línea", short: "WhatsApp" },
  { key: "WA_KIOSCO", text: "WhatsApp kioscos", short: "WhatsApp kioscos" },
  { key: "MESSENGER", text: "Messenger", short: "Messenger" },
  { key: "INSTAGRAM", text: "Instagram", short: "Instagram" },
];

/** Origen: qué trajo al cliente (lo calcula el servidor con lo último que recibió antes de escribir). */
const SOURCES = [
  { key: "ANUNCIO", text: "Anuncio" },
  { key: "KIOSCO", text: "Compra en kiosco" },
  { key: "CAMPANA", text: "Campaña" },
  { key: "TIENDA", text: "Tienda web" },
  { key: "DIRECTO", text: "Escribió directo" },
];

/**
 * Etiquetas fijas que el asesor puede poner desde el chat (se guardan en wa_contact.tags). KIOSCO y VENTA_LINEA las pone
 * el sistema según por dónde entró el cliente; el asesor puede corregirlas. Las demás las crea el equipo y llegan del
 * servidor (getWaChatLabels).
 */
const WA_LABELS = [
  { tag: "VENTA_LINEA", name: "Venta en línea", color: "green", fixed: true },
  { tag: "KIOSCO", name: "Kiosco", color: "blue", fixed: true },
  { tag: "SEGUIMIENTO", name: "Seguimiento", color: "yellow", fixed: true },
  { tag: "REQUIERE_ASESOR", name: "Requiere asesor", color: "red", fixed: true },
];

/** Marcas internas del sistema: sirven al bot y a los reportes, no son etiquetas para el asesor. */
const SYSTEM_TAGS = ["PRUEBA", "LIMITE_BOT", "BOT_ATIENDE", "PEDIDO_LISTO", "VENTA_BOT", "ANUNCIO", "REGLA_ASESORA", "NO_WHATSAPP",
  "FACEBOOK", "INSTAGRAM", "MESSENGER", "HOMBRE", "MUJER"];
const isSystemTag = (tag) => SYSTEM_TAGS.includes(tag) || tag.startsWith("CUMPLE");

const hasTag = (c, tag) => splitWaTags(c?.tags).includes(tag);

/** Kiosco o venta en línea: manda la etiqueta del asesor; si no hay, lo que indica el canal por el que escribió. */
const isKioskChat = (c) => hasTag(c, "KIOSCO") || (!hasTag(c, "VENTA_LINEA") && c.last_channel === "KIOSCO");

const channelOf = (c) => {
  const net = waNetworkOf(c.phone);
  if (net === "FACEBOOK") return "MESSENGER";
  if (net === "INSTAGRAM") return "INSTAGRAM";
  return isKioskChat(c) ? "WA_KIOSCO" : "WA_LINEA";
};

/** Quién tiene el chat. Lo manda el servidor; con una versión anterior del servidor se deduce de lo que hay. */
const statusOf = (c) => {
  if (c.status) return c.status;
  if (c.blocked_at) return "OTRO";
  if (hasTag(c, "REQUIERE_ASESOR") || c.unanswered) return "POR_ATENDER";
  return c.bot_paused ? "ASESOR" : "BOT";
};

const STATUS_PILL = {
  BOT: { text: "Con el bot", tone: "ok" },
  ASESOR: { text: "Con asesor", tone: "info" },
  VENDIDO: { text: "Vendido", tone: "ok" },
  OTRO: { text: "Mensaje automático", tone: "" },
};

/** Quién habló en cada burbuja: cliente, asistente de IA, asesor o una plantilla automática. */
const bubbleKind = (m) => {
  if (m.direction === "IN") return { cls: "", who: "Cliente" };
  if (m.msg_type === "NOTE") return { cls: "note", who: "Nota interna · el cliente no la ve" };
  if (m.purpose === "CHATBOT") return { cls: "bot", who: "Asistente IA" };
  if (m.purpose === "MANUAL") return { cls: "agent", who: "Asesor" };
  if (m.purpose === "ASESORA_APP") return { cls: "agent", who: "Asesor · desde la app de WhatsApp" };
  return { cls: "auto", who: `Plantilla automática · ${WA_PURPOSE_LABEL[m.purpose] || m.purpose}` };
};

/** ¿Un asesor contestó hace poco y el bot está callado en ese chat? Devuelve la hora hasta la que calla. */
const advisorPauseUntil = (c) => {
  if (!c || c.bot_paused || !c.bot_paused_until) return null;
  const until = new Date(c.bot_paused_until);
  return until > new Date() ? until : null;
};

/** El sistema guarda «[El cliente envió una foto] pie»: con la foto a la vista solo hace falta el pie. */
const withoutMediaNote = (body) => String(body || "").replace(/^\[[^\]]*envió[^\]]*\]\s*/, "");

/** Nota de voz ya pasada a texto: el sistema la guarda como «[Audio del cliente] «…»». Sin transcripción devuelve "". */
const AUDIO_MARK = "[Audio del cliente]";
const audioText = (body) => {
  const text = String(body || "");
  return text.startsWith(AUDIO_MARK) ? text.slice(AUDIO_MARK.length).trim().replace(/^«|»$/g, "") : "";
};

/** Reacción del cliente a un mensaje: el sistema la guarda como «[Reaccionó con 👍]». Devuelve el emoji o "". */
const REACTION_MARK = "[Reaccionó con ";
const reactionOf = (body) => {
  const text = String(body || "").trim();
  return text.startsWith(REACTION_MARK) ? text.slice(REACTION_MARK.length).replace(/\]$/, "").trim() : "";
};

/** Tarjeta del anuncio del que llegó el cliente (mensaje ANUNCIO): el sistema la guarda como JSON. null si no se lee. */
const adCard = (m) => {
  if (m.msg_type !== "ANUNCIO") return null;
  try {
    return JSON.parse(m.template_params) || {};
  } catch (e) {
    return {};
  }
};

/** Vista corta del último mensaje en la bandeja. */
const lastPreview = (c) => {
  if (reactionOf(c.last_body)) return `Reaccionó con ${reactionOf(c.last_body)}`;
  if (c.last_type === "ANUNCIO") return "📣 Llegó desde un anuncio";
  if (c.last_type === "AUDIO" || String(c.last_body || "").startsWith(AUDIO_MARK)) {
    const heard = audioText(c.last_body);
    return `🎤 Audio${heard ? ` · ${heard}` : ""}`;
  }
  if (c.last_type !== "IMAGE") return c.last_body;
  const caption = withoutMediaNote(c.last_body);
  return `📷 Foto${caption ? ` · ${caption}` : ""}`;
};

/** Fotos por envío: cada una sale como un mensaje aparte. */
const MAX_PHOTOS = 10;

const hhmm = (d) => d.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" });

/** «Hoy», «Ayer» o la fecha: separa los mensajes por día. */
const dayLabel = (d) => {
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(d)) / 86400000);
  if (days === 0) return "Hoy";
  if (days === 1) return "Ayer";
  return d.toLocaleDateString("es-GT", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
};

const messageDate = (m) => {
  const d = new Date(m.sent_at || m.scheduled_at || m.created_at);
  return Number.isNaN(d.getTime()) ? null : d;
};

const initial = (c) => (c?.name || "").trim().charAt(0).toUpperCase() || "#";

const OFFER_PURPOSES = ["REMARKETING", "CAMPANA", "CUMPLE"];
const OFFER_TEXT = { REMARKETING: "una oferta", CAMPANA: "una campaña", CUMPLE: "su felicitación de cumpleaños" };

/** Oferta, campaña o cumpleaños que el cliente ya contestó: es el momento de cerrar la venta. */
const answeredOffer = (messages) => {
  const list = messages || [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const m = list[i];
    if (m.direction === "OUT" && OFFER_PURPOSES.includes(m.purpose) && ["ENVIADO", "ENTREGADO", "LEIDO"].includes(m.status)) {
      return list.slice(i + 1).some((x) => x.direction === "IN") ? m : null;
    }
  }
  return null;
};

const PANEL_KEY = "wa-chat-panel";

const usd = (v) => (v === null || v === undefined ? null : `US$ ${Number(v).toFixed(Number(v) < 1 ? 4 : 2)}`);

/** Bandeja de conversaciones: lo que contestó el bot, lo que escribió el cliente y respuesta manual del asesor. */
function WaConversationsTab({ onChange }) {
  const [list, setList] = useState([]);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("TODOS"); // pestaña: una de TABS o BLOQUEADOS
  const [channel, setChannel] = useState("");
  const [source, setSource] = useState("");
  const [labelFilter, setLabelFilter] = useState([]); // etiquetas elegidas: sale el chat que tenga cualquiera
  const [counts, setCounts] = useState({});
  const [labels, setLabels] = useState(WA_LABELS);
  const [newLabel, setNewLabel] = useState(null); // texto de la etiqueta que se está creando desde el chat
  const [picked, setPicked] = useState([]); // chats elegidos en «Por atender» para que los conteste el bot
  const [taking, setTaking] = useState(false);
  const [listFailed, setListFailed] = useState(false);
  const listLoadedRef = useRef(false);
  const listBusyRef = useRef(0);
  const listTurnRef = useRef(0);
  const [selected, setSelected] = useState(null);
  const [thread, setThread] = useState(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [progress, setProgress] = useState("");
  const photosRef = useRef([]);
  const bottomRef = useRef(null);
  const fileRef = useRef(null);
  const replyRef = useRef(null);
  const liveRef = useRef({});
  const { hasPermission } = useAuth();
  const canSell = hasPermission("VENTAS.VENTAS_ONLINE.CREAR");
  const [full, setFull] = useState(false);
  const [height, setHeight] = useState(null);
  const rootRef = useRef(null);
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth > 1200 && localStorage.getItem(PANEL_KEY) !== "0");
  const [saleOpen, setSaleOpen] = useState(false);
  const [replies, setReplies] = useState([]);
  const [managing, setManaging] = useState(false);
  const [slash, setSlash] = useState(null); // { start, query, index } mientras se escribe /nombre
  const draftsRef = useRef({}); // ventas a medio llenar, por contacto
  const textsRef = useRef({}); // mensajes sin enviar, por contacto
  const textRef = useRef("");

  // silent: recarga de fondo del chat en vivo (sin girar el botón ni mostrar error si falla una vuelta).
  const loadList = async (silent = false) => {
    listTurnRef.current += 1;
    const turn = listTurnRef.current;
    listBusyRef.current += 1;
    if (!silent) setLoading(true);
    try {
      const status = tab === "BLOQUEADOS" ? "OTRO" : tab === "TODOS" ? undefined : tab;
      // Los contadores van aparte y sin esperar: si fallan (servidor anterior) las pestañas salen sin número.
      getWaConversationCounts().then((c) => setCounts(c || {})).catch(() => {});
      const rows = (await getWaConversations({ search, status })) || [];
      // Si mientras tanto salió otra carga (otro filtro u otra búsqueda), esta respuesta ya no va.
      if (turn === listTurnRef.current) setList(rows);
      listLoadedRef.current = true;
      setListFailed(false);
    } catch (err) {
      // Sin bandeja todavía: se queda «Reintentando…» y el chat en vivo vuelve a pedirla cada 2 s.
      if (!listLoadedRef.current) setListFailed(true);
      else if (!silent) showError(err.message);
    } finally {
      listBusyRef.current -= 1;
      if (!silent) setLoading(false);
    }
  };

  const loadThread = async (contactId, silent = false) => {
    try {
      const data = await getWaThread(contactId);
      // Si mientras tanto se abrió otro chat, esta respuesta ya no va.
      if (liveRef.current.selected === contactId) setThread(data);
    } catch (err) {
      if (!silent) showError(err.message);
    }
  };

  liveRef.current = { selected, loadList, loadThread };

  // Chat en vivo: cada 2 s se pregunta por el id del último mensaje; solo si cambió se recargan la bandeja y el chat
  // abierto. Con la pestaña del navegador oculta no se consulta.
  useEffect(() => {
    let lastId = null;
    let busy = false;
    const tick = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        // La primera carga falló (sin conexión, servidor reiniciando): se insiste hasta que la bandeja aparezca.
        if (!listLoadedRef.current && listBusyRef.current === 0) liveRef.current.loadList(true);
        const pulse = await getWaConversationsPulse();
        const id = Number(pulse?.lastId || 0);
        if (lastId !== null && id !== lastId) {
          const live = liveRef.current;
          live.loadList(true);
          if (live.selected) live.loadThread(live.selected, true);
        }
        lastId = id;
      } catch (err) {
        // una vuelta fallida no importa: la siguiente lo intenta de nuevo
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(tick, 2000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  useEffect(() => {
    loadList();
  }, [tab]);

  useEffect(() => {
    getWaChatLabels().then((rows) => rows && rows.length && setLabels(rows)).catch(() => {});
  }, []);

  useEffect(() => {
    setThread(null);
    setText(textsRef.current[selected] || "");
    setSlash(null);
    setSaleOpen(Boolean(draftsRef.current[selected]?.lines?.length));
    clearPhotos();
    if (!selected) return undefined;
    loadThread(selected);
    // Los cambios de estado (entregado, leído) no crean mensaje: se refrescan aparte, más despacio.
    const timer = setInterval(() => loadThread(selected, true), 10000);
    return () => {
      clearInterval(timer);
      // Lo escrito sin enviar se queda en su chat: no pasa al siguiente cliente.
      textsRef.current[selected] = textRef.current;
    };
  }, [selected]);

  photosRef.current = photos;
  textRef.current = text;

  const removePhoto = (id) => {
    setPhotos((list) => {
      const gone = list.find((p) => p.id === id);
      if (gone && gone.file) URL.revokeObjectURL(gone.preview);
      return list.filter((p) => p.id !== id);
    });
  };

  const clearPhotos = () => {
    photosRef.current.forEach((p) => p.file && URL.revokeObjectURL(p.preview));
    setPhotos([]);
  };

  // Al salir de la pantalla se sueltan las vistas previas que quedaron.
  useEffect(() => () => photosRef.current.forEach((p) => p.file && URL.revokeObjectURL(p.preview)), []);

  /** Adjunta una o varias fotos (hasta MAX_PHOTOS en total); cada una se manda como un mensaje. */
  const attach = async (files) => {
    const images = (files || []).filter((f) => f && String(f.type).startsWith("image/"));
    if (images.length < (files || []).length) showWarning("Solo se pueden mandar fotos (JPG o PNG).");
    const room = MAX_PHOTOS - photosRef.current.length;
    if (images.length > room) showWarning(`Se pueden mandar hasta ${MAX_PHOTOS} fotos a la vez.`);
    const added = [];
    let failed = 0;
    for (const file of images.slice(0, Math.max(0, room))) {
      try {
        const ready = await prepareImage(file);
        added.push({ id: `${Date.now()}-${Math.random()}`, file: ready, preview: URL.createObjectURL(ready) });
      } catch (err) {
        failed += 1;
      }
    }
    if (failed) showError(failed === 1 ? "No se pudo leer una foto. Prueba con un JPG o PNG." : `No se pudieron leer ${failed} fotos. Prueba con JPG o PNG.`);
    if (added.length) setPhotos((list) => [...list, ...added]);
  };

  // El emoji entra donde está el cursor (o reemplaza lo seleccionado) y el cursor queda después de él.
  const addEmoji = (emoji) => {
    const box = replyRef.current;
    const start = box ? box.selectionStart : text.length;
    const end = box ? box.selectionEnd : text.length;
    setText(text.slice(0, start) + emoji + text.slice(end));
    if (box) {
      const at = start + emoji.length;
      requestAnimationFrame(() => {
        box.focus();
        box.setSelectionRange(at, at);
      });
    }
  };

  useEffect(() => {
    getWaQuickReplies().then((rows) => setReplies(rows || [])).catch(() => setReplies([]));
  }, []);

  // En pantalla completa la página de atrás no se desplaza.
  useEffect(() => {
    if (!full) return undefined;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [full]);

  // El chat llena la pantalla como WhatsApp: llega hasta abajo de la ventana y la página de atrás no se desplaza
  // (se esconde el pie). El alto se mide porque arriba puede haber avisos del sistema o pestañas en dos renglones.
  useEffect(() => {
    if (full) return undefined;
    const el = rootRef.current;
    const panel = el?.closest(".main-panel");
    if (!el || !panel) return undefined;
    document.body.classList.add("wa-chat-page");
    panel.scrollTop = 0;
    const fit = () => {
      const top = el.getBoundingClientRect().top + panel.scrollTop + window.scrollY;
      setHeight(Math.max(360, Math.floor(window.innerHeight - top)));
    };
    fit();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    if (observer) {
      observer.observe(panel);
      if (el.parentNode?.previousElementSibling) observer.observe(el.parentNode.previousElementSibling);
    }
    window.addEventListener("resize", fit);
    // El aviso de reinicio del sistema aparece y se va sin cambiar el tamaño de la ventana.
    const timer = setInterval(fit, 3000);
    return () => {
      document.body.classList.remove("wa-chat-page");
      if (observer) observer.disconnect();
      window.removeEventListener("resize", fit);
      clearInterval(timer);
    };
  }, [full]);

  /** Abre el menú de respuestas si el cursor está sobre una palabra que empieza con «/». */
  const trackSlash = (value, cursor) => {
    const hit = /(^|\s)\/([^\s/]*)$/.exec(value.slice(0, cursor));
    setSlash(hit ? { start: cursor - hit[2].length - 1, query: quickReplyShortcut(hit[2]), index: 0 } : null);
  };

  const slashMatches = slash
    ? replies.filter((r) => r.shortcut.includes(slash.query)).sort((a, b) =>
      Number(b.shortcut.startsWith(slash.query)) - Number(a.shortcut.startsWith(slash.query)))
    : [];

  const insertReply = (row) => {
    const box = replyRef.current;
    const start = slash ? slash.start : text.length;
    const end = box ? Math.max(box.selectionStart, start) : text.length;
    const body = fillQuickReply(row.body, { name: thread?.contact?.name, code: thread?.contact?.customer_code });
    if (/\{codigo\}/i.test(body)) showWarning("Este cliente todavía no tiene código: cambia {codigo} antes de enviar.");
    setText(text.slice(0, start) + body + text.slice(end));
    setSlash(null);
    // Las fotos de la respuesta quedan adjuntas, listas para salir con el mensaje (se pueden quitar antes de enviar).
    const links = (row.photos || []).filter((link) => !photosRef.current.some((p) => p.link === link));
    const room = MAX_PHOTOS - photosRef.current.length;
    if (links.length > room) showWarning(`Se pueden mandar hasta ${MAX_PHOTOS} fotos a la vez.`);
    const added = links.slice(0, Math.max(0, room)).map((link) => ({ id: `${Date.now()}-${Math.random()}`, link, preview: link }));
    if (added.length) setPhotos((list) => [...list, ...added]);
    const at = start + body.length;
    requestAnimationFrame(() => {
      if (!box) return;
      box.focus();
      box.setSelectionRange(at, at);
    });
  };

  /** Botón «/»: escribe la diagonal donde está el cursor y abre el menú. */
  const openReplies = () => {
    const box = replyRef.current;
    const at = box ? box.selectionStart : text.length;
    const lead = at > 0 && !/\s/.test(text.charAt(at - 1)) ? " /" : "/";
    const next = text.slice(0, at) + lead + text.slice(at);
    setText(next);
    trackSlash(next, at + lead.length);
    requestAnimationFrame(() => {
      if (!box) return;
      box.focus();
      box.setSelectionRange(at + lead.length, at + lead.length);
    });
  };

  const onReplyKey = (e) => {
    if (slash && e.key === "Escape") {
      e.preventDefault();
      setSlash(null);
      return;
    }
    if (slash && slashMatches.length > 0) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setSlash({ ...slash, index: (slash.index + step + slashMatches.length) % slashMatches.length });
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        insertReply(slashMatches[slash.index] || slashMatches[0]);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const togglePanel = () => {
    const next = saleOpen || !panelOpen;
    setSaleOpen(false);
    setPanelOpen(next);
    localStorage.setItem(PANEL_KEY, next ? "1" : "0");
  };

  const openSale = () => {
    if (canSell) setSaleOpen(true);
  };

  const saleSaved = (contactId, sale, summary) => {
    delete draftsRef.current[contactId];
    showSuccess(`Venta en línea n.º ${sale.saleNumber} guardada.`);
    loadList(true);
    if (onChange) onChange();
    if (liveRef.current.selected !== contactId) return;
    setSaleOpen(false);
    setText((t) => (t.trim() ? `${t}\n\n${summary}` : summary));
    loadThread(contactId, true);
    if (replyRef.current) replyRef.current.focus();
  };

  // Pegar capturas o fotos copiadas (Ctrl+V) las adjunta, como en WhatsApp Web.
  const onPaste = (e) => {
    const files = Array.from(e.clipboardData?.items || [])
      .filter((i) => i.kind === "file" && i.type.startsWith("image/"))
      .map((i) => i.getAsFile());
    if (files.length === 0) return;
    e.preventDefault();
    attach(files);
  };

  useEffect(() => {
    const box = bottomRef.current?.parentNode;
    if (box) box.scrollTop = box.scrollHeight;
  }, [thread?.messages?.length, full]);

  const send = async () => {
    const queue = photos;
    if ((!text.trim() && queue.length === 0) || !selected || sending) return;
    setSending(true);
    try {
      if (queue.length === 0) {
        setThread(await replyWaThread(selected, text.trim()));
        setText("");
      }
      // Varias fotos: una por mensaje y en orden; el texto va como pie de la primera. Si una falla, las que faltan
      // se quedan adjuntas para reintentar.
      for (let i = 0; i < queue.length; i += 1) {
        if (queue.length > 1) setProgress(`${i + 1}/${queue.length}`);
        const caption = i === 0 ? text.trim() : "";
        const data = queue[i].link
          ? await replyWaImageLink(selected, queue[i].link, caption)
          : await replyWaImage(selected, queue[i].file, caption);
        if (liveRef.current.selected === selected) setThread(data);
        removePhoto(queue[i].id);
        if (i === 0) setText("");
      }
      loadList(true);
    } catch (err) {
      showError(err.message);
    } finally {
      setProgress("");
      setSending(false);
    }
  };

  /** «Que conteste el bot»: contesta lo pendiente de esos chats y los sigue atendiendo solo. */
  const botTake = async (ids, on = true) => {
    if (!ids.length || taking) return;
    setTaking(true);
    try {
      const r = await waBotTake(ids, on);
      const failed = (r?.results || []).filter((x) => !x.ok);
      if (!on) {
        showSuccess("Listo: el bot ya no atiende este chat por su cuenta.");
      } else if (r?.taken) {
        showSuccess(r.taken === 1 ? "El bot va a contestar este chat y lo sigue atendiendo." : `El bot va a contestar ${r.taken} chats y los sigue atendiendo.`);
      }
      if (failed.length) {
        showError(failed.length === 1 ? `${failed[0].name || "Un chat"}: ${failed[0].reason}` : `${failed.length} chats no se pudieron pasar al bot. ${failed[0].name || "El primero"}: ${failed[0].reason}`);
      }
      setPicked([]);
      loadList(true);
      if (selected && ids.includes(selected)) loadThread(selected, true);
      if (onChange) onChange();
    } catch (err) {
      showError(err.message);
    } finally {
      setTaking(false);
    }
  };

  const toggleBot = async () => {
    const c = thread?.contact;
    const paused = !(c?.bot_paused || advisorPauseUntil(c));
    try {
      setThread(await setWaBotPaused(selected, paused));
      showSuccess(paused ? "Bot pausado: este cliente lo atiende un asesor." : "Bot reactivado para este cliente.");
      loadList();
      if (onChange) onChange();
    } catch (err) {
      showError(err.message);
    }
  };

  /**
   * Pone o quita una etiqueta. El servidor cambia solo esa etiqueta y basta el permiso con el que el asesor contesta.
   * Si el servidor aún no tiene ese servicio (versión anterior), se guarda la lista completa como en Contactos.
   */
  const toggleLabel = async (tag) => {
    if (!contact) return;
    const current = splitWaTags(contact.tags);
    const on = !current.includes(tag);
    try {
      let data;
      try {
        data = await setWaChatLabel(selected, tag, on);
      } catch (first) {
        const next = on ? [...current, tag] : current.filter((t) => t !== tag);
        try {
          await updateWaContact(selected, { tags: next.join(",") });
        } catch (second) {
          throw first;
        }
        data = await getWaThread(selected);
      }
      if (liveRef.current.selected === selected) setThread(data);
      loadList(true);
      if (onChange) onChange();
    } catch (err) {
      showError(err.message);
    }
  };

  const toggleBlocked = async () => {
    const c = thread?.contact;
    const block = !c?.blocked_at;
    const who = c?.name || formatWaPhone(c?.phone);
    if (block && !window.confirm(`¿Bloquear a ${who}? El bot no le contestará y no se le enviará nada.`)) return;
    try {
      const result = await setWaContactBlocked(selected, block);
      setThread(result);
      const done = block ? "Contacto bloqueado." : "Contacto desbloqueado.";
      if (result?.metaError) showWarning(`${done} Solo en el sistema. ${result.metaError}`);
      else showSuccess(done);
      loadList();
      if (onChange) onChange();
    } catch (err) {
      showError(err.message);
    }
  };

  /** Crea una etiqueta del equipo desde el chat y se la pone a esta conversación. */
  const createLabel = async () => {
    const name = (newLabel || "").trim();
    if (!name) {
      setNewLabel(null);
      return;
    }
    try {
      const before = labels.map((l) => l.tag);
      const rows = (await saveWaChatLabel({ name, color: "gray" })) || [];
      setLabels(rows);
      setNewLabel(null);
      const made = rows.find((l) => !before.includes(l.tag));
      if (made) await toggleLabel(made.tag);
    } catch (err) {
      showError(err.message);
    }
  };

  const visible = list.filter((c) => {
    // Los bloqueados salen de la bandeja y solo se ven en su pestaña.
    if (tab === "BLOQUEADOS") {
      if (!c.blocked_at) return false;
    } else {
      if (c.blocked_at) return false;
      if (tab !== "TODOS" && statusOf(c) !== tab) return false;
    }
    if (channel && channelOf(c) !== channel) return false;
    if (source && (c.source || "DIRECTO") !== source) return false;
    if (labelFilter.length && !labelFilter.some((t) => hasTag(c, t))) return false;
    return true;
  });

  // Etiquetas para filtrar: las del equipo y Seguimiento. Kiosco/Venta en línea ya son el canal y «Requiere asesor» la pestaña.
  const filterLabels = labels.filter((l) => !["VENTA_LINEA", "KIOSCO", "REQUIERE_ASESOR"].includes(l.tag));
  const labelOf = (tag) => labels.find((l) => l.tag === tag);
  const activeFilters = [
    channel && { key: "c", text: CHANNELS.find((x) => x.key === channel)?.text, clear: () => setChannel("") },
    source && { key: "s", text: `Origen: ${SOURCES.find((x) => x.key === source)?.text}`, clear: () => setSource("") },
    ...labelFilter.map((t) => ({ key: `l${t}`, text: labelOf(t)?.name || t, clear: () => setLabelFilter((p) => p.filter((x) => x !== t)) })),
  ].filter(Boolean);
  const clearFilters = () => {
    setChannel("");
    setSource("");
    setLabelFilter([]);
  };

  const picking = tab === "POR_ATENDER";
  const pickable = picking ? visible.filter((c) => c.window_open) : [];
  const pickedNow = picked.filter((id) => pickable.some((c) => c.id === id));

  const contact = thread?.contact;
  const contactTags = splitWaTags(contact?.tags);
  const botChosen = contactTags.includes("BOT_ATIENDE");
  const advisorUntil = advisorPauseUntil(contact);
  const paused = Boolean(contact?.bot_paused) || Boolean(advisorUntil);
  const social = contact && waNetworkOf(contact.phone) !== "WHATSAPP";
  const blocked = Boolean(contact?.blocked_at);
  const canWrite = !blocked && Boolean(thread?.windowOpen || thread?.humanWindowOpen);
  const banner = !contact
    ? null
    : blocked
      ? { tone: "warn", text: "Contacto bloqueado: el bot no le contesta y no se le envía nada." }
    : thread.sendBlocked
      ? { tone: "warn", text: `${thread.sendBlocked}: el bot no le contesta y desde aquí tampoco se le puede escribir.` }
      : social && !thread.windowOpen && thread.humanWindowOpen
      ? { tone: "warn", text: "Pasaron más de 24 h: el bot ya no puede contestar. Como asesor puedes escribirle hasta 7 días después de su último mensaje (si Meta aprobó el permiso Human Agent)." }
      : social && !thread.windowOpen
      ? { tone: "", text: "Pasaron más de 7 días desde el último mensaje del cliente: Meta ya no deja escribirle por esta red." }
      : !thread.windowOpen
      ? { tone: "", text: "Pasaron más de 24 h desde el último mensaje del cliente: Meta solo deja escribirle con una plantilla (campaña)." }
      : advisorUntil
        ? { tone: "warn", text: `Un asesor contestó: el bot no responde en este chat hasta las ${hhmm(advisorUntil)}. Ventana de 24 h abierta.` }
      : paused
        ? { tone: "warn", text: "Bot pausado: solo responde el asesor. Ventana de 24 h abierta." }
        : { tone: "ok", text: "El asistente responde solo. Ventana de 24 h abierta: también puedes escribir como asesor." };

  const offer = contact ? answeredOffer(thread.messages) : null;
  const otherTags = contactTags.filter((t) => !labels.some((l) => l.tag === t) && !isSystemTag(t));
  const sideOpen = Boolean(contact) && (saleOpen || panelOpen);
  const saleHint = canSell ? "Crear la venta en línea de este cliente" : "Tu usuario no tiene permiso para crear ventas en línea";
  let lastDay = "";

  const chat = (
    <div ref={rootRef} style={!full && height ? { height } : undefined}
      className={`wa-chat ${selected ? "has-thread" : ""} ${sideOpen ? "has-side" : ""} ${saleOpen && contact ? "has-sale" : ""}`}>
      <section className="wa-chat-list" aria-label="Bandeja">
        <div className="wa-chat-tools">
          <label htmlFor="wa-conv-search" className="wa-sr">Buscar conversación</label>
          <div className="d-flex" style={{ gap: 6 }}>
            <Input
              id="wa-conv-search"
              placeholder="Buscar por nombre o teléfono"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadList()}
            />
            <button type="button" className="wa-btn" onClick={loadList} aria-label="Buscar">
              {loading ? <Spinner size="sm" /> : "Buscar"}
            </button>
          </div>
          <div className="wa-inbox-tabs" role="tablist" aria-label="Quién tiene el chat">
            {TABS.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key}
                className={`wa-inbox-tab ${tab === t.key ? "is-on" : ""} ${t.key === "POR_ATENDER" ? "is-urgent" : ""}`} onClick={() => setTab(t.key)}>
                <span className="t">{t.text}</span>
                {t.count && counts[t.count] != null && <span className="n">{counts[t.count]}</span>}
              </button>
            ))}
          </div>
          <div className="wa-inbox-filters">
            <select className="wa-filter-select" aria-label="Canal" value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="">Canal: todos</option>
              {CHANNELS.map((x) => <option key={x.key} value={x.key}>{x.text}</option>)}
            </select>
            <select className="wa-filter-select" aria-label="Origen" value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">Origen: todos</option>
              {SOURCES.map((x) => <option key={x.key} value={x.key}>{x.text}</option>)}
            </select>
            <select className="wa-filter-select" aria-label="Etiquetas" value=""
              onChange={(e) => e.target.value && setLabelFilter((p) => (p.includes(e.target.value) ? p : [...p, e.target.value]))}>
              <option value="">Etiquetas{labelFilter.length ? ` (${labelFilter.length})` : ""}</option>
              {filterLabels.filter((l) => !labelFilter.includes(l.tag)).map((l) => <option key={l.tag} value={l.tag}>{l.name}</option>)}
            </select>
          </div>
          {(activeFilters.length > 0 || tab === "BLOQUEADOS") && (
            <div className="wa-inbox-active">
              {tab === "BLOQUEADOS" && (
                <button type="button" className="wa-filter-chip" onClick={() => setTab("TODOS")} title="Volver a todos los chats">Bloqueados ✕</button>
              )}
              {activeFilters.map((a) => (
                <button key={a.key} type="button" className="wa-filter-chip" onClick={a.clear} title="Quitar este filtro">{a.text} ✕</button>
              ))}
              {activeFilters.length > 0 && <button type="button" className="wa-link" onClick={clearFilters}>Limpiar</button>}
            </div>
          )}
          <div className="wa-inbox-foot">
            <span>{visible.length} {visible.length === 1 ? "chat" : "chats"}{list.length >= 300 ? " · los 300 más recientes" : ""}</span>
            {tab !== "BLOQUEADOS" && <button type="button" className="wa-link" onClick={() => setTab("BLOQUEADOS")}>Ver bloqueados</button>}
          </div>
        </div>
        {picking && visible.length > 0 && (
          <div className="wa-pick-bar">
            <label className="wa-pick-all">
              <input type="checkbox" checked={pickable.length > 0 && pickedNow.length === pickable.length} disabled={pickable.length === 0}
                onChange={(e) => setPicked(e.target.checked ? pickable.map((c) => c.id) : [])} />
              <span>{pickedNow.length ? `${pickedNow.length} elegidos` : `Elegir todos (${pickable.length})`}</span>
            </label>
            <button type="button" className="wa-btn sm primary" disabled={!pickedNow.length || taking} onClick={() => botTake(pickedNow)}>
              {taking ? <Spinner size="sm" /> : "Que conteste el bot"}
            </button>
          </div>
        )}
        <div className="wa-chat-items">
          {visible.length === 0 && (
            <div className="wa-empty" role="status">
              {listFailed ? "No se pudieron cargar las conversaciones. Reintentando…"
                : loading || !listLoadedRef.current ? "Cargando conversaciones…"
                : activeFilters.length ? "Ningún chat con esos filtros."
                : picking ? "No hay chats por atender." : "Sin conversaciones."}
            </div>
          )}
          {visible.map((c) => {
            const tags = splitWaTags(c.tags);
            const advisor = tags.includes("REQUIERE_ASESOR");
            const st = statusOf(c);
            const pill = c.blocked_at ? { text: "Bloqueado", tone: "bad" }
              : st === "POR_ATENDER" ? { text: advisor ? "Espera asesor" : "Sin responder", tone: advisor ? "bad" : "warn" }
              : STATUS_PILL[st] || STATUS_PILL.OTRO;
            const ch = channelOf(c);
            const src = c.source && c.source !== "DIRECTO" ? SOURCES.find((x) => x.key === c.source) : null;
            const chatLabels = labels.filter((l) => !["VENTA_LINEA", "KIOSCO", "REQUIERE_ASESOR"].includes(l.tag) && tags.includes(l.tag));
            return (
              <div key={c.id} className={picking ? "wa-pick-row" : undefined}>
              {picking && (
                <input type="checkbox" className="wa-pick-box" checked={picked.includes(c.id)} disabled={!c.window_open}
                  aria-label={`Elegir a ${c.name || formatWaPhone(c.phone)} para que conteste el bot`}
                  title={c.window_open ? "Elegir para que conteste el bot" : "Pasaron más de 24 horas desde su último mensaje: ya no se le puede contestar con texto"}
                  onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((id) => id !== c.id)))} />
              )}
              <button type="button" className={`wa-chat-item ${selected === c.id ? "is-on" : ""} ${advisor ? "needs" : ""}`}
                aria-current={selected === c.id ? "true" : undefined} onClick={() => setSelected(c.id)}>
                <span className="wa-avatar" aria-hidden="true">{initial(c)}</span>
                <span className="info">
                <span className="top">
                  <span className="n">{c.name || formatWaPhone(c.phone)}</span>
                  <span className="time">{formatWaShort(c.last_at)}</span>
                </span>
                <span className="p">{c.last_direction === "OUT" ? "Tú: " : ""}{lastPreview(c)}</span>
                <span className="pills">
                  <span className={`wa-net ${ch}`} title={CHANNELS.find((x) => x.key === ch)?.text}>{CHANNELS.find((x) => x.key === ch)?.short}</span>
                  <span className={`wa-pill ${pill.tone}`}>{pill.text}</span>
                  {tags.includes("BOT_ATIENDE") && <span className="wa-pill ok">Bot elegido</span>}
                  {picking && !c.window_open && <span className="wa-pill bad">Más de 24 h</span>}
                  {src && (
                    <span className="wa-src" title={c.source_detail ? `Llegó por: ${c.source_detail}` : `Llegó por: ${src.text}`}>
                      {src.text}{c.source === "ANUNCIO" && c.source_detail ? `: ${c.source_detail}` : ""}
                    </span>
                  )}
                  {chatLabels.map((l) => <span key={l.tag} className={`wa-lbl c-${l.color || "gray"}`}>{l.name}</span>)}
                </span>
                </span>
              </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="wa-thread" aria-label="Conversación">
        {!contact ? (
          <div className="wa-empty">
            {selected ? <Spinner size="sm" /> : "Elige una conversación de la bandeja."}
            {!selected && (
              <div className="mt-3">
                <button type="button" className="wa-btn sm" onClick={() => setFull(!full)}>{full ? "Salir de pantalla completa" : "Pantalla completa"}</button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="wa-thread-head">
              <button type="button" className="wa-btn sm wa-back" onClick={() => setSelected(null)}>← Bandeja</button>
              <span className="wa-avatar" aria-hidden="true">{initial(contact)}</span>
              <div className="wa-thread-who">
                <div className="who">{contact.name || "Sin nombre"}</div>
                <div className="sub">
                  {formatWaPhone(contact.phone)} · {social ? `${waChannelLabel(contact.last_channel)} (sin celular${contact.customer_phone ? `; dio ${formatWaPhone(contact.customer_phone)}` : ""})`
                    : contact.last_channel === "KIOSCO" ? "Número kioscos" : "PBX venta en línea"}
                </div>
              </div>
              <div className="d-flex flex-wrap" style={{ gap: 6 }}>
                {!blocked && (
                  <button type="button" className="wa-btn sm" disabled={taking} onClick={() => botTake([selected], !botChosen)}
                    title={botChosen ? "El bot deja de atender este chat por su cuenta" : "El bot contesta lo pendiente de este chat y lo sigue atendiendo solo"}>
                    {botChosen ? "Quitar al bot" : "Que conteste el bot"}
                  </button>
                )}
                {!blocked && (
                  <button type="button" className="wa-btn sm" onClick={toggleBot}
                    title={paused ? "El bot vuelve a contestarle a este cliente" : "El bot deja de contestar y lo atiendes tú"}>
                    {paused ? "Reactivar bot" : "Pausar bot"}
                  </button>
                )}
                <button type="button" className={`wa-btn sm ${panelOpen && !saleOpen ? "is-on" : ""}`} aria-pressed={panelOpen && !saleOpen} onClick={togglePanel}>
                  Datos del cliente
                </button>
                <button type="button" className="wa-btn sm" onClick={() => setFull(!full)}>{full ? "Salir de pantalla completa" : "Pantalla completa"}</button>
                <button type="button" className="wa-btn sm primary" onClick={openSale} disabled={!canSell || saleOpen} title={saleHint}>
                  Registrar venta
                </button>
              </div>
            </div>
            <div className="wa-label-bar" role="group" aria-label="Etiquetas de esta conversación">
              <span className="wa-label-title">Etiquetas</span>
              {hasTag(contact, "NO_WHATSAPP") && (
                <span className="wa-pill bad" title="Meta no pudo entregarle el último mensaje. Se quita sola si el cliente escribe.">
                  Meta no le entrega
                </span>
              )}
              {labels.map((l) => {
                const on = hasTag(contact, l.tag);
                return (
                  <button key={l.tag} type="button" aria-pressed={on}
                    className={`wa-label-chip c-${l.color || "gray"} ${on ? "is-on" : ""}`} onClick={() => toggleLabel(l.tag)}
                    title={on ? `Quitar la etiqueta ${l.name}` : `Poner la etiqueta ${l.name}`}>
                    {on ? "✓ " : "+ "}{l.name}
                  </button>
                );
              })}
              {newLabel === null ? (
                <button type="button" className="wa-link" onClick={() => setNewLabel("")}
                  title="Crear una etiqueta nueva. El color y el nombre se cambian en Configuración › Etiquetas del chat.">
                  Nueva etiqueta
                </button>
              ) : (
                <input className="wa-label-new" autoFocus maxLength={24} placeholder="Nombre y Enter" aria-label="Nombre de la etiqueta nueva"
                  value={newLabel} onChange={(e) => setNewLabel(e.target.value)} onBlur={() => !newLabel.trim() && setNewLabel(null)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") createLabel();
                    if (e.key === "Escape") setNewLabel(null);
                  }} />
              )}
            </div>
            {banner && <div className={`wa-banner ${banner.tone}`}>{banner.text}</div>}
            {offer && !saleOpen && canSell && (
              <div className="wa-banner info wa-offer">
                <span>Este cliente contestó a {OFFER_TEXT[offer.purpose]}. Si compra, registra la venta aquí para que cuente en Resultados.</span>
                <button type="button" className="wa-link" onClick={openSale}>Registrar venta</button>
              </div>
            )}
            {(thread.pendingOrders || []).map((o) => (
              <WaPendingOrder key={o.id} order={o} canConfirm={canSell} onDone={(r) => {
                if (r.customerTold) showSuccess(`Venta #${r.saleNumber} creada. Al cliente ya le llegó el aviso de pedido confirmado.`);
                else showWarning(`Venta #${r.saleNumber} creada, pero no se le pudo avisar al cliente por el chat. Escríbele tú.`);
                loadThread(contact.id, true);
              }} />
            ))}
            <div className="wa-thread-msgs">
              {(thread.messages || []).map((m) => {
                const k = bubbleKind(m);
                const skipped = ["OMITIDO", "FALLIDO", "CANCELADO", "EN_COLA"].includes(m.status);
                const when = messageDate(m);
                const day = when ? dayLabel(when) : lastDay;
                const newDay = day !== lastDay;
                lastDay = day;
                return (
                  <React.Fragment key={m.id}>
                  {newDay && <div className="wa-day"><span>{day}</span></div>}
                  <div className={`wa-bubble ${k.cls} ${skipped ? "skipped" : ""}`}>
                    <span className="who">{k.who}</span>
                    {m.msg_type === "CATALOGO" && <span className="wa-pill">Catálogo de WhatsApp</span>}
                    {(m.msg_type === "MENU" || m.msg_type === "CATALOGO") && <WaMenuImage messageId={m.id} />}
                    {m.msg_type === "IMAGE" && m.template_params && (
                      <a className={`wa-photo ${m.purpose === "CHATBOT" ? "" : "full"}`} href={m.template_params} target="_blank"
                        rel="noopener noreferrer" title="Abrir la foto en grande">
                        <img src={m.template_params} alt={withoutMediaNote(m.body) || (m.direction === "IN" ? "Foto del cliente" : "Foto enviada")} loading="lazy" />
                      </a>
                    )}
                    {adCard(m) && (
                      <a className="wa-ad-card" href={adCard(m).url || adCard(m).image || undefined} target="_blank"
                        rel="noopener noreferrer" title="Abrir la publicación">
                        {adCard(m).image && <img src={adCard(m).image} alt="" loading="lazy" />}
                        <span>
                          <small>📣 Llegó desde {adCard(m).sourceType === "post" ? "una publicación" : "un anuncio"} de Facebook / Instagram</small>
                          {adCard(m).headline && <strong>{adCard(m).headline}</strong>}
                          {adCard(m).body && <em>{adCard(m).body}</em>}
                        </span>
                      </a>
                    )}
                    {m.msg_type === "AUDIO" && m.template_params && (
                      <audio className="wa-audio" controls preload="metadata" src={m.template_params}>
                        <a href={m.template_params} target="_blank" rel="noopener noreferrer">Escuchar el audio</a>
                      </audio>
                    )}
                    {m.msg_type === "AUDIO" && audioText(m.body) && <span className="wa-audio-label">Lo que dijo</span>}
                    <span className="txt">
                      {m.msg_type === "IMAGE" && m.template_params
                        ? withoutMediaNote(m.body)
                        : adCard(m)
                          ? ""
                        : reactionOf(m.body)
                          ? <><span className="wa-reaction">{reactionOf(m.body)}</span> Reaccionó a un mensaje</>
                        : m.msg_type === "AUDIO" || String(m.body || "").startsWith(AUDIO_MARK)
                          ? audioText(m.body) || (m.template_params ? "" : "🎤 Audio (no se pudo guardar)")
                          : m.body || (m.template_name ? `[Plantilla ${m.template_name}]` : "")}
                    </span>
                    <span className="meta">
                      <span title={formatWaDate(when)}>{when ? hhmm(when) : ""}</span>
                      {m.direction === "OUT" ? ` · ${WA_STATUS_LABEL[m.status] || m.status}` : ""}
                    </span>
                    {m.error && <span className="wa-error">{waErrorInfo(m.error).reason || waErrorInfo(m.error).text}</span>}
                  </div>
                  </React.Fragment>
                );
              })}
              <div ref={bottomRef} />
            </div>
            {canWrite && (
              <div className="wa-thread-input">
                {slash && (
                  <div className="wa-slash" role="listbox" aria-label="Respuestas rápidas">
                    <div className="wa-slash-items">
                      {slashMatches.map((r, i) => (
                        <button key={r.id} type="button" role="option" aria-selected={i === slash.index} className={i === slash.index ? "is-on" : ""}
                          ref={i === slash.index ? (el) => el && el.scrollIntoView({ block: "nearest" }) : undefined}
                          onMouseDown={(e) => e.preventDefault()} onClick={() => insertReply(r)}>
                          <b>/{r.shortcut}{(r.photos || []).length > 0 && <em className="wa-slash-photos">{r.photos.length === 1 ? "1 foto" : `${r.photos.length} fotos`}</em>}</b>
                          <span>{r.body || "Solo fotos"}</span>
                        </button>
                      ))}
                      {slashMatches.length === 0 && (
                        <div className="wa-hint p-2">{replies.length === 0 ? "Todavía no hay respuestas rápidas." : `No hay respuesta con «/${slash.query}».`}</div>
                      )}
                    </div>
                    <div className="foot">
                      <span className="wa-hint">↑ ↓ para elegir · Enter la escribe · Esc cierra</span>
                      <button type="button" className="wa-link" onMouseDown={(e) => e.preventDefault()} onClick={() => setManaging(true)}>Crear o editar</button>
                    </div>
                  </div>
                )}
                {photos.length > 0 && (
                  <div className="wa-attach">
                    <div className="wa-attach-list">
                      {photos.map((p, i) => (
                        <div key={p.id} className="wa-attach-item">
                          <img src={p.preview} alt={`Foto ${i + 1} por enviar`} />
                          <button type="button" onClick={() => removePhoto(p.id)} disabled={sending}
                            aria-label={`Quitar la foto ${i + 1}`} title="Quitar">×</button>
                        </div>
                      ))}
                    </div>
                    <span>
                      {photos.length === 1
                        ? "1 foto lista. Lo que escribas va como pie de foto."
                        : `${photos.length} fotos listas: salen una por mensaje. Lo que escribas va con la primera.`}
                    </span>
                    {photos.length > 1 && (
                      <button type="button" className="wa-btn" onClick={clearPhotos} disabled={sending}>Quitar todas</button>
                    )}
                  </div>
                )}
                <input ref={fileRef} type="file" accept="image/*" multiple hidden
                  onChange={(e) => {
                    attach(Array.from(e.target.files || []));
                    e.target.value = "";
                  }} />
                <button type="button" className="wa-btn" onClick={() => fileRef.current?.click()}
                  disabled={sending || photos.length >= MAX_PHOTOS}
                  title="Adjuntar una o varias fotos (también puedes pegarlas con Ctrl+V)">
                  📷 Fotos
                </button>
                <WaEmojiPicker onPick={addEmoji} disabled={sending} />
                <button type="button" className="wa-btn" onClick={openReplies} disabled={sending} aria-label="Respuestas rápidas" title="Respuestas rápidas (o escribe /)">/</button>
                <label htmlFor="wa-reply" className="wa-sr">Responder</label>
                <Input
                  id="wa-reply"
                  innerRef={replyRef}
                  type="textarea"
                  rows={2}
                  value={text}
                  placeholder={photos.length > 0 ? "Pie de foto (opcional)… Enter envía" : "Escribe un mensaje, o / para una respuesta rápida"}
                  onPaste={onPaste}
                  onChange={(e) => {
                    setText(e.target.value);
                    trackSlash(e.target.value, e.target.selectionStart);
                  }}
                  onBlur={() => setSlash(null)}
                  onKeyDown={onReplyKey}
                />
                <button type="button" className="wa-btn primary" onClick={send} disabled={sending || (!text.trim() && photos.length === 0)}>
                  {sending ? (progress || <Spinner size="sm" />) : photos.length > 1 ? `Enviar ${photos.length}` : "Enviar"}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {contact && saleOpen && (
        <WaChatSale key={contact.id} contactId={contact.id} draft={draftsRef.current[contact.id]}
          onDraft={(id, draft) => {
            draftsRef.current[id] = draft;
          }}
          onClose={() => {
            delete draftsRef.current[contact.id];
            setSaleOpen(false);
          }}
          onSaved={saleSaved} />
      )}

      {contact && panelOpen && !saleOpen && (
        <aside className="wa-side" aria-label="Datos del cliente">
          <div className="wa-side-head">
            <div className="t">Datos del cliente</div>
            <button type="button" className="wa-btn sm" onClick={togglePanel}>Cerrar</button>
          </div>
          <div className="wa-side-body wa-contact-panel">
          <div>
            <div className="name">{contact.name || "Sin nombre"}</div>
            <div className="wa-hint">{formatWaPhone(contact.phone)}</div>
          </div>
          {contact.customer_code && (
            <div>
              <div className="k">Código de cliente</div>
              <div><b>{contact.customer_code}</b></div>
            </div>
          )}
          {otherTags.length > 0 && (
            <div>
              <div className="k">Otras etiquetas</div>
              <div className="wa-tags">{otherTags.map((t) => <span key={t} className="wa-tag">{t}</span>)}</div>
            </div>
          )}
          <div>
            <div className="k">Permiso para mensajes</div>
            <div>{contact.opt_out_at ? "No · pidió BAJA" : contact.opt_in ? "Sí" : "No"}</div>
            {contact.opt_in_source && !contact.opt_out_at && <div className="wa-hint">{contact.opt_in_source}</div>}
          </div>
          <div>
            <div className="k">Compras en kiosco</div>
            {(thread.purchases || []).length === 0 && <div className="wa-hint">Ninguna con este celular</div>}
            {(thread.purchases || []).map((p, i) => (
              <div key={`${p.sale_id}-${i}`}>
                {p.product_name}{p.color_name ? ` ${p.color_name}` : ""} <span className="wa-hint">· {String(p.sale_date || "").slice(0, 10)}</span>
              </div>
            ))}
          </div>
          {thread.aiCost && Number(thread.aiCost.replies) > 0 && (
            <div>
              <div className="k">Costo de la IA en este chat</div>
              <div>
                {thread.aiCost.replies} respuesta{Number(thread.aiCost.replies) === 1 ? "" : "s"}
                {usd(thread.aiCost.cost_usd) ? ` · ${usd(thread.aiCost.cost_usd)}` : ""}
              </div>
              <div className="wa-hint">
                {Number(thread.aiCost.input_tokens).toLocaleString("es-GT")} tokens de entrada ·{" "}
                {Number(thread.aiCost.output_tokens).toLocaleString("es-GT")} de salida
                {thread.aiCost.cost_usd === null ? " · sin precio configurado" : ""}
              </div>
            </div>
          )}
          <div>
            <div className="k">Garantía</div>
            {(thread.warranties || []).length === 0 && <div className="wa-hint">—</div>}
            {(thread.warranties || []).map((w) => (
              <div key={w.id}>
                {w.status === "ACTIVA" ? `Activa hasta ${w.ends_on}` : w.status === "PENDIENTE_FACTURA" ? "Esperando factura" : "Anulada"}
                <span className="wa-hint"> · {w.invoice_label || `venta ${w.sale_number}`}</span>
              </div>
            ))}
          </div>
          <div>
            <button type="button" className="wa-link danger" onClick={toggleBlocked}>{blocked ? "Desbloquear contacto" : "Bloquear contacto"}</button>
          </div>
          </div>
        </aside>
      )}

      <Modal isOpen={managing} toggle={() => setManaging(false)} size="lg" scrollable>
        <ModalBody className="wa-center">
          <div className="wa-side-head">
            <div className="t">Respuestas rápidas</div>
            <button type="button" className="wa-btn sm" onClick={() => setManaging(false)}>Cerrar</button>
          </div>
          <p className="wa-help">Las ven todos los asesores. También están en Configuración.</p>
          <WaQuickReplies onChanged={setReplies} />
        </ModalBody>
      </Modal>
    </div>
  );

  // En pantalla completa se dibuja fuera del menú y la barra del sistema, para usar todo el ancho.
  return full ? createPortal(<div className="wa-center wa-full">{chat}</div>, document.body) : chat;
}

export default WaConversationsTab;
