import { describe, expect, it } from "vitest";
import { loadEnv } from "../config/env.js";
import { buildStatus } from "./status.js";

const allKeys = {
  ANTHROPIC_API_KEY: "sk-ant-secret",
  ELEVENLABS_API_KEY: "el-secret",
  CLOUDFLARE_ACCOUNT_ID: "acct",
  CLOUDFLARE_API_TOKEN: "cf-secret",
  OPENAI_API_KEY: "oa-secret",
};

describe("buildStatus", () => {
  it("reports 'key not set' and demo mode when no keys are configured", () => {
    const s = buildStatus(loadEnv({}));
    expect(s.demoMode).toBe(true);
    expect(s.locked).toBe(false); // no keys is not the live demo guard: the mic still uses browser speech
    expect(s.voice.elevenlabs).toBe("key not set");
    expect(s.llm.writer.state).toBe("key not set");
    expect(s.llm.judges.map((j) => j.state)).toEqual(["key not set", "key not set"]);
  });

  it("defaults the judges to Clef-flash and OpenAI Decisions", () => {
    const s = buildStatus(loadEnv({}));
    expect(s.llm.judges.map((j) => `${j.provider}:${j.model}`)).toEqual(["cloudflare:@cf/cloudflare/clef", "openai:gpt-6-luna"]);
    expect(s.llm.writer.model).toBe("claude-haiku-5-5");
    expect(s.llm.escalation.model).toBe("claude-sonnet-5-5");
  });

  it("treats empty and placeholder keys as unset", () => {
    const s = buildStatus(loadEnv({ ANTHROPIC_API_KEY: "", ELEVENLABS_API_KEY: "your-elevenlabs-api-key" }));
    expect(s.llm.writer.state).toBe("key not set");
    expect(s.voice.elevenlabs).toBe("key not set");
  });

  it("needs both Cloudflare values for the Clef judge", () => {
    const s = buildStatus(loadEnv({ CLOUDFLARE_API_TOKEN: "x" }));
    expect(s.llm.judges[0]?.state).toBe("key not set");
  });

  it("is ready with every key and never leaks key values", () => {
    const s = buildStatus(loadEnv(allKeys));
    expect(s.demoMode).toBe(false);
    expect(s.llm.ready).toBe(true);
    expect(JSON.stringify(s)).not.toContain("secret");
  });

  it("stays in demo mode if a single judge key is missing", () => {
    const s = buildStatus(loadEnv({ ...allKeys, OPENAI_API_KEY: "" }));
    expect(s.llm.ready).toBe(false);
    expect(s.demoMode).toBe(true);
  });

  it("reports mock state in mock mode", () => {
    const s = buildStatus(loadEnv({ MOCK_PROVIDERS: "true" }));
    expect(s.llm.writer.state).toBe("mock");
    expect(s.demoMode).toBe(false);
  });
});
