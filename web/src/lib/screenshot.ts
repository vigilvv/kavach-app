/** Long side cap: plenty for chat text, and keeps upload size and image-model cost down. */
export const MAX_SIDE = 2000;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // matches the server limit
const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];

export interface Screenshot {
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

export type ScreenshotError = "type" | "read";

export const isAcceptedType = (type: string) => ACCEPTED.includes(type) || type === "image/heic" || type === "image/heif" || type === "";

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Decode, downscale and re-encode the image in the browser. Re-encoding also
 * drops metadata such as GPS location from phone photos. Falls back to PNG/JPEG
 * where WebP encoding isn't supported (canvas then returns PNG).
 */
export async function prepareScreenshot(file: File): Promise<Screenshot | ScreenshotError> {
  if (!isAcceptedType(file.type)) return "type";
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return "read"; // e.g. HEIC on browsers that can't decode it
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "read";
  ctx.fillStyle = "#fff"; // transparent PNGs become white, not black, in JPEG
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  let blob = await canvasToBlob(canvas, "image/webp", 0.9);
  if (blob && blob.size > MAX_UPLOAD_BYTES) blob = await canvasToBlob(canvas, "image/jpeg", 0.8);
  if (!blob || blob.size > MAX_UPLOAD_BYTES) return "read";
  return { blob, url: URL.createObjectURL(blob), width, height };
}
