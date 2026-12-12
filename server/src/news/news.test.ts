import { memoryStores } from "../testing/memory.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { searchResultUrls } from "./claudeNews.js";
import { buildNewsQuery, buildRangeQuery, MAX_PHRASES, parseCandidates } from "./googleNews.js";
import { acceptPicks, istDate, runNewsBackfill, runNewsJob } from "./job.js";
import { MockNewsWriter } from "./mockNews.js";
import { NewsService, sampleCards } from "./service.js";
import { MemoryNewsStore } from "./store.js";
import { fetchPage, isPrivateAddress, ogImageFrom } from "./thumbnail.js";
import type { Candidate, PickResult } from "./types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = fs.readFileSync(path.join(here, "fixtures/google-news.xml"), "utf8");
const FIXTURE_NOW = new Date("2026-11-28T10:00:00Z");

const candidate = (i: number, title = `Story number ${i} about an online scam`): Candidate => ({
  title,
  source: "Paper",
  googleUrl: `https://news.google.com/rss/articles/C${i}`,
  publishedAt: new Date(FIXTURE_NOW.getTime() - i * 3_600_000),
});
const candidates = Array.from({ length: 6 }, (_, i) => candidate(i));

function jobDeps(store = new MemoryNewsStore(), writer = new MockNewsWriter(), list = candidates) {
  return { store, writer, perDay: 3, fetchCandidates: async () => list, findThumbnail: async () => "https://img.example/x.jpg", now: () => FIXTURE_NOW, log: () => {} };
}

describe("Google News RSS", () => {
  it("query: short OR list of quoted phrases with when:1d and no parentheses (Google drops when: otherwise)", () => {
    const q = buildNewsQuery();
    expect(q).toMatch(/ when:1d$/);
    expect(q).not.toMatch(/[()]/);
    expect(q.split(" OR ").length).toBeLessThanOrEqual(MAX_PHRASES);
  });

  it("parses the recorded feed: strips ' - Source', keeps Google links and dates", async () => {
    const c = await parseCandidates(FIXTURE, 10, FIXTURE_NOW);
    expect(c.length).toBe(6);
    expect(c[0]).toMatchObject({ source: "DD News", title: "RBI moves to protect customers in online fraud cases, seeks public feedback" });
    expect(c.every((x) => x.googleUrl.startsWith("https://news.google.com/rss/articles/"))).toBe(true);
    expect(c.every((x) => !x.title.endsWith(` - ${x.source}`))).toBe(true);
  });

  it("drops stories older than 36 h (backstop if Google ignores when:) and respects max", async () => {
    expect(await parseCandidates(FIXTURE, 10, new Date("2026-12-05T00:00:00Z"))).toEqual([]);
    expect((await parseCandidates(FIXTURE, 2, FIXTURE_NOW)).length).toBe(2);
  });

  it("removes near-duplicate headlines", async () => {
    const dup = FIXTURE.replace("</channel>", FIXTURE.match(/<item>[\s\S]*?<\/item>/)![0].replace(/articles\/[^?<]+/g, "articles/DUP") + "</channel>");
    expect((await parseCandidates(dup, 10, FIXTURE_NOW)).length).toBe(6);
  });
});

describe("thumbnails", () => {
  it("reads og:image (any attribute order), makes it absolute https", () => {
    expect(ogImageFrom(`<meta content="/img/a.jpg" property="og:image">`, "https://paper.in/story")).toBe("https://paper.in/img/a.jpg");
    expect(ogImageFrom(`<meta name="twitter:image" content="http://cdn.in/b.png?x=1&amp;y=2">`, "https://paper.in/")).toBe("https://cdn.in/b.png?x=1&y=2");
    expect(ogImageFrom(`<meta property="og:title" content="x">`, "https://paper.in/")).toBeNull();
  });

  it("blocks private and local addresses", async () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "142.250.1.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
    await expect(fetchPage("http://localhost:8080/")).rejects.toThrow(/private/);
    await expect(fetchPage("http://169.254.169.254/latest")).rejects.toThrow(/private/);
    await expect(fetchPage("file:///etc/passwd")).rejects.toThrow(/http/);
  });

  it("re-checks every redirect hop", async () => {
    const fake = (async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } })) as unknown as typeof fetch;
    await expect(fetchPage("https://8.8.8.8/", fake)).rejects.toThrow(/private/);
  });
});

