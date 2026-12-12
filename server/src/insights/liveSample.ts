import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import sample from "./liveSample.json" with { type: "json" };

export interface LiveSample {
  checks: Array<{ scamType: string; verdict: string; language: string; tiersUsed: string[]; route: string | null; latencyMs: number; costInr: number; voiceProvider: string | null; createdAt: string }>;
  providerEvents: Array<{ kind: string; provider: string; outcome: string; latencyMs: number | null; createdAt: string }>;
}

export const LIVE_SAMPLE = sample as LiveSample;

/**
 * Load the real checks from our live tests (30 Nov and 12 Dec 2026; D-73, D-85), so /insights isn't empty
 * on a fresh install or a new server. Anonymous (no text, no user), flagged is_live_sample and shown
 * with a note. Adds only the sample rows a database doesn't have yet (matched by their real timestamp),
 * so a server seeded with an older sample picks up the new rows. Returns how many checks were added.
 */
export async function seedLiveSample(data: LiveSample = LIVE_SAMPLE): Promise<number> {
  let added = 0;
  await db.transaction(async (tx) => {
    for (const c of data.checks) {
      const r = await tx.execute(sql`INSERT INTO checks (scam_type, verdict, language, tiers_used, route, latency_ms, cost_inr, voice_provider, is_live_sample, created_at)
        SELECT ${c.scamType}, ${c.verdict}, ${c.language}, string_to_array(${c.tiersUsed.join(",")}, ','), ${c.route}, ${c.latencyMs}, ${c.costInr}, ${c.voiceProvider}, true, ${c.createdAt}
        WHERE NOT EXISTS (SELECT 1 FROM checks WHERE is_live_sample AND created_at = ${c.createdAt})`);
      added += r.rowCount ?? 0;
    }
    for (const e of data.providerEvents) {
      await tx.execute(sql`INSERT INTO provider_events (kind, provider, outcome, latency_ms, is_live_sample, created_at)
        SELECT ${e.kind}, ${e.provider}, ${e.outcome}, ${e.latencyMs}, true, ${e.createdAt}
        WHERE NOT EXISTS (SELECT 1 FROM provider_events WHERE is_live_sample AND created_at = ${e.createdAt} AND provider = ${e.provider} AND kind = ${e.kind})`);
    }
  });
  return added;
}
