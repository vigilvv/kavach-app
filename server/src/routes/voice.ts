import { Readable } from "node:stream";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import { type ErrorRequestHandler, type RequestHandler, Router } from "express";
import type { SpeechTokens } from "../auth/session.js";
import multer from "multer";
import { z } from "zod";
import { LANGUAGES } from "../config/languages.js";
import type { VoiceRouter } from "../voice/router.js";
import { VoiceError } from "../voice/types.js";

export const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // ~10 MB ≈ well over 2 min of opus
/** Below this many letters we treat the recording as "couldn't hear clearly". */
export const MIN_HEARD_CHARS = 4;

const AUDIO_TYPES = /^(audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac|x-m4a)|video\/webm)(;.*)?$/i;

const upload = multer({
  storage: multer.memoryStorage(), // audio is never written to disk
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, AUDIO_TYPES.test(file.mimetype)),
});

const SpeakBody = z.object({
  text: z.string().trim().min(1).max(1200),
  lang: z.enum(LANGUAGES.map((l) => l.code) as [string, ...string[]]),
  speed: z.number().min(0.7).max(1.2).optional(),
  /** From the check result: proves Kavach wrote this text (D-35). */
  token: z.string().max(200).optional(),
});

/** Map voice failures to responses that tell the browser to use its own speech features. */
function voiceErrorResponse(err: VoiceError) {
  if (err.code === "key_not_set") return { status: 503, body: { error: "key not set", fallback: "browser" } };
  if (err.code === "unsupported_language") return { status: 422, body: { error: "language not supported", fallback: "browser" } };
  return { status: 502, body: { error: "voice service unavailable", fallback: "browser" } };
}

export interface VoiceRouteOptions {
  /** Without it (tests), any text is spoken. */
  speechTokens?: SpeechTokens;
  speakLimit?: RequestHandler;
  transcribeLimit?: RequestHandler;
}

const pass: RequestHandler = (_req, _res, next) => next();

export function voiceRouter(voice: VoiceRouter, opts: VoiceRouteOptions = {}) {
  const r = Router();

  r.post("/transcribe", opts.transcribeLimit ?? pass, upload.single("audio"), async (req, res) => {
    if (!req.file) {
      res.status(415).json({ error: "audio file missing or unsupported type" });
      return;
    }
    try {
      const { result, provider, latencyMs } = await voice.transcribe(req.file.buffer, req.file.mimetype);
      const letters = result.text.replace(/[\s\p{P}]/gu, "").length;
      res.json({ ...result, heard: letters >= MIN_HEARD_CHARS, provider, latencyMs });
    } catch (err) {
      if (!(err instanceof VoiceError)) throw err;
      const { status, body } = voiceErrorResponse(err);
      res.status(status).json(body);
    }
  });

  r.post("/speak", opts.speakLimit ?? pass, async (req, res) => {
    const parsed = SpeakBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid request", issues: parsed.error.issues.map((i) => i.path.join(".")) });
      return;
    }
    const { text, lang, speed, token } = parsed.data;
    if (opts.speechTokens && !opts.speechTokens.verify(token, text, lang)) {
      res.status(403).json({ error: "speak_token_invalid", fallback: "browser" });
      return;
    }
    try {
      const { result, provider } = await voice.speak(text, lang as (typeof LANGUAGES)[number]["code"], { speed });
      res.setHeader("Content-Type", result.contentType);
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Voice-Provider", provider);
      const body = Readable.fromWeb(result.stream as unknown as NodeWebReadableStream<Uint8Array>);
      res.on("close", () => body.destroy()); // listener hung up: stop pulling audio
      body.on("error", () => res.destroy());
      body.pipe(res);
    } catch (err) {
      if (!(err instanceof VoiceError)) throw err;
      const { status, body } = voiceErrorResponse(err);
      res.status(status).json(body);
    }
  });

  // Upload errors (too large etc.) → clear 4xx instead of 500.
  const onUploadError: ErrorRequestHandler = (err, _req, res, next) => {
    if (err instanceof multer.MulterError) {
      res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "audio too large" : "bad upload" });
      return;
    }
    next(err);
  };
  r.use(onUploadError);

  return r;
}
