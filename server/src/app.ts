import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express, { type ErrorRequestHandler, type RequestHandler, Router } from "express";
import helmet from "helmet";
import type { Env } from "./config/env.js";
import { languagesRouter } from "./routes/languages.js";
import { createPipelineDeps } from "./analysis/index.js";
import type { PipelineDeps } from "./analysis/pipeline.js";
import { basicEnv, hasFullAccess } from "./auth/access.js";
import { resolveSecret, Sessions, SpeechTokens } from "./auth/session.js";
import { PgUserStore, type UserStore } from "./auth/users.js";
import { type CheckLog, PgCheckLog } from "./lib/checks.js";
import { cfConnectingIp } from "./limits/clientIp.js";
import { hourWindow, istDayWindow, PgRateLimitStore, RateLimiter, type RateLimitStore, sameOrigin } from "./limits/rateLimit.js";
import { authRouter } from "./routes/auth.js";
import { llmEventsFromTrace, logProviderEvent, type ProviderEventRow } from "./lib/providerEvents.js";
import { checkRouter } from "./routes/check.js";
import { trendsRouter } from "./routes/trends.js";
import { newsRouter } from "./routes/news.js";
import type { NewsService } from "./news/service.js";
import { statusRouter } from "./routes/status.js";
import { insightsRouter } from "./routes/insights.js";
import { type InsightRange, type InsightRows, queryInsights } from "./insights/service.js";
import { voiceRouter } from "./routes/voice.js";
import { createVoiceRouter, type VoiceRouter } from "./voice/index.js";
import type { WhatsAppClient } from "./whatsapp/client.js";
import { createWhatsAppBot, type WhatsAppBot } from "./whatsapp/router.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const WEB_DIST = process.env.WEB_DIST ?? path.resolve(here, "../../web/dist");

export interface AppDeps {
  voice?: VoiceRouter;
  pipeline?: PipelineDeps;
  /** Extra hook for every finished check (tests); the check log always records it too. */
  onCheck?: (r: Parameters<CheckLog["log"]>[0], userId?: number) => void;
  news?: NewsService;
  users?: UserStore;
  checkLog?: CheckLog;
  limits?: RateLimitStore;
  /** Where AI provider outcomes go (default: provider_events table). */
  onProviderEvent?: (e: ProviderEventRow) => void;
  /** Aggregate rows for /insights (tests pass fixed rows). */
  insights?: (range: InsightRange) => Promise<InsightRows>;
  /** JWT / token secret (defaults to JWT_SECRET or a random one per boot). */
  secret?: string;
  /** WhatsApp sender (tests pass a fake; default: Meta Graph API). */
  whatsapp?: WhatsAppClient;
  /** WhatsApp voice-note encoder (tests skip ffmpeg). */
  toVoiceNote?: (audio: Buffer) => Promise<Buffer>;
  /** Receives the bot, so tests can wait for its replies. */
  onWhatsAppBot?: (bot: WhatsAppBot) => void;
}

