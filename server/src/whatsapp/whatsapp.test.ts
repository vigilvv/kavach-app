import crypto from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { MockThinker } from "../analysis/mockThinker.js";
import type { CheckResult } from "../analysis/pipeline.js";
import { createApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { MockDecisionProvider } from "../llm/decision/mock.js";
import { CONTENT } from "../scams/content.js";
import { memoryStores } from "../testing/memory.js";
import { MockVoiceProvider } from "../voice/providers/mock.js";
import { VoiceRouter } from "../voice/router.js";
import { GraphWhatsAppClient, validSignature, type WhatsAppClient, WhatsAppError } from "./client.js";
import { guessLanguage } from "./format.js";
import type { WhatsAppBot } from "./router.js";

const SECRET = "app-secret-for-tests";
const VERIFY = "verify-me";
const USER = "919800000001";
const keys = { MOCK_PROVIDERS: "true", WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_ACCESS_TOKEN: "tok", WHATSAPP_APP_SECRET: SECRET, WHATSAPP_VERIFY_TOKEN: VERIFY };

class FakeWhatsApp implements WhatsAppClient {
  sent: Array<{ to: string; body: string }> = [];
  voices: Array<{ to: string; ogg: Buffer }> = [];
  typing: string[] = [];
  /** media id → bytes; a missing id fails like an expired media URL. */
  media = new Map<string, Buffer>([
    ["note-story", Buffer.alloc(5_000, 1)], // the mock speech-to-text hears a Hindi "digital arrest" story
    ["note-silent", Buffer.alloc(100)], // too short: heard as silence
    ["shot-png", Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)])],
    ["shot-fake", Buffer.from("not really an image")],
  ]);
  async sendText(to: string, body: string) {
    this.sent.push({ to, body });
  }
  async sendVoice(to: string, ogg: Buffer) {
    this.voices.push({ to, ogg });
  }
  async downloadMedia(id: string) {
    const data = this.media.get(id);
    if (!data) throw new WhatsAppError(404, null);
    return { data, mimeType: "audio/ogg; codecs=opus" };
  }
  async markReadTyping(id: string) {
    this.typing.push(id);
  }
}

/** Reads a Hindi SMS off any screenshot (to test the reply language). */
class HindiScreenshotThinker extends MockThinker {
  override async understand(...args: Parameters<MockThinker["understand"]>) {
    const u = await super.understand(...args);
    return args[2] ? { ...u, screenshotText: "प्रिय ग्राहक, आपका SBI खाता आज रात बंद हो जाएगा। KYC अपडेट करें और OTP बताएं।" } : u;
  }
}

function setup(extra: Record<string, string> = {}, thinker: MockThinker = new MockThinker()) {
  const wa = new FakeWhatsApp();
  const checks: CheckResult[] = [];
  let bot!: WhatsAppBot;
  const app = createApp(loadEnv({ ...keys, ...extra }), {
    ...memoryStores(),
    voice: new VoiceRouter({ providers: [new MockVoiceProvider()] }),
    pipeline: { thinker, judges: [new MockDecisionProvider("a"), new MockDecisionProvider("b")], threshold: 0.85 },
    whatsapp: wa,
    toVoiceNote: async (a) => Buffer.concat([Buffer.from("OggS"), a]),
    onWhatsAppBot: (b) => (bot = b),
    onCheck: (r) => checks.push(r),
  });
  let n = 0;
  const send = async (msg: object, from = USER) => {
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ changes: [{ field: "messages", value: { messages: [{ from, id: `wamid.${++n}`, timestamp: "1", ...msg }] } }] }],
    });
    const sig = `sha256=${crypto.createHmac("sha256", SECRET).update(body).digest("hex")}`;
    const res = await request(app).post("/api/whatsapp/webhook").set("Content-Type", "application/json").set("X-Hub-Signature-256", sig).send(body);
    await bot.idle();
    return res;
  };
  const text = (body: string, from?: string) => send({ type: "text", text: { body } }, from);
  return { app, wa, checks, send, text };
}

