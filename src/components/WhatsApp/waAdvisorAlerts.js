/**
 * Aviso de «cliente espera asesor» y de mensajes nuevos con el bot apagado (Marketing > WhatsApp).
 * Solo suena en el navegador de quien lo activa con el botón 🔔 de esa pantalla: la preferencia se guarda
 * por usuario en este navegador, así que al resto del sistema no le aparece nada.
 */

export const WA_ALERTS_EVENT = "wa-advisor-alerts-changed";

const userKey = () => {
  try {
    const user = JSON.parse(localStorage.getItem("user") || "null");
    return String(user?.id || user?.username || user?.email || "anon");
  } catch (_e) {
    return "anon";
  }
};

const storageKey = () => `wa_advisor_alerts:${userKey()}`;

export const isWaAlertsOn = () => {
  try {
    return localStorage.getItem(storageKey()) === "1";
  } catch (_e) {
    return false;
  }
};

let audioCtx = null;

const getAudio = () => {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
};

/** Desbloquea el audio: los navegadores solo dejan sonar después de un clic o una tecla del usuario. */
export const unlockWaAudio = () => {
  getAudio();
};

/** Un «pop-pop» corto y suave, del estilo de un mensaje nuevo en WhatsApp (dibujado aquí, no es su archivo). */
export const playWaPop = () => {
  const ctx = getAudio();
  if (!ctx) return;
  const blip = (start, from, to) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + 0.07);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.15);
  };
  const now = ctx.currentTime + 0.02;
  blip(now, 620, 900);
  blip(now + 0.13, 880, 1250);
};

/** Activa o apaga el aviso. Al activar (es un clic) pide el permiso de notificaciones y suena una vez de prueba. */
export const setWaAlertsOn = async (on) => {
  try {
    localStorage.setItem(storageKey(), on ? "1" : "0");
  } catch (_e) {
    // Sin localStorage el aviso queda apagado.
  }
  if (on) {
    unlockWaAudio();
    playWaPop();
    if ("Notification" in window && Notification.permission === "default") {
      try {
        await Notification.requestPermission();
      } catch (_e) {
        // Algunos navegadores no devuelven promesa; el permiso se queda como esté.
      }
    }
  }
  window.dispatchEvent(new Event(WA_ALERTS_EVENT));
};
