import { describe, expect, it } from "vitest";
import { loadEnv } from "../config/env.js";
import { buildStatus } from "./status.js";

describe("buildStatus", () => {
  it("reports 'key not set' and demo mode when no keys are configured", () => {
    const s = buildStatus(loadEnv({}));
    expect(s.demoMode).toBe(true);
    expect(s.voice.elevenlabs).toBe("key not set");
    expect(s.voice.sarvam).toBe("key not set");
    expect(s.llm.decision.state).toBe("key not set");
    expect(s.news.gnews).toBe("key not set");
  });

  it("treats empty-string keys as unset", () => {
    const s = buildStatus(loadEnv({ ANTHROPIC_API_KEY: "", ELEVENLABS_API_KEY: "  " }));
    expect(s.llm.decision.state).toBe("key not set");
    expect(s.voice.elevenlabs).toBe("key not set");
  });

  it("treats .env.example placeholders as unset", () => {
    const s = buildStatus(loadEnv({ ANTHROPIC_API_KEY: "your-anthropic-api-key", GNEWS_API_KEY: "your-gnews-api-key" }));
    expect(s.llm.decision.state).toBe("key not set");
    expect(s.news.gnews).toBe("key not set");
  });

  it("is ready when keys are set and never leaks key values", () => {
    const s = buildStatus(loadEnv({ ANTHROPIC_API_KEY: "sk-secret-123", SARVAM_API_KEY: "sv-secret" }));
    expect(s.demoMode).toBe(false);
    expect(s.llm.decision.state).toBe("ready");
    expect(s.voice.sarvam).toBe("ready");
    expect(JSON.stringify(s)).not.toContain("secret");
  });

  it("checks the key of the selected decision provider", () => {
    const s = buildStatus(loadEnv({ DECISION_PROVIDER: "openrouter", ANTHROPIC_API_KEY: "x" }));
    expect(s.llm.decision.state).toBe("key not set");
  });

  it("reports mock state in mock mode", () => {
    const s = buildStatus(loadEnv({ MOCK_PROVIDERS: "true" }));
    expect(s.llm.decision.state).toBe("mock");
    expect(s.demoMode).toBe(false);
  });
});
