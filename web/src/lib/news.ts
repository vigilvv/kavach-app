import type { LanguageCode } from "@shared/languages";
import { useEffect, useState } from "react";

/** Mirrors server/src/news/service.ts NewsCard. */
export interface NewsItem {
  id: string;
  sample: boolean;
  headline: string;
  source: string | null;
  publishedAt: string | null;
  url: string;
  imageUrl: string | null;
  scamType: string;
  scamTypeName: string;
  isNew: boolean;
  icon: string;
  whatHappened: string;
  howItWorked: string;
  redFlags: string[];
  staySafe: string[];
  lang: LanguageCode;
}
export interface NewsList { lang: LanguageCode; items: NewsItem[]; sample: boolean; translated: boolean }

export async function fetchNews(p: { lang: LanguageCode; limit?: number; type?: string }, signal?: AbortSignal): Promise<NewsList> {
  const q = new URLSearchParams({ lang: p.lang, limit: String(p.limit ?? 5) });
  if (p.type && p.type !== "other") q.set("type", p.type);
  const res = await fetch(`/api/news/week?${q}`, { signal });
  if (!res.ok) throw new Error(`news ${res.status}`);
  return (await res.json()) as NewsList;
}

/** Session cache of news lists per (lang, limit, type), so switching back to a language is instant. */
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; data: NewsList }>();
const cacheKey = (p: { lang: LanguageCode; limit?: number; type?: string }) => `${p.lang}|${p.limit ?? 5}|${p.type ?? ""}`;
function cached(p: { lang: LanguageCode; limit?: number; type?: string }): NewsList | null {
  const hit = cache.get(cacheKey(p));
  return hit && Date.now() - hit.at < CACHE_TTL_MS ? hit.data : null;
}
async function fetchNewsCached(p: { lang: LanguageCode; limit?: number; type?: string }, signal?: AbortSignal): Promise<NewsList> {
  const hit = cached(p);
  if (hit) return hit;
  const data = await fetchNews(p, signal);
  cache.set(cacheKey(p), { at: Date.now(), data });
  return data;
}

/**
 * News in the site language. Translating takes a few seconds on a cold language, so while that
 * runs we show the English list (fast, no translation) and swap in the translated one when it lands.
 */
export function useNews(p: { lang: LanguageCode; limit?: number; type?: string }): NewsList | null {
  const { lang, limit, type } = p;
  const [data, setData] = useState<NewsList | null>(() => cached(p) ?? (lang !== "en" ? cached({ ...p, lang: "en" }) : null));

  useEffect(() => {
    const ac = new AbortController();
    const want = { lang, limit, type };
    const hit = cached(want);
    if (hit) {
      setData(hit);
      return () => ac.abort();
    }
    let done = false;
    if (lang !== "en") {
      const en = { ...want, lang: "en" as LanguageCode };
      const enHit = cached(en);
      if (enHit) setData(enHit);
      else fetchNewsCached(en, ac.signal).then((d) => { if (!done) setData(d); }).catch(() => {});
    }
    fetchNewsCached(want, ac.signal)
      .then((d) => { done = true; setData(d); })
      .catch(() => {});
    return () => ac.abort();
  }, [lang, limit, type]);

  return data;
}

export function formatNewsDate(iso: string | null, lang: LanguageCode): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat(`${lang}-IN`, { day: "numeric", month: "short" }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}
