import { sql } from "drizzle-orm";
import type { LanguageCode } from "../config/languages.js";
import { db } from "../db/client.js";
import { contentFor } from "../scams/content.js";
import { SCAM_TYPES, type ScamTypeId } from "../scams/taxonomy.js";

/**
 * Public, read-only metrics for /insights. Counts only real AI checks: demo seed rows
 * (made-up latency and cost) and no-AI basic checks are excluded, and so is mock-provider
 * test data unless the server itself runs with mock providers (D-86). Anonymous
 * aggregates only: no text, no users, no IPs.
 */
export const INSIGHT_RANGES = ["day", "week", "month"] as const;
export type InsightRange = (typeof INSIGHT_RANGES)[number];

export const ROUTES = ["fast", "opus"] as const;
export type Route = (typeof ROUTES)[number];
const VERDICTS = ["scam", "likely_scam", "unclear", "likely_safe"] as const;

const TZ = "Asia/Kolkata";
const DAYS: Record<InsightRange, number> = { day: 0, week: 6, month: 29 };

/** Raw rows from the database (or a test). */
export interface InsightRows {
  totals: { checks: number; live_sample: number; avg_latency: number | null; p50_latency: number | null; p90_latency: number | null; avg_cost: number | null; total_cost: number | null };
  routes: Array<{ route: string; n: number; avg_latency: number | null; avg_cost: number | null }>;
  verdicts: Array<{ verdict: string; n: number }>;
  languages: Array<{ language: string; n: number }>;
  voice: Array<{ provider: string | null; n: number }>;
  scamTypes: Array<{ scam_type: string; n: number }>;
  series: Array<{ t: string; n: number }>;
  providers: Array<{ kind: string; provider: string; outcome: string; n: number; avg_latency: number | null }>;
}

export interface ProviderHealth {
  kind: string;
  provider: string;
  total: number;
  ok: number;
  errors: number;
  failovers: number;
  /** Share of calls that succeeded (0–1), null if none. */
  successRate: number | null;
  avgLatencyMs: number | null;
}

export interface Insights {
  range: InsightRange;
  timezone: string;
  generatedAt: string;
  totals: { checks: number; /** How many of these are the shipped 30 Nov live-run sample (D-73). */ liveSampleChecks: number; avgLatencyMs: number | null; p50LatencyMs: number | null; p90LatencyMs: number | null; avgCostInr: number | null; totalCostInr: number };
  routes: Array<{ route: Route; count: number; share: number; avgLatencyMs: number | null; avgCostInr: number | null }>;
  verdicts: Array<{ verdict: string; count: number; share: number }>;
  languages: Array<{ code: string; count: number; share: number }>;
  voice: Array<{ provider: string; count: number; share: number }>;
  scamTypes: Array<{ id: string; title: string; count: number }>;
  /** IST buckets: hours for "day", days otherwise; zeros included. */
  series: Array<{ t: string; count: number }>;
  providers: ProviderHealth[];
}

