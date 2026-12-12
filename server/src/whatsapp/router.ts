import crypto from "node:crypto";
import express, { Router } from "express";
import { type CheckResult, type PipelineDeps, runCheck } from "../analysis/pipeline.js";
import type { Env } from "../config/env.js";
import type { LanguageCode } from "../config/languages.js";
import { istDayWindow, type RateLimitStore } from "../limits/rateLimit.js";
import type { ScreenshotInput } from "../analysis/claude.js";
import { MAX_AUDIO_BYTES, MIN_HEARD_CHARS } from "../routes/voice.js";
import { contentFor } from "../scams/content.js";
import { checkImage, MAX_IMAGE_BYTES } from "../uploads/image.js";
import { toVoiceNote } from "../voice/audio.js";
import type { VoiceRouter } from "../voice/router.js";
import { VoiceError } from "../voice/types.js";
import { GraphWhatsAppClient, validSignature, type WhatsAppClient, WhatsAppError } from "./client.js";
import { formatReply, guessLanguage } from "./format.js";

/** Below this many letters (and no follow-up pending) a text is a greeting: answer with the welcome, no AI call. */
export const MIN_STORY_LETTERS = 15;
const MAX_TEXT_IN = 2000;
/** How long an unanswered follow-up question keeps the earlier (redacted) story. */
const FOLLOW_UP_MS = 30 * 60_000;
const SEEN_MAX = 500;

export interface IncomingMessage {
  from?: string;
  id: string;
  type: string;
  text?: { body?: string };
  audio?: { id?: string; mime_type?: string; voice?: boolean };
  image?: { id?: string; mime_type?: string; caption?: string };
}

interface WebhookBody {
  object?: string;
  entry?: Array<{ changes?: Array<{ field?: string; value?: { messages?: IncomingMessage[] } }> }>;
}

export interface WhatsAppDeps {
  pipeline: PipelineDeps;
  limits: RateLimitStore;
  /** Voice notes: speech-to-text in, spoken reply out (same providers as the website). */
  voice: VoiceRouter;
  /** MP3 → OGG/Opus mono voice note. Default: ffmpeg. */
  toVoiceNote?: (audio: Buffer) => Promise<Buffer>;
  /** Keys the hash that stands in for phone numbers (rate limits, memory). */
  secret: string;
  /** Default: the Graph API client built from the env. */
  client?: WhatsAppClient;
  onResult?: (r: CheckResult) => void;
  now?: () => Date;
}

export interface WhatsAppBot {
  router: Router;
  /** Resolves when every message received so far has been answered (tests). */
  idle(): Promise<void>;
}

const lettersIn = (s: string) => s.replace(/[\s\p{P}\p{S}]/gu, "").length;

export function whatsappConfigured(env: Env) {
  return !!(env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_APP_SECRET && env.WHATSAPP_VERIFY_TOKEN);
}

/**
 * WhatsApp bot webhook (Meta Cloud API), mounted at /api/whatsapp:
 *   GET  /webhook  Meta's one-time verification (echo hub.challenge)
 *   POST /webhook  incoming messages, signed with the app secret
 * Meta gets 200 at once; the check runs afterwards and the verdict goes back as a WhatsApp message.
 * Phone numbers are never logged or stored: only a keyed hash, in memory and in the rate-limit table.
 */
