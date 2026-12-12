import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { seedFullAccessUser, PgUserStore } from "../auth/users.js";
import { loadEnv } from "../config/env.js";
import { db, pool } from "../db/client.js";
import { runMigrations } from "../db/migrate.js";
import { LIVE_SAMPLE, seedLiveSample } from "../insights/liveSample.js";
import { queryInsights } from "../insights/service.js";
import { PgRateLimitStore } from "../limits/rateLimit.js";
import { PgNewsStore } from "../news/store.js";
import type { StoryText } from "../news/types.js";
import { seedDemoTrends } from "../trends/seed.js";
import { countByType } from "../trends/service.js";

/**
 * Real PostgreSQL 17 (see vitest.integration.config.ts): migrations, auth,
 * /api/check end to end (mock providers) with history, insights and trends,
 * rate limits and input validation.
 */
const env = loadEnv({ MOCK_PROVIDERS: "true", RATE_LIMIT_ANON_PER_DAY: "3", DATABASE_URL: process.env.DATABASE_URL });
const secret = "integration-secret-0123456789";
const app = () => createApp(env, { secret, users: new PgUserStore(), limits: new PgRateLimitStore() });
const story = "Caller said he is from CBI, a parcel in my name had drugs, stay on video call and transfer money or be arrested";

/** The check log writes just after the answer is sent; wait for it. */
async function until<T>(fn: () => Promise<T>, ok: (v: T) => boolean, ms = 5_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (ok(v) || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
}
const count = async (q: ReturnType<typeof sql>) => Number(((await db.execute(q)).rows[0] as { n: number | string }).n);

beforeAll(async () => {
  await runMigrations();
  await seedFullAccessUser(new PgUserStore(), "owner", "right-pass-1");
});
afterAll(async () => {
  await pool.end();
});

describe("migrations", () => {
  it("create every table and are safe to run again", async () => {
    await runMigrations();
    const rows = await db.execute<{ t: string }>(sql`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`);
    expect(rows.rows.map((r) => r.t)).toEqual(
      expect.arrayContaining(["cache_entries", "checks", "news_runs", "news_stories", "news_translations", "provider_events", "rate_limits", "users"]),
    );
    const cols = await db.execute<{ c: string }>(sql`SELECT column_name AS c FROM information_schema.columns WHERE table_name = 'checks'`);
    expect(cols.rows.map((r) => r.c)).toContain("route");
  });
});

describe("auth against Postgres", () => {
  it("register → me → logout; duplicate names and wrong passwords are refused", async () => {
    const agent = request.agent(app());
    const name = `asha_${Date.now()}`;
    const reg = await agent.post("/api/auth/register").send({ username: name, password: "safe-pass-1" });
    expect(reg.status).toBe(201);
    const cookie = ([] as string[]).concat(reg.headers["set-cookie"] ?? []).find((c) => c.startsWith("kavach_session="))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect((await agent.get("/api/auth/me")).body.user.username).toBe(name);
    expect((await request(app()).post("/api/auth/register").send({ username: name.toUpperCase(), password: "other-pass-1" })).status).toBe(409);
    expect((await request(app()).post("/api/auth/login").send({ username: name, password: "wrong-pass-1" })).status).toBe(401);
    await agent.post("/api/auth/logout");
    expect((await agent.get("/api/checks")).status).toBe(401);
  });

  it("the seeded full-access account logs in", async () => {
    expect((await request(app()).post("/api/auth/login").send({ username: "owner", password: "right-pass-1" })).status).toBe(200);
  });
});

describe("POST /api/check end to end (mock providers, real database)", () => {
  it("logs an anonymous row with route, and a logged-in user's history; delete keeps the anonymous count", async () => {
    const a = app();
    const before = await count(sql`SELECT count(*) AS n FROM checks WHERE NOT is_seed`);
    const anon = await request(a).post("/api/check").field("uiLang", "en").attach("audio", Buffer.alloc(8000, 1), { filename: "a.webm", contentType: "audio/webm" });
    expect(anon.status).toBe(200);
    expect(anon.body.status).toBe("ok");
    await until(() => count(sql`SELECT count(*) AS n FROM checks WHERE NOT is_seed`), (n) => n === before + 1);
    const row = (await db.execute<{ route: string; user_id: number | null; redacted_text: string | null; language: string }>(sql`SELECT route, user_id, redacted_text, language FROM checks WHERE NOT is_seed ORDER BY id DESC LIMIT 1`)).rows[0]!;
    expect(row).toMatchObject({ route: anon.body.trace.route, user_id: null, redacted_text: null, language: "hi" });

    const agent = request.agent(a);
    await agent.post("/api/auth/register").send({ username: `ravi_${Date.now()}`, password: "safe-pass-1" });
    await agent.post("/api/check").field("text", story).field("uiLang", "ta");
    const list = await until(async () => (await agent.get("/api/checks")).body.items as Array<{ id: number; said: string }>, (l) => l.length === 1);
    expect(list).toHaveLength(1);
    expect(list[0]!.said).toContain("CBI");
    const total = await count(sql`SELECT count(*) AS n FROM checks WHERE NOT is_seed`);
    expect((await agent.delete(`/api/checks/${list[0]!.id}`)).status).toBe(200);
    expect((await agent.get("/api/checks")).body.items).toHaveLength(0);
    expect(await count(sql`SELECT count(*) AS n FROM checks WHERE NOT is_seed`)).toBe(total);
  });

  it("silence costs no AI call and logs nothing", async () => {
    const before = await count(sql`SELECT count(*) AS n FROM checks`);
    const res = await request(app()).post("/api/check").field("uiLang", "en").attach("audio", Buffer.alloc(100), { filename: "a.webm", contentType: "audio/webm" });
    expect(res.body.status ?? res.body.error).toMatch(/not_heard|no_story/);
    await new Promise((r) => setTimeout(r, 300));
    expect(await count(sql`SELECT count(*) AS n FROM checks`)).toBe(before);
  });

  it("rejects bad input: wrong audio type, fake image, oversized audio, nothing at all", async () => {
    const a = app();
    // A logged-in user keeps these off the anonymous daily limit.
    const agent = request.agent(a);
    await agent.post("/api/auth/register").send({ username: `val_${Date.now()}`, password: "safe-pass-1" });
    expect((await agent.post("/api/check").field("uiLang", "en")).status).toBe(400);
    expect((await agent.post("/api/check").attach("audio", Buffer.from("x"), { filename: "a.txt", contentType: "text/plain" })).status).toBe(400);
    expect((await agent.post("/api/check").field("text", story).attach("image", Buffer.from("not an image"), { filename: "a.png", contentType: "image/png" })).status).toBe(415);
    expect((await agent.post("/api/check").attach("audio", Buffer.alloc(11 * 1024 * 1024, 1), { filename: "a.webm", contentType: "audio/webm" })).status).toBe(413);
  });
});

describe("rate limits in Postgres", () => {
  it("the 4th anonymous check from one IP in a day gets 429 (limit 3 here)", async () => {
    await db.execute(sql`DELETE FROM rate_limits`);
    const a = app();
    const ip = "203.0.113.77";
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await request(a).post("/api/check").set("X-Forwarded-For", ip).field("text", story)).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
    // Another IP still has its own allowance.
    expect((await request(a).post("/api/check").set("X-Forwarded-For", "203.0.113.78").field("text", story)).status).toBe(200);
  });
});

