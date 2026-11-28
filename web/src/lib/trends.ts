import type { LanguageCode } from "@shared/languages";

export type Range = "day" | "week" | "month" | "year";
export interface TrendItem {
  id: string; topic: string; topicName: string; icon: string; highStakes: boolean; count: number;
  title: string; short: string; redFlags: string[]; steps: string[];
}
export interface Trends { range: Range; demoData: boolean; total: number; items: TrendItem[]; topics: Array<{ id: string; name: string }> }

export async function fetchTrends(p: { range: Range; lang: LanguageCode; topic?: string; limit?: number }, signal?: AbortSignal): Promise<Trends> {
  const q = new URLSearchParams({ range: p.range, lang: p.lang });
  if (p.topic) q.set("topic", p.topic);
  if (p.limit) q.set("limit", String(p.limit));
  const res = await fetch(`/api/trends?${q}`, { signal });
  if (!res.ok) throw new Error(`trends ${res.status}`);
  return (await res.json()) as Trends;
}
