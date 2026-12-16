/** Lo que acepta WhatsApp en una foto: JPG o PNG de hasta 5 MB. Más de 1600 px solo hace más lento el envío. */
const MAX_SIDE = 1600;
const KEEP_BELOW = 900 * 1024;

/** Deja la foto lista para WhatsApp: la reduce y la pasa a JPG si hace falta (las de celular pesan de más). */
export async function preparePhoto(file, maxSide = MAX_SIDE) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (e) {
    throw new Error(`«${file.name}» no se pudo leer. Si viene de un iPhone (HEIC), pásala antes a JPG.`);
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.type === "image/jpeg" && file.size <= KEEP_BELOW) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
  if (!blob) throw new Error(`No se pudo preparar «${file.name}».`);
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
}