describe("WhatsApp webhook verification", () => {
  it("echoes the challenge for the right verify token only", async () => {
    const { app } = setup();
    const ok = await request(app).get("/api/whatsapp/webhook").query({ "hub.mode": "subscribe", "hub.verify_token": VERIFY, "hub.challenge": "1158201444" });
    expect(ok.status).toBe(200);
    expect(ok.text).toBe("1158201444");
    const bad = await request(app).get("/api/whatsapp/webhook").query({ "hub.mode": "subscribe", "hub.verify_token": "nope", "hub.challenge": "1" });
    expect(bad.status).toBe(403);
  });

  it("says 'key not set' when the WhatsApp keys are missing, and the app still runs", async () => {
    const app = createApp(loadEnv({ MOCK_PROVIDERS: "true" }), memoryStores());
    const res = await request(app).get("/api/whatsapp/webhook").query({ "hub.mode": "subscribe" });
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("key not set");
    expect((await request(app).get("/api/status")).status).toBe(200);
  });

  it("rejects a POST with a missing or wrong signature and answers nothing", async () => {
    const { app, wa } = setup();
    const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: USER, id: "x", type: "text", text: { body: "Your KYC is pending, share the OTP now" } }] } }] }] });
    expect((await request(app).post("/api/whatsapp/webhook").set("Content-Type", "application/json").send(body)).status).toBe(401);
    const wrong = `sha256=${crypto.createHmac("sha256", "other").update(body).digest("hex")}`;
    expect((await request(app).post("/api/whatsapp/webhook").set("Content-Type", "application/json").set("X-Hub-Signature-256", wrong).send(body)).status).toBe(401);
    expect(wa.sent).toHaveLength(0);
  });

  it("validSignature matches Meta's sha256=<hex HMAC> format", () => {
    const raw = Buffer.from('{"a":1}');
    const h = `sha256=${crypto.createHmac("sha256", "s").update(raw).digest("hex")}`;
    expect(validSignature(raw, h, "s")).toBe(true);
    expect(validSignature(raw, h, "t")).toBe(false);
    expect(validSignature(raw, "sha256=abc", "s")).toBe(false);
    expect(validSignature(raw, undefined, "s")).toBe(false);
  });
});

