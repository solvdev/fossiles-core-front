import React, { useEffect, useRef, useState } from "react";

/** Emojis de uso común en ventas, por grupo. Cualquier otro se puede escribir con el teclado (Windows: tecla Win + punto). */
const GROUPS = [
  { name: "Caras", items: "😊 😀 😁 😂 🤣 😅 😉 😍 🥰 😘 😎 🤩 🤗 🤔 😌 🙂 🙃 😇 😋 😜 🥳 😮 😢 😭 😔 😬 🙄 😴 🤝 🙏".split(" ") },
  { name: "Manos", items: "👍 👌 👏 🙌 💪 ✌️ 🤞 👋 🫶 ☝️ 👉 👈 👇 👆 ✍️ 🤙".split(" ") },
  { name: "Ventas", items: "✅ ✔️ ❌ ⚠️ ❗ ❓ ⭐ ✨ 🔥 💯 🎉 🎁 🎀 🛍️ 🛒 💳 💵 💰 🧾 🏷️ 📦 🚚 🏠 📍 📞 📱 ✉️ 📸 🕐 📅 🔔 ⏳".split(" ") },
  { name: "Productos", items: "👜 👛 💼 🎒 👞 👟 👢 👔 👗 🧥 ⌚ 🕶️ 🧢 🪡 🧵 🤎 🖤 🤍 ❤️ 💙 💚 💛 🧡 💜".split(" ") },
];

/** Botón 😊 con una rejilla de emojis. onPick recibe el emoji elegido; la rejilla queda abierta para poner varios. */
function WaEmojiPicker({ onPick, disabled }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="wa-emoji" ref={boxRef}>
      <button type="button" className="wa-btn" onClick={() => setOpen((v) => !v)} disabled={disabled}
        aria-expanded={open} aria-label="Emojis" title="Emojis">
        😊
      </button>
      {open && (
        <div className="wa-emoji-pop" role="dialog" aria-label="Elegir emoji">
          {GROUPS.map((g) => (
            <div key={g.name}>
              <div className="wa-emoji-title">{g.name}</div>
              <div className="wa-emoji-grid">
                {g.items.map((e) => (
                  // mousedown sin perder el foco: el cursor sigue en la caja de texto
                  <button key={e} type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => onPick(e)}>
                    {e}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default WaEmojiPicker;
