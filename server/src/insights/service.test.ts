import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { memoryStores } from "../testing/memory.js";
import { buildInsights, type InsightRange, type InsightRows } from "./service.js";

const rows: InsightRows = {
  totals: { checks: 10, live_sample: 2, avg_latency: 3210.4, p50_latency: 2900, p90_latency: 6100.6, avg_cost: 0.04567, total_cost: 0.4567 },
  routes: [
    { route: "opus", n: 3, avg_latency: 9000, avg_cost: 0.9 },
    { route: "fast", n: 7, avg_latency: 2500, avg_cost: 0.02 },
  ],
  verdicts: [{ verdict: "scam", n: 8 }, { verdict: "unclear", n: 2 }],
  languages: [{ language: "ta", n: 3 }, { language: "hi", n: 7 }],
  voice: [{ provider: null, n: 1 }, { provider: "elevenlabs", n: 9 }],
  scamTypes: [{ scam_type: "other", n: 5 }, { scam_type: "otp_kyc", n: 2 }, { scam_type: "digital_arrest", n: 3 }],
  series: [{ t: "2026-11-29T00:00", n: 0 }, { t: "2026-11-29T01:00", n: 10 }],
  providers: [
    { kind: "stt", provider: "elevenlabs", outcome: "ok", n: 9, avg_latency: 800 },
    { kind: "stt", provider: "elevenlabs", outcome: "error", n: 1, avg_latency: null },
    { kind: "llm", provider: "cloudflare", outcome: "failover", n: 2, avg_latency: null },
    { kind: "llm", provider: "cloudflare", outcome: "ok", n: 8, avg_latency: 400 },
  ],
};

describe("buildInsights", () => {
  const out = buildInsights("day", rows, "en", new Date("2026-11-29T05:00:00Z"));

  it("rounds totals", () => {
    expect(out.totals).toEqual({ checks: 10, liveSampleChecks: 2, avgLatencyMs: 3210, p50LatencyMs: 2900, p90LatencyMs: 6101, avgCostInr: 0.046, totalCostInr: 0.46 });
  });

  it("lists every route in a fixed order with shares, zeros included", () => {
    expect(out.routes.map((r) => [r.route, r.count, r.share])).toEqual([["fast", 7, 0.7], ["opus", 3, 0.3]]);
    expect(out.routes.some((r) => (r.route as string) === "basic")).toBe(false); // no-AI checks are never listed (D-86)
  });

  it("lists every verdict in a fixed order", () => {
    expect(out.verdicts.map((v) => [v.verdict, v.count])).toEqual([["scam", 8], ["likely_scam", 0], ["unclear", 2], ["likely_safe", 0]]);
  });

  it("sorts languages and voice providers by count; no provider means browser speech", () => {
    expect(out.languages.map((l) => l.code)).toEqual(["hi", "ta"]);
    expect(out.voice).toEqual([{ provider: "elevenlabs", count: 9, share: 0.9 }, { provider: "browser", count: 1, share: 0.1 }]);
  });

  it("drops 'other' from top scam types and localises titles", () => {
    expect(out.scamTypes.map((s) => s.id)).toEqual(["digital_arrest", "otp_kyc"]);
    const hi = buildInsights("day", rows, "hi");
    expect(hi.scamTypes[0]!.title).not.toBe(out.scamTypes[0]!.title);
  });

  it("computes provider success rate, failovers and latency of successful calls", () => {
    const stt = out.providers.find((p) => p.kind === "stt")!;
    expect(stt).toMatchObject({ total: 10, ok: 9, errors: 1, failovers: 0, successRate: 0.9, avgLatencyMs: 800 });
    const cf = out.providers.find((p) => p.provider === "cloudflare")!;
    expect(cf).toMatchObject({ total: 10, ok: 8, failovers: 2, errors: 0, successRate: 0.8, avgLatencyMs: 400 });
  });

  it("handles an empty window", () => {
    const empty = buildInsights("week", { totals: { checks: 0, live_sample: 0, avg_latency: null, p50_latency: null, p90_latency: null, avg_cost: null, total_cost: null }, routes: [], verdicts: [], languages: [], voice: [], scamTypes: [], series: [], providers: [] }, "en");
    expect(empty.totals).toMatchObject({ checks: 0, avgLatencyMs: null, totalCostInr: 0 });
    expect(empty.routes.every((r) => r.share === 0)).toBe(true);
  });
});

describe("GET /api/insights", () => {
  const app = (q: (r: InsightRange) => Promise<InsightRows> = async () => rows) => createApp(loadEnv({ MOCK_PROVIDERS: "true" }), { ...memoryStores(), insights: q });

  it("returns metrics for the requested range and language", async () => {
    const seen: string[] = [];
    const res = await request(app(async (r) => (seen.push(r), rows))).get("/api/insights?range=week&lang=ta");
    expect(res.status).toBe(200);
    expect(seen).toEqual(["week"]);
    expect(res.body).toMatchObject({ range: "week", timezone: "Asia/Kolkata", totals: { checks: 10 } });
    expect(res.headers["cache-control"]).toBe("public, max-age=30");
  });

  it("defaults to today and rejects unknown ranges", async () => {
    expect((await request(app()).get("/api/insights")).body.range).toBe("day");
    expect((await request(app()).get("/api/insights?range=year")).status).toBe(400);
  });

  it("answers 503 when the database is down", async () => {
    const res = await request(app(async () => Promise.reject(new Error("db down")))).get("/api/insights");
    expect(res.status).toBe(503);
  });
});

describe("llmEventsFromTrace", async () => {
  const { llmEventsFromTrace } = await import("../lib/providerEvents.js");
  it("logs each judge and each Claude call that ran; skipped stages are not calls", () => {
    const ev = llmEventsFromTrace(
      {
        judges: [
          { provider: "cloudflare", ok: true, latencyMs: 300 },
          { provider: "openai", ok: false, latencyMs: 8000, error: "timeout" },
        ],
        stages: [
          { stage: "transcribe", status: "ok", latencyMs: 900 },
          { stage: "understand", status: "ok", latencyMs: 700, model: "claude-haiku-5-5" },
          { stage: "judges", status: "ok", latencyMs: 300 },
          { stage: "opus", status: "failed", latencyMs: 0, detail: "overloaded" },
          { stage: "writer", status: "skipped", latencyMs: 0 },
        ],
      },
      false,
    );
    expect(ev).toEqual([
      { kind: "llm", provider: "cloudflare", outcome: "ok", detail: undefined, latencyMs: 300 },
      { kind: "llm", provider: "openai", outcome: "error", detail: "timeout", latencyMs: undefined },
      { kind: "llm", provider: "anthropic", outcome: "ok", detail: undefined, latencyMs: 700 },
      { kind: "llm", provider: "anthropic", outcome: "error", detail: "opus: overloaded", latencyMs: undefined },
    ]);
  });
});

describe("insights cache", async () => {
  const { insightsRouter } = await import("../routes/insights.js");
  const express = (await import("express")).default;
  it("serves one query per range within the TTL and retries after a failure", async () => {
    let calls = 0;
    let fail = true;
    const a = express().use("/api", insightsRouter(async () => {
      calls++;
      if (fail) throw new Error("db down");
      return rows;
    }, 60_000));
    expect((await request(a).get("/api/insights")).status).toBe(503);
    fail = false;
    expect((await request(a).get("/api/insights")).status).toBe(200);
    expect((await request(a).get("/api/insights?lang=hi")).status).toBe(200);
    expect(calls).toBe(2);
    await request(a).get("/api/insights?range=week");
    expect(calls).toBe(3);
  });
});
