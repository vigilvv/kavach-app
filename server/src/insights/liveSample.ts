import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import sample from "./liveSample.json" with { type: "json" };

export interface LiveSample {
  checks: Array<{ scamType: string; verdict: string; language: string; tiersUsed: string[]; route: string | null; latencyMs: number; costInr: number; voiceProvider: string | null; createdAt: string }>;
  providerEvents: Array<{ kind: string; provider: string; outcome: string; latencyMs: number | null; createdAt: string }>;
}

export const LIVE_SAMPLE = sample as LiveSample;

/**
 * Load the real checks from our 30 Nov 2026 live test run (D-73), so /insights isn't empty on a
 * fresh install or a new server. Anonymous (no text, no user), flagged is_live_sample and shown
 * with a note. Runs once: skipped if any sample rows exist.
 */
export async function seedLiveSample(data: LiveSample = LIVE_SAMPLE): Promise<number> {
  const existing = await db.execute<{ e: boolean }>(sql`SELECT EXISTS (SELECT 1 FROM checks WHERE is_live_sample) AS e`);
  if (existing.rows[0]?.e || data.checks.length === 0) return 0;
  await db.transaction(async (tx) => {
    for (const c of data.checks) {
      await tx.execute(sql`INSERT INTO checks (scam_type, verdict, language, tiers_used, route, latency_ms, cost_inr, voice_provider, is_live_sample, created_at)
        VALUES (${c.scamType}, ${c.verdict}, ${c.language}, string_to_array(${c.tiersUsed.join(",")}, ','), ${c.route}, ${c.latencyMs}, ${c.costInr}, ${c.voiceProvider}, true, ${c.createdAt})`);
    }
    for (const e of data.providerEvents) {
      await tx.execute(sql`INSERT INTO provider_events (kind, provider, outcome, latency_ms, is_live_sample, created_at)
        VALUES (${e.kind}, ${e.provider}, ${e.outcome}, ${e.latencyMs}, true, ${e.createdAt})`);
    }
  });
  return data.checks.length;
}