describe("insights and trends SQL", () => {
  it("insights count only real checks, with routes, verdicts and an hourly series", async () => {
    // This suite runs with mock providers, so its checks count only in mock mode; basic checks never do.
    const day = await queryInsights("day", { mock: true });
    const real = await count(sql`SELECT count(*) AS n FROM checks WHERE NOT is_seed AND coalesce(route, '') <> 'basic' AND created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')`);
    expect(day.totals.checks).toBe(real);
    expect(day.routes.reduce((s, r) => s + r.n, 0)).toBe(real);
    expect(day.series.reduce((s, b) => s + b.n, 0)).toBe(real);
    expect(day.series[0]!.t).toMatch(/T00:00$/);
    const month = await queryInsights("month", { mock: true });
    expect(month.series).toHaveLength(30);
    const res = await request(app()).get("/api/insights?range=week&lang=hi");
    expect(res.status).toBe(200);
    expect(res.body.series).toHaveLength(7);
  });

  it("live-test sample loads once, flagged, insights count it, and a newer sample adds only the missing rows (D-73, D-85)", async () => {
    expect(LIVE_SAMPLE.checks.length).toBe(18);
    expect(LIVE_SAMPLE.checks.every((c) => c.costInr > 0 && c.latencyMs > 1000)).toBe(true); // real runs, not mock
    expect(new Set(LIVE_SAMPLE.checks.map((c) => c.createdAt)).size).toBe(18); // timestamps are the match key
    // Same rows, dated within today (distinct seconds) so they fall inside today's window.
    const base = Date.now() - 60_000;
    const at = (i: number) => new Date(base + i * 1000).toISOString();
    const data = { checks: LIVE_SAMPLE.checks.map((c, i) => ({ ...c, createdAt: at(i) })), providerEvents: LIVE_SAMPLE.providerEvents.map((e, i) => ({ ...e, createdAt: at(i) })) };
    const before = await queryInsights("day");
    // An older server had only the first 6; the newer sample adds the other 12, then nothing.
    expect(await seedLiveSample({ checks: data.checks.slice(0, 6), providerEvents: data.providerEvents.slice(0, 27) })).toBe(6);
    expect(await seedLiveSample(data)).toBe(12);
    expect(await seedLiveSample(data)).toBe(0);
    const after = await queryInsights("day");
    expect(after.totals.checks - before.totals.checks).toBe(18);
    expect(after.totals.live_sample).toBe(18);
    expect(await count(sql`SELECT count(*) AS n FROM provider_events WHERE is_live_sample`)).toBe(LIVE_SAMPLE.providerEvents.length);
    expect(await count(sql`SELECT count(*) AS n FROM checks WHERE is_live_sample AND (redacted_text IS NOT NULL OR user_id IS NOT NULL)`)).toBe(0);
  });

  it("insights count only real AI checks: no basic checks, and mock data only in mock mode (D-86)", async () => {
    const before = await queryInsights("day");
    const beforeMock = await queryInsights("day", { mock: true });
    await db.execute(sql`INSERT INTO checks (scam_type, verdict, language, route, latency_ms, cost_inr, voice_provider) VALUES
      ('digital_arrest', 'likely_scam', 'en', 'basic', 20, 0, 'browser'),
      ('digital_arrest', 'scam', 'en', 'fast', 900, 0, 'mock'),
      ('otp_kyc', 'scam', 'hi', 'fast', 9000, 0.08, 'elevenlabs')`);
    await db.execute(sql`INSERT INTO provider_events (kind, provider, outcome, latency_ms) VALUES ('llm', 'mock', 'ok', 5)`);
    const after = await queryInsights("day");
    expect(after.totals.checks - before.totals.checks).toBe(1); // only the real AI check
    expect(after.routes.some((r) => r.route === "basic")).toBe(false);
    expect(after.providers.some((p) => p.provider === "mock")).toBe(false);
    const afterMock = await queryInsights("day", { mock: true });
    expect(afterMock.totals.checks - beforeMock.totals.checks).toBe(2); // + the mock check, still no basic
    expect(afterMock.providers.some((p) => p.provider === "mock")).toBe(true);
  });

  it("demo seed fills a year once; insights ignore it, trends include it", async () => {
    const before = await queryInsights("month");
    const n = await seedDemoTrends();
    expect(n).toBeGreaterThan(50_000);
    expect(await seedDemoTrends()).toBe(0); // runs once
    const after = await queryInsights("month");
    expect(after.totals.checks).toBe(before.totals.checks);
    const today = await countByType("day");
    const year = await countByType("year");
    expect(year.demoData).toBe(true);
    const sum = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);
    expect(sum(year.counts)).toBeGreaterThan(sum(today.counts));
    const res = await request(app()).get("/api/trends?range=week&topic=impersonation&lang=bn");
    expect(res.status).toBe(200);
    expect(res.body.items.every((i: { topic: string }) => i.topic === "impersonation")).toBe(true);
  });
});

