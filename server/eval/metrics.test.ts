import { describe, expect, it } from "vitest";
import dataset from "./dataset.json" with { type: "json" };
import { type EvalOutcome, summarize, toMarkdown } from "./metrics.js";
import { SCAM_TYPE_IDS } from "../src/scams/taxonomy.js";

const o = (label: "scam" | "genuine", verdict: EvalOutcome["verdict"], extra: Partial<EvalOutcome> = {}): EvalOutcome => ({
  id: Math.random().toString(), group: "en", label, expectedType: label === "scam" ? "otp_kyc" : null, tricky: false, verdict, scamType: "otp_kyc", route: "fast", latencyMs: 1000, costInr: 0.1, ...extra,
});

describe("eval dataset", () => {
  it("has 120 labelled stories across 7 language groups with valid scam types", () => {
    expect(dataset).toHaveLength(120);
    expect(new Set(dataset.map((d) => d.variant ?? d.lang))).toEqual(new Set(["en", "hinglish", "hi", "ta", "bn", "te", "mr"]));
    for (const d of dataset) {
      expect(["scam", "genuine"]).toContain(d.label);
      if (d.label === "scam") expect(SCAM_TYPE_IDS).toContain(d.type);
      else expect(d.type).toBeNull();
    }
    expect(new Set(dataset.map((d) => d.id)).size).toBe(120);
    expect(dataset.filter((d) => d.tricky).length).toBeGreaterThanOrEqual(15);
  });
});

describe("summarize", () => {
  it("computes false-safe, recall, false alarms and routes", () => {
    const s = summarize([
      o("scam", "scam"), o("scam", "likely_scam", { scamType: "upi_refund" }), o("scam", "unclear", { route: "opus" }), o("scam", "likely_safe", { route: "opus" }),
      o("genuine", "likely_safe", { tricky: true }), o("genuine", "scam", { tricky: true }),
    ]);
    expect(s.falseSafeRate).toBe(0.25);
    expect(s.recall).toBe(0.5);
    expect(s.missRate).toBe(0.5);
    expect(s.falseAlarmRate).toBe(0.5);
    expect(s.trickyFalseAlarmRate).toBe(0.5);
    expect(s.precision).toBeCloseTo(2 / 3);
    expect(s.typeAccuracy).toBe(0.5);
    expect(s.routeShare.opus).toBeCloseTo(2 / 6);
    expect(toMarkdown([{ name: "A", summary: s }], "meta")).toContain("**25.0%**");
  });
});
