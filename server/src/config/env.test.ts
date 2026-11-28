import { describe, expect, it } from "vitest";
import { loadEnv } from "./env.js";

describe("loadEnv", () => {
  it("boots with an empty environment using defaults", () => {
    const e = loadEnv({});
    expect(e.PORT).toBe(8080);
    expect(e.WRITER_MODEL).toBe("claude-haiku-5-5");
    expect(e.ESCALATION_MODEL).toBe("claude-opus-5-5");
    expect(e.DECISION_PRIMARY).toBe("cloudflare:@cf/cloudflare/clef-flash");
    expect(e.DECISION_SECOND).toBe("openai:gpt-6-luna");
    expect(e.ELEVENLABS_STT_MODEL).toBe("scribe_v3");
    expect(e.ELEVENLABS_TTS_MODEL).toBe("eleven_v3");
    expect(e.ESCALATION_CONFIDENCE).toBe(0.85);
    expect(e.MOCK_PROVIDERS).toBe(false);
    expect(e.SEED_DEMO_TRENDS).toBe(true);
  });

  it("parses booleans and numbers", () => {
    const e = loadEnv({ MOCK_PROVIDERS: "TRUE", ESCALATION_CONFIDENCE: "0.9", RATE_LIMIT_ANON_PER_DAY: "3" });
    expect(e.MOCK_PROVIDERS).toBe(true);
    expect(e.ESCALATION_CONFIDENCE).toBe(0.9);
    expect(e.RATE_LIMIT_ANON_PER_DAY).toBe(3);
  });

  it("rejects invalid provider names without echoing values", () => {
    expect(() => loadEnv({ DECISION_PRIMARY: "nope:model" })).toThrow(/DECISION_PRIMARY/);
  });
});
