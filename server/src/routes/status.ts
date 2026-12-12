import { Router } from "express";
import { basicEnv, hasFullAccess } from "../auth/access.js";
import type { Env } from "../config/env.js";
import { pingDb } from "../db/client.js";

export type ProviderState = "ready" | "mock" | "key not set";

const state = (env: Env, ...keys: (string | undefined)[]): ProviderState =>
  env.MOCK_PROVIDERS ? "mock" : keys.every(Boolean) ? "ready" : "key not set";

/** "cloudflare:@cf/cloudflare/clef" → { provider, model }. */
export function parseJudgeSpec(spec: string): { provider: "cloudflare" | "openai" | "mock"; model: string } {
  const i = spec.indexOf(":");
  return { provider: spec.slice(0, i) as "cloudflare" | "openai" | "mock", model: spec.slice(i + 1) };
}

function judgeState(env: Env, spec: string): ProviderState {
  const { provider } = parseJudgeSpec(spec);
  if (provider === "mock") return "mock";
  if (provider === "cloudflare") return state(env, env.CLOUDFLARE_ACCOUNT_ID, env.CLOUDFLARE_API_TOKEN);
  return state(env, env.OPENAI_API_KEY);
}

/**
 * Public, key-free summary of what is configured. Never returns key values.
 * `locked`: the live demo guard is on and this visitor isn't the full-access login (D-82),
 * so voice and AI report as if no keys were set (that is what they get).
 */
export function buildStatus(realEnv: Env, locked = false) {
  const env = locked ? basicEnv(realEnv) : realEnv;
  const voice = {
    elevenlabs: state(env, env.ELEVENLABS_API_KEY),
    sttModel: env.ELEVENLABS_STT_MODEL,
    ttsModel: env.ELEVENLABS_TTS_MODEL,
  };
  const anthropic = state(env, env.ANTHROPIC_API_KEY);
  const judges = [env.DECISION_PRIMARY, env.DECISION_SECOND].map((spec) => ({ ...parseJudgeSpec(spec), state: judgeState(env, spec) }));
  const llm = {
    judges,
    writer: { model: env.WRITER_MODEL, state: anthropic },
    escalation: { model: env.ESCALATION_MODEL, state: anthropic, webSearch: env.ESCALATION_WEB_SEARCH },
  };
  const news = {
    source: "google-news-rss" as const,
    perDay: env.NEWS_PER_DAY,
    model: env.NEWS_MODEL,
    // Live daily job needs Anthropic; otherwise sample stories are shown.
    live: realEnv.NEWS_ENABLED && !realEnv.MOCK_PROVIDERS && !!realEnv.ANTHROPIC_API_KEY,
  };

  const voiceReady = voice.elevenlabs !== "key not set";
  // Full checks need both judges and Anthropic; otherwise Kavach degrades (see analysis/pipeline.ts).
  const llmReady = anthropic !== "key not set" && judges.every((j) => j.state !== "key not set");

  return {
    name: "kavach",
    mock: env.MOCK_PROVIDERS,
    // Live demo guard is keeping this visitor out of the real providers: the mic asks them to log in (D-84).
    locked,
    // Demo mode: browser speech and/or the basic check take over where keys are missing.
    demoMode: !voiceReady || !llmReady,
    voice: { ...voice, ready: voiceReady },
    llm: { ...llm, ready: llmReady },
    news,
  };
}

export function statusRouter(env: Env) {
  const r = Router();

  r.get("/status", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(buildStatus(env, !hasFullAccess(env, req.user)));
  });

  r.get("/health", async (_req, res) => {
    const dbOk = await pingDb();
    const s = buildStatus(env);
    res.status(dbOk ? 200 : 503).json({
      ok: dbOk,
      db: dbOk ? "up" : "down",
      providers: {
        elevenlabs: s.voice.elevenlabs,
        judges: s.llm.judges.map((j) => `${j.provider}:${j.state}`),
        anthropic: s.llm.writer.state,
      },
      uptimeSec: Math.round(process.uptime()),
    });
  });

  return r;
}
