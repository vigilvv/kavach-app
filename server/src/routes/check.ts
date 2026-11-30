import { type ErrorRequestHandler, type RequestHandler, Router } from "express";
import type { SpeechTokens } from "../auth/session.js";
import multer from "multer";
import { z } from "zod";
import { type PipelineDeps, type CheckResult, runCheck } from "../analysis/pipeline.js";
import { findLanguage, LANGUAGES, type LanguageCode } from "../config/languages.js";
import { ThinkerError } from "../analysis/claude.js";
import { contentFor } from "../scams/content.js";
import { fallbackReply } from "../scams/replies.js";
import { SCAM_TYPE_IDS } from "../scams/taxonomy.js";
import { checkImage } from "../uploads/image.js";
import type { VoiceRouter } from "../voice/router.js";
import { VoiceError } from "../voice/types.js";
import { MAX_AUDIO_BYTES, MIN_HEARD_CHARS } from "./voice.js";

const AUDIO_TYPES = /^(audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac|x-m4a)|video\/webm)(;.*)?$/i;
const IMAGE_TYPES = /^image\/(png|jpeg|webp)$/i;

const upload = multer({
  storage: multer.memoryStorage(), // never written to disk
  limits: { fileSize: MAX_AUDIO_BYTES, files: 2, fields: 5 },
  fileFilter: (_req, file, cb) => cb(null, file.fieldname === "audio" ? AUDIO_TYPES.test(file.mimetype) : file.fieldname === "image" ? IMAGE_TYPES.test(file.mimetype) : false),
});

const Body = z.object({
  uiLang: z.enum(LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]]).default("en"),
  /** Browser speech-recognition fallback: text instead of audio. */
  text: z.string().trim().max(2000).optional(),
  /** Earlier story when answering Opus's follow-up question (the redacted text Kavach already showed). */
  context: z.string().trim().max(3000).optional(),
});

const Lang = z.enum(LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]]);
const Item = z.string().trim().min(1).max(600);
/** The card the page shows, to re-render in another site language. */
const CardBody = z.object({
  to: Lang,
  verdict: z.enum(["scam", "likely_scam", "unclear", "likely_safe"]),
  scamType: z.enum(SCAM_TYPE_IDS),
  source: z.enum(["writer", "fallback"]),
  card: z.object({
    lang: Lang,
    summary: z.string().trim().min(1).max(1500),
    redFlags: z.array(Item).max(10),
    steps: z.array(Item).max(12),
  }),
});

const lettersIn = (s: string) => s.replace(/[\s\p{P}]/gu, "").length;

/**
 * One tap = one request (D-38): audio (or fallback text) + optional screenshot
 * + site language → transcribe → check → verdict, reply and decision trace.
 * A screenshot always needs speech with it (D-37).
 */
export interface CheckRouteOptions {
  /** Called with every finished check (and the user id when logged in). */
  onResult?: (r: CheckResult, userId?: number) => void;
  /** Limit for re-translating a result card (it calls Haiku). */
  cardLimit?: RequestHandler;
  /** Daily check limit (runs before the upload is read). */
  limit?: RequestHandler;
  /** Signs the spoken reply so /api/speak will speak it (D-35). */
  speechTokens?: SpeechTokens;
}

const pass: RequestHandler = (_req, _res, next) => next();

export function checkRouter(voice: VoiceRouter, deps: PipelineDeps, opts: CheckRouteOptions = {}) {
  const r = Router();

  r.post("/check", opts.limit ?? pass, upload.fields([{ name: "audio", maxCount: 1 }, { name: "image", maxCount: 1 }]), async (req, res) => {
    const files = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
    const audio = files.audio?.[0];
    const image = files.image?.[0];
    const parsed = Body.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "invalid request", issues: parsed.error.issues.map((i) => i.path.join(".")) });
      return;
    }
    const { uiLang, text, context } = parsed.data;
    if (!audio && !text) {
      res.status(400).json({ error: image ? "voice_required" : "no_input" });
      return;
    }

    let screenshot: Parameters<typeof runCheck>[0]["screenshot"];
    if (image) {
      const c = checkImage(image.buffer);
      if (!c.ok) {
        res.status(c.error === "too_large" ? 413 : 415).json({ error: `image_${c.error}` });
        return;
      }
      screenshot = { data: image.buffer, mediaType: c.type };
    }

    // Transcribe (or take the browser's text).
    let transcript: Parameters<typeof runCheck>[0]["transcript"];
    if (audio) {
      try {
        const { result, provider, latencyMs } = await voice.transcribe(audio.buffer, audio.mimetype);
        transcript = { text: result.text, language: result.language, provider, latencyMs };
      } catch (err) {
        if (!(err instanceof VoiceError)) throw err;
        res.status(err.code === "key_not_set" ? 503 : 502).json({ error: err.code === "key_not_set" ? "key not set" : "voice service unavailable", fallback: "browser" });
        return;
      }
    } else {
      transcript = { text: text!, language: findLanguage(uiLang)?.code ?? "en", provider: "browser" };
    }

    // Silence or noise: say "couldn't hear" without calling any AI service.
    if (lettersIn(transcript.text) < MIN_HEARD_CHARS) {
      res.json({ status: "not_heard", transcript: { text: transcript.text, language: transcript.language, provider: transcript.provider } });
      return;
    }

    if (context) transcript = { ...transcript, text: `${context}\n${transcript.text}` };
    const result = await runCheck({ transcript, screenshot, uiLang }, deps);
    opts.onResult?.(result, req.user?.id);
    const { text: spokenText, lang: spokenLang } = result.reply.spoken;
    res.json({ ...result, speakToken: opts.speechTokens && spokenText ? opts.speechTokens.sign(spokenText, spokenLang) : null });
  });

  /**
   * The visitor switched the site language with a result card open: the card follows the site
   * language (the spoken reply doesn't). Verdict line and scam name come from built-in text; a
   * pre-written card (basic check / fallback) is rebuilt from built-in text too, with no AI call;
   * only text Haiku or Sonnet wrote is translated by Haiku.
   */
  r.post("/check/card", opts.cardLimit ?? pass, async (req, res) => {
    const parsed = CardBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "invalid request", issues: parsed.error.issues.map((i) => i.path.join(".")) });
      return;
    }
    const { to, verdict, scamType, source, card } = parsed.data;
    const built = contentFor(to);
    const fixed = { lang: to, verdict, verdictLine: built.verdicts[verdict], scamType, scamTitle: built.types[scamType].title };
    if (source === "fallback") {
      res.json({ card: fallbackReply({ verdict, scamType, cardLang: to, spokenLang: to }).card });
      return;
    }
    if (card.lang === to) {
      res.json({ card: { ...fixed, summary: card.summary, redFlags: card.redFlags, steps: card.steps } });
      return;
    }
    const thinker = deps.thinker;
    if (!thinker?.configured) {
      res.status(503).json({ error: "key not set" });
      return;
    }
    try {
      const { card: text } = await thinker.translateCard(card, card.lang, to);
      res.json({ card: { ...fixed, ...text } });
    } catch (err) {
      console.warn(`[check] card translation to ${to} failed:`, err instanceof ThinkerError ? err.code : err instanceof Error ? err.message : err);
      res.status(502).json({ error: "translation failed" });
    }
  });

  const onUploadError: ErrorRequestHandler = (err, _req, res, next) => {
    if (err instanceof multer.MulterError) {
      res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "file too large" : "bad upload" });
      return;
    }
    next(err);
  };
  r.use(onUploadError);
  return r;
}
