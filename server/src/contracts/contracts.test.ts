import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { AnthropicThinker } from "../analysis/claude.js";
import { JUDGE_QUESTIONS } from "../analysis/decide.js";
import { CloudflareDecisionProvider } from "../llm/decision/cloudflare.js";
import { OpenAIDecisionProvider } from "../llm/decision/openai.js";
import { parseCandidates } from "../news/googleNews.js";
import { ElevenLabsProvider } from "../voice/providers/elevenlabs.js";
import { loadContract, replayFetch, requestProblems } from "./replay.js";

/**
 * Provider contract tests: each adapter sends a request that matches the pinned
 * contract and maps the pinned response correctly. Fixtures live in ./fixtures;
 * `npm run test:live -- --record` refreshes them from the real APIs.
 */
const top = (probs: Record<string, number>) => Object.entries(probs).sort((a, b) => b[1] - a[1])[0]![0];
const signal = () => AbortSignal.timeout(5_000);

describe("provider contracts", () => {
  it("Cloudflare Clef-flash", async () => {
    const c = loadContract("cloudflare-clef");
    const f = replayFetch(c);
    const r = await new CloudflareDecisionProvider("@cf/cloudflare/clef-flash", { accountId: "acct", apiToken: "tok", fetchImpl: f.impl }).judge("story", JUDGE_QUESTIONS, signal());
    expect(requestProblems(c, f.seen[0]!)).toEqual([]);
    expect({ verdict: top(r.verdictProbs), scamType: top(r.scamTypeProbs), inputTokens: r.inputTokens }).toEqual(c.expect);
  });

  it("OpenAI Decisions", async () => {
    const c = loadContract("openai-decisions");
    const f = replayFetch(c);
    const r = await new OpenAIDecisionProvider("gpt-6-luna", { apiKey: "key", fetchImpl: f.impl }).judge("story", JUDGE_QUESTIONS, signal());
    expect(requestProblems(c, f.seen[0]!)).toEqual([]);
    expect({ verdict: top(r.verdictProbs), scamType: top(r.scamTypeProbs), inputTokens: r.inputTokens }).toEqual(c.expect);
  });

  it("ElevenLabs Scribe speech-to-text", async () => {
    const c = loadContract("elevenlabs-stt");
    const f = replayFetch(c);
    const p = new ElevenLabsProvider({ apiKey: "key", sttModel: "scribe_v3", ttsModel: "eleven_v3", defaultVoiceId: "v", voiceIds: {}, fetchImpl: f.impl });
    const t = await p.transcribe(Buffer.from("audio"), "audio/wav", signal());
    expect(requestProblems(c, f.seen[0]!)).toEqual([]);
    expect(t.language).toBe(c.expect.language);
    expect(t.text).toContain(c.expect.textIncludes as string);
  });

  it("Anthropic Messages (Haiku understand) through the real SDK", async () => {
    const c = loadContract("anthropic-understand");
    const f = replayFetch(c);
    const client = new Anthropic({ apiKey: "key", fetch: f.impl, maxRetries: 0 });
    const u = await new AnthropicThinker({ writerModel: "claude-haiku-5-5", escalationModel: "claude-opus-5-5", webSearch: true, client }).understand("story", "hi");
    expect(requestProblems(c, f.seen[0]!)).toEqual([]);
    expect(u.english).toContain(c.expect.englishIncludes as string);
    expect(u.hasStory).toBe(c.expect.hasStory);
  });

  it("Google News RSS (recorded feed)", async () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const xml = fs.readFileSync(path.join(here, "../news/fixtures/google-news.xml"), "utf8");
    const items = await parseCandidates(xml, 15, new Date("2026-11-28T12:00:00Z"));
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) expect(i).toMatchObject({ title: expect.any(String), googleUrl: expect.stringMatching(/^https:\/\/news\.google\.com\//) });
  });

  it("every fixture says where it came from", () => {
    for (const f of fs.readdirSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures")).filter((n) => n.endsWith(".json"))) {
      const c = loadContract(f.replace(/\.json$/, ""));
      expect(["docs-sample", "live-recorded"]).toContain(c.source);
      if (c.source === "live-recorded") expect(c.recordedAt).toBeTruthy();
    }
  });
});