describe("WhatsApp messages", () => {
  it("text in → check → verdict card back as one message, typing shown first", async () => {
    const { wa, checks, text } = setup();
    const res = await text("Bank message: your KYC is pending and the account will be blocked, share the OTP now");
    expect(res.status).toBe(200);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ verdict: "scam", scamType: "otp_kyc" });
    expect(wa.typing).toEqual(["wamid.1"]);
    expect(wa.sent).toHaveLength(1);
    const { to, body } = wa.sent[0]!;
    expect(to).toBe(USER);
    expect(body).toContain(`🔴 *${CONTENT.en.verdicts.scam}*`);
    expect(body).toContain(`*${CONTENT.en.whatsapp.redFlags}*`);
    expect(body).toContain(`*${CONTENT.en.whatsapp.steps}*`);
    expect(body).toContain(CONTENT.en.whatsapp.footer);
  });

  it("replies in the script's language (Hindi text → Hindi card)", async () => {
    const { wa, checks, text } = setup();
    await text("मुझे CBI से कॉल आया, बोले video call पर रहो वरना arrest होगा");
    expect(checks[0]!.reply.card.lang).toBe("hi");
    expect(wa.sent[0]!.body).toContain(CONTENT.hi.whatsapp.redFlags);
  });

  it("a greeting gets the welcome, with no AI check", async () => {
    const { wa, checks, text } = setup();
    await text("hi");
    await text("नमस्ते");
    expect(checks).toHaveLength(0);
    expect(wa.sent.map((s) => s.body)).toEqual([CONTENT.en.whatsapp.welcome, CONTENT.hi.whatsapp.welcome]);
  });

  const voiceNote = (id: string) => ({ type: "audio", audio: { id, mime_type: "audio/ogg; codecs=opus", voice: true } });

  it("a voice note is heard, checked, and answered with the card plus a voice note in the language spoken", async () => {
    const { wa, checks, send } = setup();
    await send(voiceNote("note-story"));
    expect(checks).toHaveLength(1);
    expect(checks[0]!.verdict).toBe("scam");
    expect(checks[0]!.reply.card.lang).toBe("hi");
    expect(checks[0]!.reply.spoken.lang).toBe("hi");
    expect(wa.sent).toHaveLength(1);
    expect(wa.sent[0]!.body.startsWith(`🎙️ *${CONTENT.hi.whatsapp.youSaid}:* _मुझे एक कॉल आया`)).toBe(true);
    expect(wa.sent[0]!.body).toContain(CONTENT.hi.whatsapp.footer);
    expect(wa.voices).toHaveLength(1);
    expect(wa.voices[0]!.to).toBe(USER);
    expect(wa.voices[0]!.ogg.subarray(0, 4).toString()).toBe("OggS");
  });

  it("a typed message gets no voice note back", async () => {
    const { wa, text } = setup();
    await text("Your electricity will be cut tonight, call this number");
    expect(wa.sent).toHaveLength(1);
    expect(wa.voices).toHaveLength(0);
  });

  it("a silent voice note gets 'couldn't hear', with no check", async () => {
    const { wa, checks, send } = setup();
    await send(voiceNote("note-silent"));
    expect(checks).toHaveLength(0);
    expect(wa.sent[0]!.body).toBe(CONTENT.en.whatsapp.notHeard);
  });

  it("a voice note that can't be fetched gets 'try again or type'", async () => {
    const { wa, checks, send } = setup();
    await send(voiceNote("expired"));
    expect(checks).toHaveLength(0);
    expect(wa.sent[0]!.body).toBe(CONTENT.en.whatsapp.voiceDown);
  });

  it("if the voice reply fails, the card still arrives", async () => {
    const { wa, checks, send } = setup();
    wa.sendVoice = async () => {
      throw new WhatsAppError(400, 131053);
    };
    await send(voiceNote("note-story"));
    expect(checks).toHaveLength(1);
    expect(wa.sent).toHaveLength(1);
  });

  it("the daily limit also covers voice notes, before speech-to-text", async () => {
    const { wa, checks, send } = setup({ RATE_LIMIT_WHATSAPP_PER_DAY: "1" });
    await send(voiceNote("note-story"));
    await send(voiceNote("note-story"));
    expect(checks).toHaveLength(1);
    expect(wa.sent.at(-1)!.body).toBe(CONTENT.hi.whatsapp.limit);
  });

  const image = (id: string, caption?: string) => ({ type: "image", image: { id, mime_type: "image/png", ...(caption ? { caption } : {}) } });

  it("a screenshot on its own is checked at once (no words needed)", async () => {
    const { wa, checks, send } = setup();
    await send(image("shot-png"));
    expect(checks).toHaveLength(1);
    expect(checks[0]!.status).toBe("ok");
    expect(checks[0]!.transcript.screenshotText).toContain("KYC");
    expect(checks[0]!.transcript.native.startsWith("[Screenshot] ")).toBe(true);
    expect(wa.sent).toHaveLength(1);
    expect(wa.sent[0]!.body).toContain(CONTENT.en.whatsapp.footer);
    expect(wa.voices).toHaveLength(0); // no voice in → no voice note out
  });

  it("a screenshot's caption is used as the person's words", async () => {
    const { checks, send } = setup();
    await send(image("shot-png", "यह मैसेज आया है, क्या यह सही है?"));
    expect(checks[0]!.transcript.native).toBe("यह मैसेज आया है, क्या यह सही है?\n[Screenshot] " + checks[0]!.transcript.screenshotText);
    expect(checks[0]!.reply.card.lang).toBe("hi");
  });

  it("with no caption and no earlier message, the reply follows the screenshot's language", async () => {
    const { checks, send } = setup({}, new HindiScreenshotThinker());
    await send(image("shot-png"));
    expect(checks[0]!.reply.card.lang).toBe("hi");
    expect(checks[0]!.reply.spoken.lang).toBe("hi");
  });

  it("after a message in Kannada, a screenshot is answered in Kannada", async () => {
    const { checks, send, text } = setup({}, new HindiScreenshotThinker());
    await text("ನಮಸ್ಕಾರ");
    await send(image("shot-png"));
    expect(checks[0]!.reply.card.lang).toBe("kn");
  });

  it("a file that isn't a real image, or can't be fetched, gets 'couldn't open'", async () => {
    const { wa, checks, send } = setup();
    await send(image("shot-fake"));
    await send(image("expired"));
    expect(checks).toHaveLength(0);
    expect(wa.sent.map((m) => m.body)).toEqual([CONTENT.en.whatsapp.imageFailed, CONTENT.en.whatsapp.imageFailed]);
  });

  it("stickers, videos and documents get the 'text, voice note or screenshot' line", async () => {
    const { wa, checks, send } = setup();
    await send({ type: "sticker", sticker: { id: "s1", mime_type: "image/webp" } });
    expect(checks).toHaveLength(0);
    expect(wa.sent[0]!.body).toBe(CONTENT.en.whatsapp.textOnly);
  });

  it("answers each message id once (Meta retries)", async () => {
    const { app, wa, checks } = setup();
    const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: USER, id: "wamid.same", type: "text", text: { body: "Your parcel is held at customs, pay the courier fee" } }] } }] }] });
    const sig = `sha256=${crypto.createHmac("sha256", SECRET).update(body).digest("hex")}`;
    for (let i = 0; i < 2; i++) await request(app).post("/api/whatsapp/webhook").set("Content-Type", "application/json").set("X-Hub-Signature-256", sig).send(body);
    await new Promise((r) => setTimeout(r, 20));
    expect(checks).toHaveLength(1);
    expect(wa.sent).toHaveLength(1);
  });

  it("ignores delivery status updates", async () => {
    const { app, wa } = setup();
    const body = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: "wamid.9", status: "delivered", recipient_id: USER }] } }] }] });
    const sig = `sha256=${crypto.createHmac("sha256", SECRET).update(body).digest("hex")}`;
    expect((await request(app).post("/api/whatsapp/webhook").set("Content-Type", "application/json").set("X-Hub-Signature-256", sig).send(body)).status).toBe(200);
    expect(wa.sent).toHaveLength(0);
  });

  it("a follow-up answer is checked together with the earlier story", async () => {
    const { wa, checks, text } = setup();
    await text("someone called me yesterday");
    expect(checks[0]!.followUpQuestion).toBeTruthy();
    expect(wa.sent[0]!.body).toContain(`❓ *${checks[0]!.followUpQuestion}*`);
    await text("yes, the OTP");
    expect(checks[1]!.transcript.native).toBe("someone called me yesterday\nyes, the OTP");
    expect(checks[1]!.verdict).toBe("scam");
  });

  it("rate limit per number per day", async () => {
    const { wa, checks, text } = setup({ RATE_LIMIT_WHATSAPP_PER_DAY: "1" });
    await text("Your electricity will be cut tonight, call this number");
    await text("You won a KBC lottery prize, pay the tax to claim it");
    expect(checks).toHaveLength(1);
    expect(wa.sent[1]!.body).toBe(CONTENT.en.whatsapp.limit);
    await text("You won a KBC lottery prize, pay the tax to claim it", "919800000002"); // another number still works
    expect(checks).toHaveLength(2);
  });

  it("with an allowlist, other numbers are ignored", async () => {
    const { wa, checks, text } = setup({ WHATSAPP_ALLOWED_NUMBERS: `+${USER}, 919811111111` });
    await text("Your electricity will be cut tonight, call this number", "919822222222");
    expect(checks).toHaveLength(0);
    expect(wa.sent).toHaveLength(0);
    await text("Your electricity will be cut tonight, call this number");
    expect(checks).toHaveLength(1);
  });
});

