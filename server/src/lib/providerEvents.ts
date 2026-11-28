import { db } from "../db/client.js";
import { providerEvents } from "../db/schema.js";

export interface ProviderEventRow {
  kind: string;
  provider: string;
  outcome: string;
  detail?: string;
  latencyMs?: number;
}

/** Fire-and-forget: record provider outcomes for /insights. Never throws, never blocks a request. */
export function logProviderEvent(e: ProviderEventRow): void {
  if (e.outcome !== "ok") console.warn(`[provider] ${e.kind}/${e.provider} ${e.outcome}${e.detail ? `: ${e.detail}` : ""}`);
  void db
    .insert(providerEvents)
    .values({ kind: e.kind, provider: e.provider, outcome: e.outcome, detail: e.detail?.slice(0, 300), latencyMs: e.latencyMs })
    .catch((err: unknown) => console.warn("[provider] could not log event:", err instanceof Error ? err.message : err));
}
