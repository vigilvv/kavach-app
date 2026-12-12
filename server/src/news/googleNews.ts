import Parser from "rss-parser";
import type { Candidate } from "./types.js";

/**
 * Google News RSS search (no key). Precise phrases keep most off-topic "fraud"
 * stories (company fraud, food fraud…) out; Haiku filters the rest.
 * Checked 2026-11-28: quoted phrases joined by OR plus `when:1d` work, but
 * wrapping them in parentheses, or using more than ~10 phrases, makes Google
 * ignore `when:` (old stories return).
 */
const PHRASES = [
  "cyber fraud",
  "online fraud",
  "digital arrest",
  "UPI fraud",
  "online scam",
  "cyber scam",
  "OTP fraud",
  "investment scam",
  "job scam",
  "sextortion",
];
/** Above about 10 OR'd phrases Google drops `when:` (tested 2026-11-28), so keep the list short. */
export const MAX_PHRASES = 10;
/** Backstop in case Google ignores `when:` anyway. */
export const MAX_AGE_HOURS = 36;

export function buildNewsQuery(window = "1d"): string {
  return `${PHRASES.map((p) => `"${p}"`).join(" OR ")} when:${window}`;
}

/** A past date range (YYYY-MM-DD, `before` exclusive) for the one-off backfill. Checked 2026-12-12: works with the 10 phrases. */
export function buildRangeQuery(after: string, before: string): string {
  return `${PHRASES.map((p) => `"${p}"`).join(" OR ")} after:${after} before:${before}`;
}

export function googleNewsUrl(query: string): string {
  const q = new URLSearchParams({ q: query, hl: "en-IN", gl: "IN", ceid: "IN:en" });
  return `https://news.google.com/rss/search?${q}`;
}

type Item = { title?: string; link?: string; isoDate?: string; pubDate?: string; source?: string | { _?: string } };
const parser: Parser<object, Item> = new Parser({ customFields: { item: ["source"] } });

/** Google appends " - Source" to every title. */
function splitTitle(raw: string, source: string | null): string {
  const t = raw.trim();
  if (source && t.endsWith(` - ${source}`)) return t.slice(0, -(source.length + 3)).trim();
  return t;
}

export const dedupeKey = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").slice(0, 8).join(" ");

/** Pure: RSS XML → candidates in Google's order, duplicates removed. */
export async function parseCandidates(xml: string, max: number, now = new Date(), maxAgeHours = MAX_AGE_HOURS): Promise<Candidate[]> {
  const feed = await parser.parseString(xml);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const it of feed.items) {
    if (!it.title || !it.link?.startsWith("https://news.google.com/")) continue;
    const source = (typeof it.source === "string" ? it.source : it.source?._)?.trim() || null;
    const title = splitTitle(it.title, source);
    const key = dedupeKey(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const date = new Date(it.isoDate ?? it.pubDate ?? "");
    if (Number.isNaN(date.getTime()) || now.getTime() - date.getTime() > maxAgeHours * 3_600_000) continue;
    out.push({ title, source, googleUrl: it.link, publishedAt: date });
    if (out.length >= max) break;
  }
  return out;
}

export async function fetchCandidates(max = 15, fetchImpl: typeof fetch = fetch, query = buildNewsQuery(), maxAgeHours = MAX_AGE_HOURS): Promise<Candidate[]> {
  const res = await fetchImpl(googleNewsUrl(query), {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; KavachNews/0.1)" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Google News RSS returned ${res.status}`);
  return parseCandidates(await res.text(), max, new Date(), maxAgeHours);
}