export function createWhatsAppBot(env: Env, deps: WhatsAppDeps): WhatsAppBot {
  const router = Router();
  const pending = new Set<Promise<void>>();
  const idle = async () => {
    while (pending.size) await Promise.all([...pending]);
  };

  if (!whatsappConfigured(env)) {
    router.all("/webhook", (_req, res) => {
      res.status(503).json({ error: "key not set" });
    });
    return { router, idle };
  }

  const appSecret = env.WHATSAPP_APP_SECRET!;
  const client = deps.client ?? new GraphWhatsAppClient(env.WHATSAPP_PHONE_NUMBER_ID!, env.WHATSAPP_ACCESS_TOKEN!);
  const now = deps.now ?? (() => new Date());
  const encodeVoiceNote = deps.toVoiceNote ?? ((a: Buffer) => toVoiceNote(a));
  const allowed = env.WHATSAPP_ALLOWED_NUMBERS ? new Set(env.WHATSAPP_ALLOWED_NUMBERS.split(",").map((n) => n.replace(/\D/g, "")).filter(Boolean)) : null;
  const hashKey = crypto.createHash("sha256").update(`wa:${deps.secret}`).digest();
  const who = (from: string) => crypto.createHmac("sha256", hashKey).update(from).digest("base64url").slice(0, 22);

  const seen = new Set<string>(); // Meta retries: answer each message id once
  const memory = new Map<string, { lang: LanguageCode; context?: string; at: number }>();

  router.get("/webhook", (req, res) => {
    const q = req.query;
    if (q["hub.mode"] === "subscribe" && typeof q["hub.challenge"] === "string" && q["hub.verify_token"] === env.WHATSAPP_VERIFY_TOKEN) {
      res.type("text").send(q["hub.challenge"]);
      return;
    }
    res.sendStatus(403);
  });

  router.post("/webhook", express.raw({ type: () => true, limit: "3mb" }), (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!validSignature(raw, req.get("x-hub-signature-256"), appSecret)) {
      console.warn("[whatsapp] webhook with a bad or missing signature ignored");
      res.sendStatus(401);
      return;
    }
    let body: WebhookBody;
    try {
      body = JSON.parse(raw.toString("utf8")) as WebhookBody;
    } catch {
      res.sendStatus(400);
      return;
    }
    res.sendStatus(200);
    for (const entry of body.entry ?? [])
      for (const change of entry.changes ?? [])
        for (const msg of change.value?.messages ?? []) {
          const p = handle(msg)
            .catch((err: unknown) => console.warn("[whatsapp] message failed:", err instanceof WhatsAppError ? err.message : err instanceof Error ? err.message : err))
            .finally(() => pending.delete(p));
          pending.add(p);
        }
  });

  async function handle(msg: IncomingMessage) {
    if (!msg.from || !msg.id || seen.has(msg.id)) return;
    seen.add(msg.id);
    if (seen.size > SEEN_MAX) seen.delete(seen.values().next().value!);
    if (allowed && !allowed.has(msg.from)) {
      console.info("[whatsapp] message from a number not on WHATSAPP_ALLOWED_NUMBERS ignored");
      return;
    }

    const key = who(msg.from);
    const t = now().getTime();
    for (const [k, m] of memory) if (t - m.at > FOLLOW_UP_MS) memory.delete(k);
    const mem = memory.get(key);
    const reply = (text: string) => client.sendText(msg.from!, text);

    const typing = () => client.markReadTyping(msg.id).catch(() => {}); // nice to have only
    const overLimit = async () => {
      const limit = env.RATE_LIMIT_WHATSAPP_PER_DAY;
      if (limit <= 0) return false;
      const count = await deps.limits.hit(`whatsapp:${key}`, istDayWindow(now()).start).catch(() => 0); // store down: let it through
      return count > limit;
    };

    let text: string;
    let lang: LanguageCode;
    let voiceIn: { provider: string; latencyMs: number } | null = null;
    let screenshot: ScreenshotInput | undefined;
    let counted = false;

    if (msg.type === "audio" && msg.audio?.id) {
      // Voice note: the limit counts before any paid call (speech-to-text costs too).
      const before = mem?.lang ?? "en";
      if (await overLimit()) {
        await reply(contentFor(before).whatsapp.limit);
        return;
      }
      counted = true;
      await typing();
      let heard;
      try {
        const audio = await client.downloadMedia(msg.audio.id, MAX_AUDIO_BYTES); // memory only, never stored
        heard = await deps.voice.transcribe(audio.data, audio.mimeType);
      } catch (err) {
        console.warn("[whatsapp] voice note not transcribed:", err instanceof WhatsAppError || err instanceof VoiceError ? err.message : "error");
        await reply(contentFor(before).whatsapp.voiceDown);
        return;
      }
      text = heard.result.text.trim().slice(0, MAX_TEXT_IN);
      lang = heard.result.language ?? guessLanguage(text);
      if (lettersIn(text) < MIN_HEARD_CHARS) {
        memory.set(key, { lang, at: t });
        await reply(contentFor(lang).whatsapp.notHeard);
        return;
      }
      voiceIn = { provider: heard.provider, latencyMs: heard.latencyMs };
    } else if (msg.type === "image" && msg.image?.id) {
      // Screenshot: checked at once, caption (if any) as the words (D-90: WhatsApp-only exception to D-37).
      text = (msg.image.caption ?? "").trim().slice(0, MAX_TEXT_IN);
      lang = text ? guessLanguage(text) : (mem?.lang ?? "en");
      if (await overLimit()) {
        await reply(contentFor(lang).whatsapp.limit);
        return;
      }
      counted = true;
      await typing();
      try {
        const image = await client.downloadMedia(msg.image.id, MAX_IMAGE_BYTES); // memory only, never stored
        const c = checkImage(image.data);
        if (!c.ok) throw new Error(`image ${c.error}`);
        screenshot = { data: image.data, mediaType: c.type };
      } catch (err) {
        console.warn("[whatsapp] screenshot not opened:", err instanceof Error ? err.message : "error");
        await reply(contentFor(lang).whatsapp.imageFailed);
        return;
      }
    } else if (msg.type === "text") {
      text = (msg.text?.body ?? "").trim().slice(0, MAX_TEXT_IN);
      lang = guessLanguage(text);
    } else {
      await reply(contentFor(mem?.lang ?? "en").whatsapp.textOnly);
      return;
    }

    const letters = lettersIn(text);
    if (!screenshot && (letters < MIN_HEARD_CHARS || (!mem?.context && letters < MIN_STORY_LETTERS))) {
      memory.set(key, { lang, at: t });
      await reply(contentFor(lang).whatsapp.welcome);
      return;
    }

    if (!counted && (await overLimit())) {
      await reply(contentFor(lang).whatsapp.limit);
      return;
    }

    await typing();
    const story = mem?.context ? `${mem.context}\n${text}` : text;
    const result = await runCheck(
      {
        transcript: { text: story, language: lang, provider: voiceIn?.provider ?? "whatsapp", latencyMs: voiceIn?.latencyMs },
        screenshot,
        uiLang: lang,
        // No caption and no earlier message: answer in the screenshot's language.
        languageOfScreenshot: screenshot && !story && !mem ? guessLanguage : undefined,
      },
      deps.pipeline,
    );
    deps.onResult?.(result);
    if (result.status === "no_story") {
      memory.set(key, { lang, at: t });
      await reply(contentFor(lang).whatsapp.welcome);
      return;
    }
    // Keep the redacted story only while Kavach waits for the answer to its question.
    memory.set(key, { lang, at: t, context: result.followUpQuestion ? result.transcript.native : undefined });

    // Voice in → the spoken reply also goes back as a voice note (in the language spoken). Start it now, send it after the card.
    const spoken = voiceIn ? speakReply(result).catch((err: unknown) => (console.warn("[whatsapp] voice reply not made:", err instanceof Error ? err.message : "error"), null)) : null;
    await reply(formatReply(result, voiceIn ? { heard: text } : undefined));
    let voiceOut = false;
    const ogg = spoken ? await spoken : null;
    if (ogg) {
      voiceOut = await client
        .sendVoice(msg.from, ogg)
        .then(() => true)
        .catch((err: unknown) => (console.warn("[whatsapp] voice reply not sent:", err instanceof Error ? err.message : "error"), false));
    }
    console.info(`[whatsapp] answered: ${result.verdict} via ${result.trace.route}, ${result.trace.totalLatencyMs} ms${screenshot ? ", screenshot" : ""}${voiceIn ? `, voice in${voiceOut ? " + voice out" : ""}` : ""}`);
  }

  async function speakReply(result: CheckResult): Promise<Buffer | null> {
    const { text, lang } = result.reply.spoken;
    if (!text.trim() || !deps.voice.canSpeak(lang)) return null;
    const { result: audio } = await deps.voice.speak(text, lang);
    const mp3 = Buffer.from(await new Response(audio.stream).arrayBuffer());
    return encodeVoiceNote(mp3);
  }

  return { router, idle };
}
