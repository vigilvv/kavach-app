import crypto from "node:crypto";

/** Graph API version used for every call (the hello_world test on 12 Dec 2026 used v23.0). */
export const GRAPH_VERSION = "v23.0";

/** What the bot needs from WhatsApp: send a reply, show "typing…" while the check runs, fetch and send voice notes. */
export interface WhatsAppClient {
  sendText(to: string, body: string): Promise<void>;
  /** A voice note: OGG/Opus mono (Meta shows the play button only up to 512 KB). */
  sendVoice(to: string, ogg: Buffer): Promise<void>;
  /** Downloads an incoming media file (voice note) by its webhook media id. Kept in memory only. */
  downloadMedia(mediaId: string, maxBytes: number): Promise<{ data: Buffer; mimeType: string }>;
  /** Marks the message read and shows the typing indicator (Meta drops it after 25 s or on reply). */
  markReadTyping(messageId: string): Promise<void>;
}

export class WhatsAppError extends Error {
  constructor(
    readonly status: number,
    readonly code: number | null,
  ) {
    super(`WhatsApp API error ${status}${code ? ` (#${code})` : ""}`);
  }
}

/** Meta's text limit is 4096 characters. */
export const MAX_TEXT = 4096;

export class GraphWhatsAppClient implements WhatsAppClient {
  constructor(
    private readonly phoneNumberId: string,
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call(url: string, init: RequestInit, timeoutMs = 10_000): Promise<Response> {
    const res = await this.fetchImpl(url, { ...init, headers: { Authorization: `Bearer ${this.token}`, ...init.headers }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      // Only the numeric code: Meta's message text can echo the recipient's number.
      const code = await res
        .json()
        .then((j) => (j as { error?: { code?: number } }).error?.code ?? null)
        .catch(() => null);
      throw new WhatsAppError(res.status, code);
    }
    return res;
  }

  private async post(body: object) {
    await this.call(`https://graph.facebook.com/${GRAPH_VERSION}/${this.phoneNumberId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
    });
  }

  sendText(to: string, body: string) {
    return this.post({ recipient_type: "individual", to, type: "text", text: { preview_url: false, body: body.slice(0, MAX_TEXT) } });
  }

  markReadTyping(messageId: string) {
    return this.post({ status: "read", message_id: messageId, typing_indicator: { type: "text" } });
  }

  async sendVoice(to: string, ogg: Buffer) {
    const form = new FormData();
    form.set("messaging_product", "whatsapp");
    form.set("type", "audio/ogg");
    form.set("file", new Blob([new Uint8Array(ogg)], { type: "audio/ogg" }), "kavach.ogg");
    const res = await this.call(`https://graph.facebook.com/${GRAPH_VERSION}/${this.phoneNumberId}/media`, { method: "POST", body: form }, 20_000);
    const { id } = (await res.json()) as { id?: string };
    if (!id) throw new WhatsAppError(502, null);
    await this.post({ recipient_type: "individual", to, type: "audio", audio: { id, voice: true } });
  }

  async downloadMedia(mediaId: string, maxBytes: number) {
    // Step 1: the media id gives a short-lived (5 min) URL; step 2: fetch it, again with the token.
    const meta = (await (await this.call(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(mediaId)}`, {})).json()) as { url?: string; mime_type?: string; file_size?: number };
    if (!meta.url || (meta.file_size ?? 0) > maxBytes) throw new WhatsAppError(413, null);
    const res = await this.call(meta.url, {}, 20_000);
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > maxBytes) throw new WhatsAppError(413, null);
    return { data, mimeType: meta.mime_type ?? res.headers.get("content-type") ?? "audio/ogg" };
  }
}

/** Meta signs each webhook POST: `X-Hub-Signature-256: sha256=<HMAC-SHA256 of the raw body, app secret>`. */
export function validSignature(raw: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const given = Buffer.from(header.slice(7), "hex");
  const expected = crypto.createHmac("sha256", appSecret).update(raw).digest();
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}
