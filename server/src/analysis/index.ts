import type { Env } from "../config/env.js";
import { AnthropicThinker } from "./claude.js";
import { createJudge } from "./decide.js";
import { MockThinker } from "./mockThinker.js";
import type { PipelineDeps } from "./pipeline.js";

/** Judges + Haiku/Opus from env. Mock mode swaps in deterministic offline stand-ins. */
export function createPipelineDeps(env: Env): PipelineDeps {
  const thinker = env.MOCK_PROVIDERS
    ? new MockThinker()
    : new AnthropicThinker({ apiKey: env.ANTHROPIC_API_KEY, writerModel: env.WRITER_MODEL, escalationModel: env.ESCALATION_MODEL, webSearch: env.ESCALATION_WEB_SEARCH });
  return {
    thinker,
    judges: [createJudge(env.DECISION_PRIMARY, env), createJudge(env.DECISION_SECOND, env)],
    threshold: env.ESCALATION_CONFIDENCE,
  };
}
