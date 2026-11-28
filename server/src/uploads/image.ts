/** One screenshot per check: PNG, JPEG or WebP, ≤ 5 MB, held in memory only (never stored). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

/**
 * Identify the real format from the file's first bytes. The browser-supplied
 * MIME type is not trusted: a renamed file or a disguised upload is rejected.
 */
export function detectImageType(buf: Buffer): ImageType | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export type ImageCheck = { ok: true; type: ImageType } | { ok: false; error: "too_large" | "unsupported_type" | "empty" };

export function checkImage(buf: Buffer): ImageCheck {
  if (buf.length === 0) return { ok: false, error: "empty" };
  if (buf.length > MAX_IMAGE_BYTES) return { ok: false, error: "too_large" };
  const type = detectImageType(buf);
  return type ? { ok: true, type } : { ok: false, error: "unsupported_type" };
}
