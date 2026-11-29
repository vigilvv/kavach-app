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

/** Pure: one event per AI call in a check's trace (each judge, and Claude for understand / writer / Opus). Skipped stages aren't calls. */
export function llmEventsFromTrace(trace: { judges: Array<{ provider: string; ok: boolean; latencyMs: number; error?: string }>; stages: Array<{ stage: string; status: string; latencyMs: number; model?: string; detail?: string }> }, mock: boolean): ProviderEventRow[] {
  const events: ProviderEventRow[] = trace.judges.map((j) => ({
    kind: "llm",
    provider: j.provider,
    outcome: j.ok ? "ok" : "error",
    detail: j.ok ? undefined : j.error,
    latencyMs: j.ok ? j.latencyMs : undefined,
  }));
  for (const s of trace.stages) {
    if (!["understand", "writer", "opus"].includes(s.stage) || s.status === "skipped") continue;
    events.push({
      kind: "llm",
      provider: mock || s.model?.startsWith("mock") ? "mock" : "anthropic",
      outcome: s.status === "ok" ? "ok" : "error",
      detail: s.status === "ok" ? undefined : `${s.stage}: ${s.detail ?? "failed"}`,
      latencyMs: s.status === "ok" ? s.latencyMs : undefined,
    });
  }
  return events;
}
