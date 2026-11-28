import { describe, expect, it } from "vitest";
import { checkImage, detectImageType, MAX_IMAGE_BYTES } from "./image.js";

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(32)]);

describe("screenshot validation", () => {
  it("recognises PNG, JPEG and WebP by their bytes", () => {
    expect(detectImageType(png)).toBe("image/png");
    expect(detectImageType(jpeg)).toBe("image/jpeg");
    expect(detectImageType(webp)).toBe("image/webp");
  });

  it("rejects other formats regardless of the claimed type", () => {
    expect(detectImageType(Buffer.from("GIF89a................"))).toBeNull();
    expect(detectImageType(Buffer.from("%PDF-1.7 ............."))).toBeNull(); // no PDFs for the hackathon
    expect(detectImageType(Buffer.from("<svg xmlns=...></svg>"))).toBeNull();
    expect(checkImage(Buffer.from("not an image at all"))).toEqual({ ok: false, error: "unsupported_type" });
  });

  it("enforces size limits", () => {
    expect(checkImage(Buffer.alloc(0))).toEqual({ ok: false, error: "empty" });
    expect(checkImage(Buffer.concat([png, Buffer.alloc(MAX_IMAGE_BYTES)]))).toEqual({ ok: false, error: "too_large" });
    expect(checkImage(png)).toEqual({ ok: true, type: "image/png" });
  });
});
