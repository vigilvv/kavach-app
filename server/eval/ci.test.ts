import { describe, expect, it } from "vitest";
import { MockThinker } from "../src/analysis/mockThinker.js";
import { runCheck } from "../src/analysis/pipeline.js";
import { findLanguage } from "../src/config/languages.js";
import { MockDecisionProvider } from "../src/llm/decision/mock.js";
import dataset from "./dataset.json" with { type: "json" };
import { type EvalOutcome, summarize } from "./metrics.js";

/** CI: a spread-out subset through the full pipeline with mock providers. Checks plumbing + the false-safe gate. */
describe("eval subset (mock providers)", () => {
  it("runs 30 stories with no errors and false-safe rate ≤ 5%", async () => {
    const step = dataset.length / 30;
    const items = Array.from({ length: 30 }, (_, k) => dataset[Math.floor(k * step)]!);
    const deps = { thinker: new MockThinker(), judges: [new MockDecisionProvider("a"), new MockDecisionProvider("b")], threshold: 0.85 };
    const out: EvalOutcome[] = [];
    for (const it of items) {
      const r = await runCheck({ transcript: { text: it.text, language: findLanguage(it.lang)?.code ?? null, provider: null }, uiLang: "en" }, deps);
      out.push({ id: it.id, group: it.variant ?? it.lang, label: it.label as "scam" | "genuine", expectedType: it.type, tricky: it.tricky, verdict: r.verdict, scamType: r.scamType, route: r.trace.route, latencyMs: r.trace.totalLatencyMs, costInr: r.trace.costInr });
    }
    const s = summarize(out);
    expect(s.errors).toBe(0);
    expect(s.falseSafeRate).toBeLessThanOrEqual(0.05);
    expect(new Set(out.map((o) => o.group)).size).toBeGreaterThanOrEqual(6);
  });
});