export function createApp(env: Env, deps: AppDeps = {}) {
  const voice = deps.voice ?? createVoiceRouter(env, logProviderEvent);
  const pipeline = deps.pipeline ?? createPipelineDeps(env);
  const secret = deps.secret ?? resolveSecret(env.JWT_SECRET);
  const sessions = new Sessions(secret);
  const speechTokens = new SpeechTokens(secret);
  const users = deps.users ?? new PgUserStore();
  const checkLog = deps.checkLog ?? new PgCheckLog();
  // Tests with in-memory stores don't write provider events to Postgres.
  const onProviderEvent = deps.onProviderEvent ?? (deps.checkLog ? () => {} : logProviderEvent);
  const limitStore = deps.limits ?? new PgRateLimitStore();
  const limiter = new RateLimiter(limitStore, secret);
  const checkLimit = limiter.middleware({
    bucket: "check",
    perUser: true,
    window: istDayWindow,
    limit: (req) => (req.user ? env.RATE_LIMIT_USER_PER_DAY : env.RATE_LIMIT_ANON_PER_DAY),
  });
  const speakLimit = limiter.middleware({ bucket: "speak", perUser: true, window: istDayWindow, limit: () => env.RATE_LIMIT_SPEAK_PER_DAY });
  // Re-translating an open result card: same budget as spoken replies (one per card per language).
  const cardLimit = limiter.middleware({ bucket: "card", perUser: true, window: istDayWindow, limit: () => env.RATE_LIMIT_SPEAK_PER_DAY });
  const authLimit = limiter.middleware({ bucket: "auth", window: hourWindow, limit: () => env.RATE_LIMIT_AUTH_PER_HOUR });
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  if (env.TRUST_CF_CONNECTING_IP) app.use(cfConnectingIp);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "img-src": ["'self'", "data:", "blob:", "https:"],
          "media-src": ["'self'", "blob:", "data:"],
          "connect-src": ["'self'"],
          "style-src": ["'self'", "'unsafe-inline'"],
          "font-src": ["'self'", "data:"],
          "worker-src": ["'self'", "blob:"],
          "upgrade-insecure-requests": null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  // WhatsApp webhook: before the JSON parser, because Meta's signature covers the raw body.
  // Uses the full providers: Meta's test number only delivers to the numbers listed in Meta (plus the optional allowlist).
  const whatsapp = createWhatsAppBot(env, {
    pipeline,
    limits: limitStore,
    voice,
    secret,
    client: deps.whatsapp,
    toVoiceNote: deps.toVoiceNote,
    onResult: (res) => {
      checkLog.log(res);
      if (res.status === "ok") llmEventsFromTrace(res.trace, env.MOCK_PROVIDERS).forEach(onProviderEvent);
      deps.onCheck?.(res);
    },
  });
  deps.onWhatsAppBot?.(whatsapp);
  app.use("/api/whatsapp", whatsapp.router);

  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(sessions.attach());
  app.use("/api", sameOrigin(env.ALLOWED_ORIGINS?.split(",") ?? []));

  // Every route that can spend provider credits: speech, checks, card re-translation.
  const aiRoutes = (v: VoiceRouter, p: PipelineDeps, mock: boolean) => {
    const r = Router();
    r.use(voiceRouter(v, { speechTokens, speakLimit, transcribeLimit: checkLimit }));
    r.use(
      checkRouter(v, p, {
        limit: checkLimit,
        cardLimit,
        speechTokens,
        onResult: (res, userId) => {
          checkLog.log(res, userId);
          if (res.status === "ok") llmEventsFromTrace(res.trace, mock).forEach(onProviderEvent);
          deps.onCheck?.(res, userId);
        },
      }),
    );
    return r;
  };
  const fullAi = aiRoutes(voice, pipeline, env.MOCK_PROVIDERS);
  // Live demo guard (D-82): without the full-access login, the same routes run with no provider keys.
  let ai: RequestHandler = fullAi;
  if (env.FULL_ACCESS_REQUIRES_LOGIN) {
    const basic = basicEnv(env);
    const basicAi = aiRoutes(createVoiceRouter(basic, deps.voice ? undefined : logProviderEvent), createPipelineDeps(basic), false);
    ai = (req, res, next) => (hasFullAccess(env, req.user) ? fullAi : basicAi)(req, res, next);
  }

  app.use("/api", statusRouter(env));
  app.use("/api", languagesRouter());
  app.use("/api", authRouter(users, sessions, checkLog, authLimit));
  app.use("/api", ai);
  app.use("/api", trendsRouter());
  app.use("/api", insightsRouter(deps.insights ?? ((range) => queryInsights(range, { mock: env.MOCK_PROVIDERS })), deps.insights ? 0 : 15_000));
  if (deps.news) app.use("/api", newsRouter(deps.news));
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not found" });
  });

  // Built web app + SPA fallback for client-side routes.
  if (fs.existsSync(path.join(WEB_DIST, "index.html"))) {
    app.use(
      express.static(WEB_DIST, {
        index: false,
        maxAge: "1h",
        setHeaders: (res, file) => {
          const name = path.basename(file);
          // Hashed build assets never change; the service worker and manifest must be re-checked every load.
          if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          else if (name === "sw.js" || name.startsWith("workbox-") || name.endsWith(".webmanifest")) res.setHeader("Cache-Control", "no-cache");
          if (name.endsWith(".webmanifest")) res.setHeader("Content-Type", "application/manifest+json");
        },
      }),
    );
    app.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(WEB_DIST, "index.html"));
    });
  } else {
    app.get("/", (_req, res) => {
      res.type("text").send("Kavach API is running. Web build not found (run `npm run build`).");
    });
  }

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error("[app] unhandled error:", err instanceof Error ? err.message : err);
    res.status(500).json({ error: "internal error" });
  };
  app.use(onError);

  return app;
}