describe("news store", () => {
  it("claims a day's run once and caches translations per language", async () => {
    const store = new PgNewsStore();
    const date = "2026-11-29";
    expect(await store.claimRun(date)).toBe(true);
    expect(await store.claimRun(date)).toBe(false);
    const inserted = await store.insertStories([
      {
        runDate: date,
        rank: 1,
        title: "Retired teacher loses ₹40 lakh in digital arrest scam",
        source: "Example News",
        googleUrl: `https://news.google.com/rss/articles/int-${Date.now()}`,
        articleUrl: null,
        imageUrl: null,
        publishedAt: new Date(),
        scamType: "digital_arrest",
        summary: { headline: "h", whatHappened: "w", howItWorked: "h", redFlags: ["r"], staySafe: ["s"], newTypeName: "" },
        model: "mock",
      },
    ] as Parameters<PgNewsStore["insertStories"]>[0]);
    expect(inserted).toBe(1);
    const [story] = await store.recent(new Date(Date.now() - 86_400_000), 5);
    expect(story).toBeDefined();
    const text: StoryText = { headline: "हिंदी", whatHappened: "w", howItWorked: "h", redFlags: ["r"], staySafe: ["s"], newTypeName: "" };
    await store.saveTranslations("hi", new Map([[story!.id, text]]), "mock");
    expect((await store.translations([story!.id], "hi")).get(story!.id)).toMatchObject({ headline: "हिंदी" });
    expect((await store.translations([story!.id], "ta")).size).toBe(0);
  });
});
