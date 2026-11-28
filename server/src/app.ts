import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import type { Env } from "./config/env.js";
import { languagesRouter } from "./routes/languages.js";
import { createPipelineDeps } from "./analysis/index.js";
import type { PipelineDeps } from "./analysis/pipeline.js";
import { logCheck } from "./lib/checks.js";
import { logProviderEvent } from "./lib/providerEvents.js";
import { checkRouter } from "./routes/check.js";
import { trendsRouter } from "./routes/trends.js";
import { newsRouter } from "./routes/news.js";
import type { NewsService } from "./news/service.js";
import { statusRouter } from "./routes/status.js";
import { voiceRouter } from "./routes/voice.js";
import { createVoiceRouter, type VoiceRouter } from "./voice/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const WEB_DIST = process.env.WEB_DIST ?? path.resolve(here, "../../web/dist");

export interface AppDeps {
  voice?: VoiceRouter;
  pipeline?: PipelineDeps;
  /** Called with every finished check (defaults to the anonymous DB log). */
  onCheck?: Parameters<typeof checkRouter>[2];
  news?: NewsService;
}

export function createApp(env: Env, deps: AppDeps = {}) {
  const voice = deps.voice ?? createVoiceRouter(env, logProviderEvent);
  const pipeline = deps.pipeline ?? createPipelineDeps(env);
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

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
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.use("/api", statusRouter(env));
  app.use("/api", languagesRouter());
  app.use("/api", voiceRouter(voice));
  app.use("/api", trendsRouter());
  if (deps.news) app.use("/api", newsRouter(deps.news));
  app.use("/api", checkRouter(voice, pipeline, deps.onCheck ?? logCheck));
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not found" });
  });

  // Built web app + SPA fallback for client-side routes.
  if (fs.existsSync(path.join(WEB_DIST, "index.html"))) {
    app.use(express.static(WEB_DIST, { index: false, maxAge: "1h" }));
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
