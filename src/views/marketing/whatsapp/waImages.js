/** Peso máximo de una foto al subirla: el servidor web rechaza archivos de más de 1 MB. */
export const MAX_UPLOAD = 900 * 1024;
/**
 * WhatsApp solo acepta JPG y PNG. Lo que ya cumple y pesa poco va tal cual; lo demás (WEBP, PNG o fotos pesadas) se
 * convierte a JPG en el navegador, bajando calidad y tamaño hasta que quepa en MAX_UPLOAD.
 */
export const prepareImage = async (file) => {
  const ok = file.type === "image/jpeg" || file.type === "image/png";
  if (ok && file.size <= MAX_UPLOAD) return file;
  const bitmap = await createImageBitmap(file);
  let blob = null;
  for (const [side, quality] of [[2000, 0.88], [2000, 0.78], [1600, 0.78], [1600, 0.66], [1280, 0.66], [1024, 0.6]]) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MAX_UPLOAD) break;
  }
  if (!blob) throw new Error("No se pudo preparar la foto.");
  return new File([blob], "foto.jpg", { type: "image/jpeg" });
};
