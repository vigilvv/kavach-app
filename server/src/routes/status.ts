import { Router } from "express";
import type { Env } from "../config/env.js";
import { pingDb } from "../db/client.js";

export type ProviderState = "ready" | "mock" | "key not set";

const state = (env: Env, ...keys: (string | undefined)[]): ProviderState =>
  env.MOCK_PROVIDERS ? "mock" : keys.every(Boolean) ? "ready" : "key not set";

/** "cloudflare:@cf/cloudflare/clef-flash" → { provider, model }. */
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

/** Public, key-free summary of what is configured. Never returns key values. */
export function buildStatus(env: Env) {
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
    live: env.NEWS_ENABLED && !env.MOCK_PROVIDERS && !!env.ANTHROPIC_API_KEY,
  };

  const voiceReady = voice.elevenlabs !== "key not set";
  // Full checks need both judges and Anthropic; otherwise Kavach degrades (see analysis/pipeline.ts).
  const llmReady = anthropic !== "key not set" && judges.every((j) => j.state !== "key not set");

  return {
    name: "kavach",
    mock: env.MOCK_PROVIDERS,
    // Demo mode: browser speech and/or the basic check take over where keys are missing.
    demoMode: !voiceReady || !llmReady,
    voice: { ...voice, ready: voiceReady },
    llm: { ...llm, ready: llmReady },
    news,
    // Public demo login for judges (intentionally shown on the page, D-51).
    judgeNote: env.SHOW_JUDGE_NOTE ? { username: env.DEMO_USERNAME, password: env.DEMO_PASSWORD } : null,
  };
}

export function statusRouter(env: Env) {
  const r = Router();

  r.get("/status", (_req, res) => {
    res.json(buildStatus(env));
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
