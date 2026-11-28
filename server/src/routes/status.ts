import { Router } from "express";
import type { Env } from "../config/env.js";
import { pingDb } from "../db/client.js";

export type ProviderState = "ready" | "mock" | "key not set";

const state = (env: Env, key: string | undefined): ProviderState =>
  env.MOCK_PROVIDERS ? "mock" : key ? "ready" : "key not set";

function llmKey(env: Env, provider: "anthropic" | "openrouter") {
  return provider === "anthropic" ? env.ANTHROPIC_API_KEY : env.OPENROUTER_API_KEY;
}

/** Public, key-free summary of what is configured. Never returns key values. */
export function buildStatus(env: Env) {
  const voice = {
    primary: env.VOICE_PRIMARY,
    secondary: env.VOICE_SECONDARY,
    elevenlabs: state(env, env.ELEVENLABS_API_KEY),
    sarvam: state(env, env.SARVAM_API_KEY),
  };
  const llm = {
    decision: {
      provider: env.DECISION_PROVIDER,
      model: env.DECISION_MODEL,
      state: state(env, llmKey(env, env.DECISION_PROVIDER)),
    },
    escalation: {
      provider: env.ESCALATION_PROVIDER,
      model: env.ESCALATION_MODEL,
      state: state(env, llmKey(env, env.ESCALATION_PROVIDER)),
      webSearch: env.ESCALATION_WEB_SEARCH,
    },
  };
  const news = { gnews: state(env, env.GNEWS_API_KEY), fallback: "google-news-rss" as const };

  const voiceReady = voice.elevenlabs !== "key not set" || voice.sarvam !== "key not set";
  const llmReady = llm.decision.state !== "key not set";

  return {
    name: "kavach",
    mock: env.MOCK_PROVIDERS,
    // Demo mode: browser speech + rules classifier take over where keys are missing.
    demoMode: !voiceReady || !llmReady,
    voice: { ...voice, ready: voiceReady },
    llm: { ...llm, ready: llmReady },
    news,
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
        sarvam: s.voice.sarvam,
        decision: s.llm.decision.state,
        escalation: s.llm.escalation.state,
        gnews: s.news.gnews,
      },
      uptimeSec: Math.round(process.uptime()),
    });
  });

  return r;
}
