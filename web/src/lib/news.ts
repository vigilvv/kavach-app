import type { LanguageCode } from "@shared/languages";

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

export function formatNewsDate(iso: string | null, lang: LanguageCode): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat(`${lang}-IN`, { day: "numeric", month: "short" }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}