const round = (v: number | null | undefined, d = 0) => (v == null || Number.isNaN(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const share = (n: number, total: number) => (total ? Math.round((n / total) * 1000) / 1000 : 0);

/** Pure: database rows → API response (shares, fixed order, localised scam-type titles, provider success rates). */
export function buildInsights(range: InsightRange, rows: InsightRows, lang: LanguageCode, now = new Date()): Insights {
  const total = rows.totals.checks;
  const byRoute = new Map(rows.routes.map((r) => [r.route, r]));
  const byVerdict = new Map(rows.verdicts.map((v) => [v.verdict, v.n]));
  const titles = contentFor(lang).types as Record<string, { title: string }>;

  const providers = new Map<string, ProviderHealth & { latencySum: number; latencyN: number }>();
  for (const e of rows.providers) {
    const key = `${e.kind}:${e.provider}`;
    const p = providers.get(key) ?? { kind: e.kind, provider: e.provider, total: 0, ok: 0, errors: 0, failovers: 0, successRate: null, avgLatencyMs: null, latencySum: 0, latencyN: 0 };
    p.total += e.n;
    if (e.outcome === "ok") {
      p.ok += e.n;
      if (e.avg_latency != null) {
        p.latencySum += e.avg_latency * e.n;
        p.latencyN += e.n;
      }
    } else if (e.outcome === "failover") p.failovers += e.n;
    else p.errors += e.n;
    providers.set(key, p);
  }

  return {
    range,
    timezone: TZ,
    generatedAt: now.toISOString(),
    totals: {
      checks: total,
      liveSampleChecks: rows.totals.live_sample ?? 0,
      avgLatencyMs: round(rows.totals.avg_latency),
      p50LatencyMs: round(rows.totals.p50_latency),
      p90LatencyMs: round(rows.totals.p90_latency),
      avgCostInr: round(rows.totals.avg_cost, 3),
      totalCostInr: round(rows.totals.total_cost, 2) ?? 0,
    },
    routes: ROUTES.map((route) => {
      const r = byRoute.get(route);
      return { route, count: r?.n ?? 0, share: share(r?.n ?? 0, total), avgLatencyMs: round(r?.avg_latency), avgCostInr: round(r?.avg_cost, 3) };
    }),
    verdicts: VERDICTS.map((verdict) => ({ verdict, count: byVerdict.get(verdict) ?? 0, share: share(byVerdict.get(verdict) ?? 0, total) })),
    languages: [...rows.languages].sort((a, b) => b.n - a.n).map((l) => ({ code: l.language, count: l.n, share: share(l.n, total) })),
    voice: [...rows.voice].sort((a, b) => b.n - a.n).map((v) => ({ provider: v.provider ?? "browser", count: v.n, share: share(v.n, total) })),
    scamTypes: [...rows.scamTypes]
      .filter((s) => s.scam_type !== "other" && SCAM_TYPES.some((t) => t.id === s.scam_type))
      .sort((a, b) => b.n - a.n)
      .slice(0, 5)
      .map((s) => ({ id: s.scam_type, title: titles[s.scam_type as ScamTypeId]?.title ?? s.scam_type, count: s.n })),
    series: rows.series.map((s) => ({ t: s.t, count: s.n })),
    providers: [...providers.values()]
      .map(({ latencySum, latencyN, ...p }) => ({ ...p, successRate: p.total ? Math.round((p.ok / p.total) * 1000) / 1000 : null, avgLatencyMs: latencyN ? Math.round(latencySum / latencyN) : null }))
      .sort((a, b) => a.kind.localeCompare(b.kind) || b.total - a.total),
  };
}

/** Start of the window: midnight India time today, minus 6 or 29 days for week / month. */
const since = (range: InsightRange) =>
  sql`((date_trunc('day', now() AT TIME ZONE ${TZ}) - make_interval(days => ${DAYS[range]})) AT TIME ZONE ${TZ})`;

/** Old rows (before the route column) get their route from the stages that ran. */
const ROUTE_EXPR = sql`coalesce(route, CASE WHEN 'opus' = ANY(tiers_used) THEN 'opus' WHEN 'basic_check' = ANY(tiers_used) THEN 'basic' ELSE 'fast' END)`;

export async function queryInsights(range: InsightRange, opts: { mock?: boolean } = {}): Promise<InsightRows> {
  const from = since(range);
  // Real AI checks cost something; mock runs cost ₹0 and use the "mock" voice provider.
  const realOnly = opts.mock ? sql`` : sql` AND cost_inr > 0 AND coalesce(voice_provider, '') <> 'mock'`;
  const where = sql`NOT is_seed AND created_at >= ${from} AND ${ROUTE_EXPR} <> 'basic'${realOnly}`;
  const eventsWhere = opts.mock ? sql`created_at >= ${from}` : sql`created_at >= ${from} AND provider <> 'mock'`;
  const unit = range === "day" ? "hour" : "day";
  const step = range === "day" ? sql`interval '1 hour'` : sql`interval '1 day'`;
  const fmt = range === "day" ? "YYYY-MM-DD\"T\"HH24:00" : "YYYY-MM-DD";

  const [totals, routes, verdicts, languages, voice, scamTypes, series, providers] = await Promise.all([
    db.execute(sql`SELECT count(*)::int AS checks, (count(*) FILTER (WHERE is_live_sample))::int AS live_sample, avg(latency_ms)::float8 AS avg_latency,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY latency_ms)::float8 AS p50_latency,
        percentile_cont(0.9) WITHIN GROUP (ORDER BY latency_ms)::float8 AS p90_latency,
        avg(cost_inr)::float8 AS avg_cost, sum(cost_inr)::float8 AS total_cost
      FROM checks WHERE ${where}`),
    db.execute(sql`SELECT ${ROUTE_EXPR} AS route, count(*)::int AS n, avg(latency_ms)::float8 AS avg_latency, avg(cost_inr)::float8 AS avg_cost FROM checks WHERE ${where} GROUP BY 1`),
    db.execute(sql`SELECT verdict, count(*)::int AS n FROM checks WHERE ${where} GROUP BY 1`),
    db.execute(sql`SELECT language, count(*)::int AS n FROM checks WHERE ${where} GROUP BY 1`),
    db.execute(sql`SELECT voice_provider AS provider, count(*)::int AS n FROM checks WHERE ${where} GROUP BY 1`),
    db.execute(sql`SELECT scam_type, count(*)::int AS n FROM checks WHERE ${where} GROUP BY 1`),
    db.execute(sql`SELECT to_char(b.t, ${fmt}) AS t, coalesce(x.n, 0)::int AS n
      FROM generate_series(date_trunc('day', now() AT TIME ZONE ${TZ}) - make_interval(days => ${DAYS[range]}), date_trunc(${unit}, now() AT TIME ZONE ${TZ}), ${step}) AS b(t)
      LEFT JOIN (SELECT date_trunc(${unit}, created_at AT TIME ZONE ${TZ}) AS t, count(*) AS n FROM checks WHERE ${where} GROUP BY 1) x ON x.t = b.t
      ORDER BY b.t`),
    db.execute(sql`SELECT kind, provider, outcome, count(*)::int AS n, avg(latency_ms)::float8 AS avg_latency FROM provider_events WHERE ${eventsWhere} GROUP BY 1, 2, 3`),
  ]);

  return {
    totals: (totals.rows[0] as unknown as InsightRows["totals"]) ?? { checks: 0, live_sample: 0, avg_latency: null, p50_latency: null, p90_latency: null, avg_cost: null, total_cost: null },
    routes: routes.rows as unknown as InsightRows["routes"],
    verdicts: verdicts.rows as unknown as InsightRows["verdicts"],
    languages: languages.rows as unknown as InsightRows["languages"],
    voice: voice.rows as unknown as InsightRows["voice"],
    scamTypes: scamTypes.rows as unknown as InsightRows["scamTypes"],
    series: series.rows as unknown as InsightRows["series"],
    providers: providers.rows as unknown as InsightRows["providers"],
  };
}