describe("acceptPicks", () => {
  const base = (over: Partial<PickResult["stories"][number]>) => ({
    candidateIndex: 0,
    articleUrl: "https://paper.in/a",
    matchesHeadline: true,
    scamType: "digital_arrest" as const,
    text: { headline: "H", whatHappened: "W", howItWorked: "", redFlags: [], staySafe: [], newTypeName: "" },
    ...over,
  });
  const usage = { model: "m", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0, costUsd: 0 };

  it("keeps article links only if web search returned them; caps at perDay; skips bad indexes and repeats", () => {
    const pick: PickResult = {
      stories: [
        base({}),
        base({ candidateIndex: 0 }), // repeat
        base({ candidateIndex: 99 }), // no such candidate
        base({ candidateIndex: 1, articleUrl: "https://made-up.in/x" }), // not in search results
        base({ candidateIndex: 2, articleUrl: "javascript:alert(1)" }),
        base({ candidateIndex: 3 }),
      ],
      searchedUrls: new Set(["https://paper.in/a", "javascript:alert(1)"]),
      usage,
    };
    const out = acceptPicks(pick, candidates, 3);
    expect(out.map((o) => o.candidate.googleUrl)).toEqual([candidates[0]!.googleUrl, candidates[1]!.googleUrl, candidates[2]!.googleUrl]);
    expect(out.map((o) => o.articleUrl)).toEqual(["https://paper.in/a", null, null]);
  });

  it("drops stories whose article is about a different incident, names the link's publisher, and puts trusted outlets first", () => {
    const pick: PickResult = {
      stories: [
        base({ candidateIndex: 0, articleUrl: "https://the420.in/story" }), // aggregator
        base({ candidateIndex: 1, articleUrl: "https://www.thehindu.com/news/x", matchesHeadline: false }), // wrong incident
        base({ candidateIndex: 2, articleUrl: "https://timesofindia.indiatimes.com/city/y" }), // trusted
        base({ candidateIndex: 3, articleUrl: "" }), // no link: Google News page, candidate source
      ],
      searchedUrls: new Set(["https://the420.in/story", "https://www.thehindu.com/news/x", "https://timesofindia.indiatimes.com/city/y"]),
      usage,
    };
    const cands = candidates.map((c, i) => (i === 3 ? { ...c, source: "NDTV" } : c));
    const out = acceptPicks(pick, cands, 3);
    expect(out.map((o) => [o.source, o.trusted])).toEqual([
      ["The Times of India", true],
      ["NDTV", true],
      ["the420.in", false],
    ]);
  });

  it("collects URLs from web_search_tool_result blocks", () => {
    const content = [
      { type: "text", text: "x" },
      { type: "web_search_tool_result", content: [{ type: "web_search_result", url: "https://a.in/1" }, { type: "web_search_result", url: "https://b.in/2" }] },
      { type: "web_search_tool_result", content: { type: "web_search_tool_result_error", error_code: "unavailable" } },
    ];
    expect(searchResultUrls(content)).toEqual(["https://a.in/1", "https://b.in/2"]);
  });
});

