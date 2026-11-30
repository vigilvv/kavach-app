import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { AnthropicThinker } from "./claude.js";

const usage = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, server_tool_use: { web_search_requests: 1 } };
const textBlock = (o: unknown) => ({ type: "text", text: JSON.stringify(o) });

function fakeClient(responses: unknown[]) {
  const calls: { plain: any[]; beta: any[] } = { plain: [], beta: [] };
  const next = () => responses.shift();
  const client = {
    messages: { create: async (p: unknown) => (calls.plain.push(p), next()) },
    beta: { messages: { create: async (p: unknown) => (calls.beta.push(p), next()) } },
  } as unknown as Anthropic;
  return { client, calls };
}
const cfg = { writerModel: "claude-haiku-5-5", escalationModel: "claude-sonnet-5-5", webSearch: true };

describe("AnthropicThinker", () => {
  it("understand: Haiku, no thinking, low effort, JSON schema, cached system, image first", async () => {
    const f = fakeClient([{ stop_reason: "end_turn", content: [textBlock({ screenshot_text: "OTP bhejo", english: "send OTP", money_already_sent: false, has_story: true })], usage }]);
    const t = new AnthropicThinker({ ...cfg, client: f.client });
    const u = await t.understand("story", "hi", { data: Buffer.from("img"), mediaType: "image/png" });
    expect(u).toMatchObject({ english: "send OTP", screenshotText: "OTP bhejo", hasStory: true });
    const p = f.calls.plain[0];
    expect(p.model).toBe("claude-haiku-5-5");
    expect(p.thinking).toEqual({ type: "disabled" });
    expect(p.output_config.effort).toBe("low");
    expect(p.output_config.format.type).toBe("json_schema");
    expect(p.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(p.messages[0].content[0].type).toBe("image");
    expect(p.messages[0].content[1].text).toContain("<speech>");
    expect(u.usage.costUsd).toBeGreaterThan(0);
  });

  it("escalate: Opus with adaptive thinking, medium effort, fallbacks, web search; resumes pause_turn", async () => {
    const final = { verdict: "scam", scam_type: "job_task", confidence: 1.4, summary: "s", red_flags: ["r"], steps: ["Call 1930"], spoken_reply: "sp", follow_up_question: "  " };
    const f = fakeClient([
      { stop_reason: "pause_turn", content: [{ type: "server_tool_use", id: "x", name: "web_search", input: {} }], usage },
      { stop_reason: "end_turn", content: [textBlock(final)], usage },
    ]);
    const o = await new AnthropicThinker({ ...cfg, client: f.client }).escalate({ native: "n", english: "e", cardLang: "en", spokenLang: "ta", judges: [], reasons: ["judge_not_scam"], moneyAlreadySent: false });
    expect(f.calls.beta).toHaveLength(2);
    const p = f.calls.beta[0];
    expect(p).toMatchObject({ model: "claude-sonnet-5-5", betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", thinking: { type: "adaptive" } });
    expect(p.output_config.effort).toBe("medium");
    expect(p.tools).toEqual([{ type: "web_search_20260209", name: "web_search", max_uses: 3 }]);
    expect(f.calls.beta[1].messages).toHaveLength(2); // paused turn sent back, no extra user message
    expect(o).toMatchObject({ verdict: "scam", scamType: "job_task", confidence: 1, followUpQuestion: "" });
    expect(o.usage.webSearches).toBe(2);
  });

  it("raises on refusal and when no key is set", async () => {
    const f = fakeClient([{ stop_reason: "refusal", stop_details: { category: "cyber" }, content: [], usage }]);
    await expect(new AnthropicThinker({ ...cfg, client: f.client }).escalate({ native: "n", english: "e", cardLang: "en", spokenLang: "en", judges: [], reasons: [], moneyAlreadySent: false })).rejects.toMatchObject({ code: "refused" });
    const none = new AnthropicThinker(cfg);
    expect(none.configured).toBe(false);
    await expect(none.understand("x", null)).rejects.toMatchObject({ code: "key_not_set" });
  });
});