describe("guessLanguage", () => {
  it.each([
    ["Sir your KYC is pending", "en"],
    ["bhai mera account block ho jayega kya", "en"],
    ["मेरा अकाउंट बंद हो जाएगा", "hi"],
    ["माझे खाते बंद होणार आहे", "mr"],
    ["আমার অ্যাকাউন্ট বন্ধ হয়ে যাবে", "bn"],
    ["মোৰ একাউণ্ট বন্ধ হৈ যাব", "as"],
    ["என் கணக்கு முடக்கப்படும்", "ta"],
    ["నా ఖాతా బ్లాక్ అవుతుంది", "te"],
    ["ನನ್ನ ಖಾತೆ ಬ್ಲಾಕ್ ಆಗುತ್ತದೆ", "kn"],
    ["എന്റെ അക്കൗണ്ട് ബ്ലോക്ക് ആകും", "ml"],
    ["મારું ખાતું બંધ થઈ જશે", "gu"],
    ["ਮੇਰਾ ਖਾਤਾ ਬੰਦ ਹੋ ਜਾਵੇਗਾ", "pa"],
    ["ମୋ ଖାତା ବନ୍ଦ ହୋଇଯିବ", "or"],
    ["میرا اکاؤنٹ بند ہو جائے گا", "ur"],
    ["SBI alert: आपका KYC pending है, link पर click करें", "hi"],
  ])("%s → %s", (t, lang) => expect(guessLanguage(t)).toBe(lang));
});