describe("daily news job", () => {
  it("IST date rolls over at midnight India time, not UTC", () => {
    expect(istDate(new Date("2026-11-28T18:29:00Z"))).toBe("2026-11-28");
    expect(istDate(new Date("2026-11-28T18:31:00Z"))).toBe("2026-11-29");
  });

  it("stores up to NEWS_PER_DAY stories with summary and thumbnail, and runs only once a day", async () => {
    const deps = jobDeps();
    const first = await runNewsJob(deps);
    expect(first).toMatchObject({ ran: true, status: "done", picked: 3 });
    expect(deps.store.stories).toHaveLength(3);
    expect(deps.store.stories[0]).toMatchObject({ runDate: "2026-11-28", rank: 0, imageUrl: "https://img.example/x.jpg", articleUrl: "https://news.example/article-1" });
    expect(await runNewsJob(deps)).toEqual({ ran: false, reason: "already_ran" });
    expect(deps.writer.calls.pick).toBe(1);
  });

  it("skips headlines already covered this week", async () => {
    const deps = jobDeps();
    await runNewsJob(deps);
    deps.now = () => new Date(FIXTURE_NOW.getTime() + 86_400_000);
    let seen: Candidate[] = [];
    deps.writer = new MockNewsWriter({ pick: (c) => ((seen = c), { stories: [], searchedUrls: new Set(), usage: { model: "m", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0, costUsd: 0 } }) });
    await runNewsJob(deps);
    expect(seen.map((c) => c.googleUrl)).toEqual(candidates.slice(3).map((c) => c.googleUrl));
  });

  it("a failed run is retried only after an hour, at most 3 times a day", async () => {
    const store = new MemoryNewsStore();
    const deps = jobDeps(store, new MockNewsWriter({ pick: () => new Error("api down") }));
    expect(await runNewsJob(deps)).toMatchObject({ ran: true, status: "failed", detail: "api down" });
    expect(await runNewsJob(deps)).toEqual({ ran: false, reason: "already_ran" }); // too soon
    for (let i = 0; i < 2; i++) {
      store.runs.get("2026-11-28")!.startedAt -= 2 * 3_600_000;
      expect((await runNewsJob(deps)).ran).toBe(true);
    }
    store.runs.get("2026-11-28")!.startedAt -= 2 * 3_600_000;
    expect(await runNewsJob(deps)).toEqual({ ran: false, reason: "already_ran" }); // 3 attempts used
  });

  it("tells the writer which incidents are covered by Google headline and by our AI headline", async () => {
    const deps = jobDeps();
    await runNewsJob(deps);
    let covered: string[] = [];
    deps.writer = new MockNewsWriter({ pick: (_c, cov) => ((covered = cov), { stories: [], searchedUrls: new Set(), usage: { model: "m", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0, costUsd: 0 } }) });
    await runNewsJob({ ...deps, force: true });
    for (const s of deps.store.stories) expect(covered).toEqual(expect.arrayContaining([s.title, s.summary.headline]));
  });

  it("force picks more stories the same day, ranked after the ones already picked", async () => {
    const deps = jobDeps();
    await runNewsJob(deps);
    expect(await runNewsJob({ ...deps, force: true })).toMatchObject({ ran: true, status: "done", picked: 3 });
    expect(deps.store.stories.map((s) => s.rank)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(new Set(deps.store.stories.map((s) => s.googleUrl)).size).toBe(6);
  });

  it("does nothing without a configured writer", async () => {
    const writer = Object.assign(new MockNewsWriter(), { configured: false }) as MockNewsWriter;
    expect(await runNewsJob(jobDeps(undefined, writer))).toEqual({ ran: false, reason: "not_configured" });
  });
});

describe("news start date and backfill (D-85)", () => {
  it("NEWS_START_DATE: the daily pick waits until that IST day", async () => {
    const deps = { ...jobDeps(), startDate: "2026-11-29" };
    expect(await runNewsJob(deps)).toEqual({ ran: false, reason: "not_started" });
    expect(deps.writer.calls.pick).toBe(0);
    deps.now = () => new Date("2026-11-28T18:31:00Z"); // 29 Nov in India
    expect(await runNewsJob(deps)).toMatchObject({ ran: true, status: "done", picked: 3 });
  });

  it("a date-range query keeps the phrases and uses after/before", () => {
    const q = buildRangeQuery("2026-11-12", "2026-11-19");
    expect(q).toMatch(/"digital arrest"/);
    expect(q.endsWith("after:2026-11-12 before:2026-11-19")).toBe(true);
    expect(q).not.toMatch(/when:/);
  });

  it("picks the total over weekly windows, files stories under their publish day, skips repeats, records no daily run", async () => {
    const store = new MemoryNewsStore();
    const writer = new MockNewsWriter();
    const queries: string[] = [];
    const fetchCandidates = async (q: string) => {
      queries.push(q);
      const w = queries.length - 1;
      // 6 headlines a week, the first repeated from the week before.
      return Array.from({ length: 6 }, (_, i) => {
        const id = w > 0 && i === 0 ? (w - 1) * 6 + 1 : w * 6 + i;
        return { ...candidate(id), publishedAt: new Date(FIXTURE_NOW.getTime() - (w * 7 + 1) * 86_400_000 - i * 3_600_000) };
      });
    };
    const out = await runNewsBackfill({ store, writer, days: 28, total: 10, fetchCandidates, findThumbnail: async () => null, now: () => FIXTURE_NOW, log: () => {} });
    expect(queries).toHaveLength(4);
    expect(queries[0]).toMatch(/after:2026-10-31 before:2026-11-08$/); // oldest window first
    expect(queries[3]).toMatch(/after:2026-11-21 before:2026-11-29$/);
    expect(out.picked).toBe(10);
    expect(writer.calls.pick).toBe(4);
    expect(new Set(store.stories.map((s) => s.googleUrl)).size).toBe(10); // no repeats across weeks
    expect(store.stories.every((s) => s.runDate === istDate(s.publishedAt))).toBe(true);
    expect(await store.claimRun(istDate(FIXTURE_NOW))).toBe(true); // backfill didn't use up today's daily run
  });
});

describe("news list", () => {
  it("shows labelled sample stories (localised from the taxonomy) when there is no news yet", async () => {
    const svc = new NewsService({ store: new MemoryNewsStore(), writer: new MockNewsWriter(), now: () => FIXTURE_NOW });
    const hi = await svc.list("hi", 5);
    expect(hi).toMatchObject({ sample: true, translated: true });
    expect(hi.items).toHaveLength(5);
    expect(hi.items[0]).toMatchObject({ sample: true, lang: "hi", url: "https://cybercrime.gov.in" });
    expect(hi.items[0]!.staySafe.some((s) => s.includes("1930"))).toBe(true);
    expect(sampleCards("en", 3, "sextortion")[0]!.scamType).toBe("sextortion");
  });

  it("translates once per story + language, then serves from the cache", async () => {
    const deps = jobDeps();
    await runNewsJob(deps);
    const svc = new NewsService({ store: deps.store, writer: deps.writer, now: () => FIXTURE_NOW });
    const en = await svc.list("en", 5);
    expect(en.items[0]).toMatchObject({ lang: "en", sample: false, url: "https://news.example/article-1" });
    const ta = await svc.list("ta", 5);
    expect(ta.translated).toBe(true);
    expect(ta.items[0]!.headline.startsWith("[ta] ")).toBe(true);
    await svc.list("ta", 5);
    expect(deps.writer.calls.translate).toBe(1);
  });

  it("falls back to English (translated: false) when translation fails", async () => {
    const deps = jobDeps();
    await runNewsJob(deps);
    const svc = new NewsService({ store: deps.store, writer: new MockNewsWriter({ translate: new Error("down") }), now: () => FIXTURE_NOW });
    const bn = await svc.list("bn", 5);
    expect(bn.translated).toBe(false);
    expect(bn.items.every((i) => i.lang === "en")).toBe(true);
  });

  it("tops up a quiet week with older stories (e.g. seeded news on a fresh install)", async () => {
    const deps = jobDeps();
    await runNewsJob(deps);
    const later = new Date(FIXTURE_NOW.getTime() + 30 * 86_400_000);
    const svc = new NewsService({ store: deps.store, writer: deps.writer, now: () => later });
    const en = await svc.list("en", 5);
    expect(en).toMatchObject({ sample: false });
    expect(en.items).toHaveLength(3);
  });

  it("related news puts stories of the same scam type first; 'new' types carry their own name", async () => {
    const list = [candidate(0, "Retired teacher held in digital arrest for 3 days"), candidate(1, "Navy officer loses money in share investment scam"), candidate(2, "Strange new parking QR code trick")];
    const deps = jobDeps(undefined, undefined, list);
    await runNewsJob(deps);
    const svc = new NewsService({ store: deps.store, writer: deps.writer, now: () => FIXTURE_NOW });
    const related = await svc.list("en", 3, "investment_trading");
    expect(related.items[0]!.scamType).toBe("investment_trading");
    const fresh = related.items.find((i) => i.isNew)!;
    expect(fresh.scamTypeName).toBe("Mock new scam");
  });
});

describe("GET /api/news/week", () => {
  const env = loadEnv({ MOCK_PROVIDERS: "true" });
  const svc = new NewsService({ store: new MemoryNewsStore(), writer: new MockNewsWriter() });
  const app = createApp(env, { ...memoryStores(), news: svc });

  it("returns sample stories in the requested language", async () => {
    const res = await request(app).get("/api/news/week?lang=ta&limit=5");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ lang: "ta", sample: true });
    expect(res.body.items).toHaveLength(5);
  });

  it("validates the query", async () => {
    expect((await request(app).get("/api/news/week?lang=xx")).status).toBe(400);
    expect((await request(app).get("/api/news/week?type=other")).status).toBe(400);
    expect((await request(app).get("/api/news/week?limit=500")).status).toBe(400);
  });
});
