import type { CheckResult } from "../analysis/pipeline.js";
import { db } from "../db/client.js";
import { checks } from "../db/schema.js";

/**
 * Fire-and-forget anonymous log for trends and /insights: scam type, verdict,
 * language, path, timing and cost. Never the story text (anonymous checks;
 * history for logged-in users comes in Step 6).
 */
export function logCheck(r: CheckResult): void {
  if (r.status !== "ok") return;
  void db
    .insert(checks)
    .values({
      scamType: r.scamType,
      verdict: r.verdict,
      language: r.transcript.language,
      tiersUsed: r.trace.stages.filter((s) => s.status === "ok").map((s) => s.stage),
      latencyMs: r.trace.totalLatencyMs,
      costInr: r.trace.costInr,
      voiceProvider: r.trace.voiceProvider,
    })
    .catch((err: unknown) => console.warn("[checks] could not log check:", err instanceof Error ? err.message : err));
}