describe("GraphWhatsAppClient", () => {
  it("posts Meta's text and read+typing bodies", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ messages: [{ id: "wamid.x" }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const c = new GraphWhatsAppClient("555", "tok", fake);
    await c.sendText(USER, "hello");
    await c.markReadTyping("wamid.1");
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v23.0/555/messages");
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ messaging_product: "whatsapp", recipient_type: "individual", to: USER, type: "text", text: { preview_url: false, body: "hello" } });
    expect(JSON.parse(calls[1]!.init.body as string)).toEqual({ messaging_product: "whatsapp", status: "read", message_id: "wamid.1", typing_indicator: { type: "text" } });
  });

  it("uploads a voice note and sends it as a voice message", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(url.endsWith("/media") ? { id: "media-9" } : { messages: [{ id: "wamid.x" }] }), { status: 200 });
    }) as unknown as typeof fetch;
    await new GraphWhatsAppClient("555", "tok", fake).sendVoice(USER, Buffer.from("OggS..."));
    expect(calls[0]!.url).toBe("https://graph.facebook.com/v23.0/555/media");
    const form = calls[0]!.init.body as FormData;
    expect(form.get("messaging_product")).toBe("whatsapp");
    expect(form.get("type")).toBe("audio/ogg");
    expect((form.get("file") as Blob).type).toBe("audio/ogg");
    expect(JSON.parse(calls[1]!.init.body as string)).toEqual({ messaging_product: "whatsapp", recipient_type: "individual", to: USER, type: "audio", audio: { id: "media-9", voice: true } });
  });

  it("downloads media in two steps, with the token both times", async () => {
    const calls: Array<{ url: string; auth: string }> = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, auth: (init.headers as Record<string, string>).Authorization! });
      if (url.includes("graph.facebook.com")) return new Response(JSON.stringify({ url: "https://lookaside.fbsbx.com/x", mime_type: "audio/ogg; codecs=opus", file_size: 3 }), { status: 200 });
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    }) as unknown as typeof fetch;
    const got = await new GraphWhatsAppClient("555", "tok", fake).downloadMedia("m1", 1000);
    expect(calls.map((c) => c.url)).toEqual(["https://graph.facebook.com/v23.0/m1", "https://lookaside.fbsbx.com/x"]);
    expect(calls.every((c) => c.auth === "Bearer tok")).toBe(true);
    expect([...got.data]).toEqual([1, 2, 3]);
    expect(got.mimeType).toBe("audio/ogg; codecs=opus");
    await expect(new GraphWhatsAppClient("555", "tok", fake).downloadMedia("m1", 2)).rejects.toThrow("413");
  });

  it("throws with Meta's error code only", async () => {
    const fake = (async () => new Response(JSON.stringify({ error: { code: 131030, message: "Recipient 9198... not in allowed list" } }), { status: 400 })) as unknown as typeof fetch;
    await expect(new GraphWhatsAppClient("555", "tok", fake).sendText(USER, "x")).rejects.toThrow("WhatsApp API error 400 (#131030)");
  });
});
