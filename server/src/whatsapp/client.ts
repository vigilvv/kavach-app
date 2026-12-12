import crypto from "node:crypto";

/** Graph API version used for every call (the hello_world test on 12 Dec 2026 used v23.0). */
export const GRAPH_VERSION = "v23.0";

/** What the bot needs from WhatsApp: send a reply, show "typing…" while the check runs. */
export interface WhatsAppClient {
  sendText(to: string, body: string): Promise<void>;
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

  private async post(body: object) {
    const res = await this.fetchImpl(`https://graph.facebook.com/${GRAPH_VERSION}/${this.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Only the numeric code: Meta's message text can echo the recipient's number.
      const code = await res
        .json()
        .then((j) => (j as { error?: { code?: number } }).error?.code ?? null)
        .catch(() => null);
      throw new WhatsAppError(res.status, code);
    }
  }

  sendText(to: string, body: string) {
    return this.post({ recipient_type: "individual", to, type: "text", text: { preview_url: false, body: body.slice(0, MAX_TEXT) } });
  }

  markReadTyping(messageId: string) {
    return this.post({ status: "read", message_id: messageId, typing_indicator: { type: "text" } });
  }
}

/** Meta signs each webhook POST: `X-Hub-Signature-256: sha256=<HMAC-SHA256 of the raw body, app secret>`. */
export function validSignature(raw: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const given = Buffer.from(header.slice(7), "hex");
  const expected = crypto.createHmac("sha256", appSecret).update(raw).digest();
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}
