import { Router } from "express";
import { z } from "zod";
import { LANGUAGES, type LanguageCode } from "../config/languages.js";
import { memoByKey } from "../lib/memo.js";
import { buildInsights, INSIGHT_RANGES, type InsightRange, type InsightRows } from "../insights/service.js";

const Query = z.object({
  range: z.enum(INSIGHT_RANGES).default("day"),
  lang: z.enum(LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]]).default("en"),
});

/** GET /api/insights?range=day|week|month&lang= → public, anonymous metrics (real checks only). */
export function insightsRouter(query: (range: InsightRange) => Promise<InsightRows>, ttlMs = 15_000) {
  const r = Router();
  // Short per-range cache: one set of queries serves every visitor for a few seconds (totals only, safe to share).
  const rowsFor = memoByKey(query, ttlMs);
  r.get("/insights", async (req, res) => {
    const q = Query.safeParse(req.query);
    if (!q.success) {
      res.status(400).json({ error: "invalid query", issues: q.error.issues.map((i) => i.path.join(".")) });
      return;
    }
    try {
      const rows = await rowsFor(q.data.range);
      res.set("Cache-Control", "public, max-age=30");
      res.json(buildInsights(q.data.range, rows, q.data.lang));
    } catch (err) {
      console.warn("[insights] query failed:", err instanceof Error ? err.message : err);
      res.status(503).json({ error: "insights unavailable" });
    }
  });
  return r;
}
