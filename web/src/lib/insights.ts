import type { LanguageCode } from "@shared/languages";

export type InsightRange = "day" | "week" | "month";
export type Route = "fast" | "opus" | "basic";

export interface Insights {
  range: InsightRange;
  timezone: string;
  generatedAt: string;
  totals: { checks: number; liveSampleChecks: number; avgLatencyMs: number | null; p50LatencyMs: number | null; p90LatencyMs: number | null; avgCostInr: number | null; totalCostInr: number };
  routes: Array<{ route: Route; count: number; share: number; avgLatencyMs: number | null; avgCostInr: number | null }>;
  verdicts: Array<{ verdict: "scam" | "likely_scam" | "unclear" | "likely_safe"; count: number; share: number }>;
  languages: Array<{ code: string; count: number; share: number }>;
  voice: Array<{ provider: string; count: number; share: number }>;
  scamTypes: Array<{ id: string; title: string; count: number }>;
  series: Array<{ t: string; count: number }>;
  providers: Array<{ kind: string; provider: string; total: number; ok: number; errors: number; failovers: number; successRate: number | null; avgLatencyMs: number | null }>;
}

export async function fetchInsights(range: InsightRange, lang: LanguageCode, signal?: AbortSignal): Promise<Insights> {
  const res = await fetch(`/api/insights?${new URLSearchParams({ range, lang })}`, { signal });
  if (!res.ok) throw new Error(`insights ${res.status}`);
  return (await res.json()) as Insights;
}
