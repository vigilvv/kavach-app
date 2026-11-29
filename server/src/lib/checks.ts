import { and, desc, eq } from "drizzle-orm";
import type { CheckResult } from "../analysis/pipeline.js";
import { db } from "../db/client.js";
import { checks } from "../db/schema.js";

/** What "My checks" shows; only kept for logged-in users. Text is already redacted. */
export interface SavedCheck {
  card: CheckResult["reply"]["card"];
  said: string;
  saidLang: string;
  followUpQuestion: string | null;
}

export interface HistoryItem extends SavedCheck {
  id: number;
  createdAt: string;
  verdict: string;
  scamType: string;
}

/**
 * Every check is logged anonymously for trends and /insights (scam type,
 * verdict, language, path, timing, cost). For a logged-in user the redacted
 * story and the result card are kept too, so "My checks" can show them.
 */
export interface CheckLog {
  log(r: CheckResult, userId?: number): void;
  list(userId: number, limit: number): Promise<HistoryItem[]>;
  remove(userId: number, id: number): Promise<boolean>;
}

const saved = (r: CheckResult): SavedCheck => ({ card: r.reply.card, said: r.transcript.native, saidLang: r.transcript.language, followUpQuestion: r.followUpQuestion });

export class PgCheckLog implements CheckLog {
  log(r: CheckResult, userId?: number): void {
    if (r.status !== "ok") return;
    void db
      .insert(checks)
      .values({
        userId: userId ?? null,
        scamType: r.scamType,
        verdict: r.verdict,
        language: r.transcript.language,
        tiersUsed: r.trace.stages.filter((s) => s.status === "ok").map((s) => s.stage),
        route: r.trace.route,
        latencyMs: r.trace.totalLatencyMs,
        costInr: r.trace.costInr,
        voiceProvider: r.trace.voiceProvider,
        redactedText: userId ? r.transcript.native : null,
        result: userId ? saved(r) : null,
      })
      .catch((err: unknown) => console.warn("[checks] could not log check:", err instanceof Error ? err.message : err));
  }

  async list(userId: number, limit: number): Promise<HistoryItem[]> {
    const rows = await db
      .select({ id: checks.id, createdAt: checks.createdAt, verdict: checks.verdict, scamType: checks.scamType, result: checks.result })
      .from(checks)
      .where(eq(checks.userId, userId))
      .orderBy(desc(checks.createdAt))
      .limit(limit);
    return rows
      .filter((r) => r.result)
      .map((r) => ({ id: r.id, createdAt: r.createdAt.toISOString(), verdict: r.verdict, scamType: r.scamType, ...(r.result as SavedCheck) }));
  }

  /** Deleting keeps the anonymous counts for trends but drops the user link, text and card. */
  async remove(userId: number, id: number): Promise<boolean> {
    const rows = await db
      .update(checks)
      .set({ userId: null, redactedText: null, result: null })
      .where(and(eq(checks.id, id), eq(checks.userId, userId)))
      .returning({ id: checks.id });
    return rows.length > 0;
  }
}

export class MemoryCheckLog implements CheckLog {
  rows: Array<HistoryItem & { userId: number | null }> = [];
  logged: CheckResult[] = [];

  log(r: CheckResult, userId?: number) {
    this.logged.push(r);
    if (r.status !== "ok" || !userId) return;
    this.rows.unshift({ id: this.rows.length + 1, userId, createdAt: new Date().toISOString(), verdict: r.verdict, scamType: r.scamType, ...saved(r) });
  }

  async list(userId: number, limit: number) {
    return this.rows.filter((r) => r.userId === userId).slice(0, limit).map(({ userId: _u, ...rest }) => rest);
  }

  async remove(userId: number, id: number) {
    const r = this.rows.find((x) => x.id === id && x.userId === userId);
    if (!r) return false;
    r.userId = null;
    return true;
  }
}
