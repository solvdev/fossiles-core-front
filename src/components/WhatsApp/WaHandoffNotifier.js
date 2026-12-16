import { useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { getWaAdvisorQueue } from "services/whatsappService";
import { hasPermission } from "utils/permissionHelper";
import { showInfo } from "utils/notificationHelper";
import { WA_ALERTS_EVENT, isWaAlertsOn, playWaPop, unlockWaAudio } from "./waAdvisorAlerts";

const POLL_MS = 15000;
const WA_ROUTE = "/admin/whatsapp";

/** ¿La persona está viendo ahora mismo Marketing > WhatsApp? */
const isViewingWa = () => !document.hidden && window.location.href.includes(WA_ROUTE);

/** Aviso de «espera asesor». */
const advisorNotice = (item) => {
  const who = item.name || item.phone || "Un cliente";
  const text = `${who} espera asesor`;
  return {
    title: "Cliente espera asesor",
    text,
    body: item.last_text ? `${who}: ${String(item.last_text).slice(0, 120)}` : text,
    tag: `wa-advisor-${item.contact_id}`,
  };
};

/** Aviso de mensajes nuevos que el bot no va a contestar; el primero es el más reciente. */
const messageNotice = (messages) => {
  const last = messages[0];
  const who = last.name || last.phone || "Un cliente";
  const others = new Set(messages.map((m) => m.contact_id)).size - 1;
  const content = last.last_text || (last.msg_type === "IMAGE" ? "📷 Foto" : "");
  return {
    title: "Mensaje nuevo de WhatsApp",
    text: others > 0 ? `${who} y ${others} más escribieron` : `${who} escribió`,
    body: content ? `${who}: ${String(content).slice(0, 120)}` : `${who} escribió`,
    tag: `wa-message-${last.contact_id}`,
  };
};

/** Copia del favicon con un punto rojo; si algo falla se deja el original. */
const setFaviconDot = (on, original) => {
  const link = document.querySelector("link[rel~='icon']");
  if (!link || !original) return;
  if (!on) {
    link.href = original;
    return;
  }
  const img = new Image();
  img.onload = () => {
    try {
      const size = 64;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, size, size);
      ctx.beginPath();
      ctx.arc(size - 14, 14, 13, 0, 2 * Math.PI);
      ctx.fillStyle = "#25d366";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      link.href = canvas.toDataURL("image/png");
    } catch (_e) {
      // Favicon de otro dominio: el canvas queda bloqueado y no se marca.
    }
  };
  img.src = original;
};

/**
 * Aviso global de «cliente espera asesor» y de mensajes nuevos que el bot no contesta (apagado en general, en esa
 * red o en ese chat). No pinta nada: suena, marca el título y el favicon del tab y manda una notificación del navegador. Solo corre para quien lo activó en Marketing > WhatsApp
 * y tiene el permiso de ver ese módulo.
 */
function WaHandoffNotifier() {
  const navigate = useNavigate();
  const seen = useRef(null); // contactId -> last_inbound_at; null = aún sin línea base
  const lastMessageId = useRef(null); // hasta qué mensaje ya se avisó; null = aún sin línea base
  const unread = useRef(new Set()); // contactos con mensaje nuevo desde la última vez que vio la pantalla
  const baseTitle = useRef(document.title);
  const baseIcon = useRef(document.querySelector("link[rel~='icon']")?.href || null);
  const blink = useRef(null);
  const count = useRef(0);

  const stopBlink = useCallback(() => {
    if (blink.current) {
      clearInterval(blink.current);
      blink.current = null;
    }
    document.title = count.current > 0 ? `(${count.current}) ${baseTitle.current}` : baseTitle.current;
  }, []);

  const alert = useCallback(
    ({ title, text, body, tag }, total) => {
      playWaPop();
      showInfo(`💬 ${text}`);
      if (document.hidden) {
        if (blink.current) clearInterval(blink.current);
        let flip = false;
        blink.current = setInterval(() => {
          flip = !flip;
          document.title = flip ? `💬 ${text}` : `(${total}) ${baseTitle.current}`;
        }, 1000);
      }
      if ("Notification" in window && Notification.permission === "granted") {
        try {
          const n = new Notification(title, { body, tag, renotify: true });
          n.onclick = () => {
            window.focus();
            navigate(WA_ROUTE, { state: { waTab: "conversations" } });
            n.close();
          };
        } catch (_e) {
          // Navegadores que solo permiten notificaciones desde un service worker: queda el sonido y el tab.
        }
      }
    },
    [navigate]
  );

  useEffect(() => {
    let timer = null;
    let stopped = false;
    let run = 0; // cada start() abre una vuelta nueva; las consultas de la vuelta anterior se descartan

    const reset = () => {
      seen.current = null;
      lastMessageId.current = null;
      unread.current.clear();
      count.current = 0;
      stopBlink();
      setFaviconDot(false, baseIcon.current);
    };

    const poll = async (mine) => {
      if (stopped || mine !== run || !isWaAlertsOn()) return;
      try {
        const data = await getWaAdvisorQueue();
        if (mine !== run) return;
        const items = data?.items || [];
        const messages = data?.messages || [];
        const since = lastMessageId.current;
        const freshMessages = since === null ? [] : messages.filter((m) => m.message_id > since);
        if (isViewingWa()) unread.current.clear();
        else freshMessages.forEach((m) => unread.current.add(m.contact_id));
        lastMessageId.current = Math.max(since || 0, data?.lastMessageId || 0, ...messages.map((m) => m.message_id));
        items.forEach((i) => unread.current.delete(i.contact_id)); // ya cuenta como «espera asesor»
        const total = (data?.count || 0) + unread.current.size;
        const previous = seen.current;
        const next = new Map(items.map((i) => [i.contact_id, i.last_inbound_at || ""]));
        const fresh = previous
          && items.find((i) => !previous.has(i.contact_id) || (i.last_inbound_at || "") > previous.get(i.contact_id));
        if (fresh) alert(advisorNotice(fresh), total);
        else if (freshMessages.length > 0) {
          // Con la pantalla de WhatsApp a la vista el mensaje ya aparece en el chat: basta el sonido.
          if (isViewingWa()) playWaPop();
          else alert(messageNotice(freshMessages), total);
        }
        seen.current = next;
        count.current = total;
        if (!blink.current) stopBlink();
        setFaviconDot(total > 0, baseIcon.current);
      } catch (e) {
        if (e.status === 401 || e.status === 403) {
          stopped = true;
          reset();
          return;
        }
      }
      if (!stopped && mine === run) timer = setTimeout(() => poll(mine), POLL_MS);
    };

    const start = async () => {
      run += 1;
      const mine = run;
      clearTimeout(timer);
      reset();
      if (!isWaAlertsOn()) return;
      const allowed = await hasPermission("MARKETING.WHATSAPP.VER").catch(() => false);
      if (!allowed || stopped || mine !== run) return;
      poll(mine);
    };

    const onVisible = () => {
      if (!document.hidden) stopBlink();
    };
    const onToggle = () => {
      stopped = false;
      start();
    };

    start();
    window.addEventListener(WA_ALERTS_EVENT, onToggle);
    document.addEventListener("visibilitychange", onVisible);
    // El audio se desbloquea con el primer clic o tecla de la sesión, solo si el aviso está activo.
    const unlock = () => {
      if (isWaAlertsOn()) unlockWaAudio();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener(WA_ALERTS_EVENT, onToggle);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      reset();
    };
  }, [alert, stopBlink]);

  return null;
}

export default WaHandoffNotifier;
