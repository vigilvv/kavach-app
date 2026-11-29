import { Router } from "express";
import { z } from "zod";
import { LANGUAGES, type LanguageCode } from "../config/languages.js";
import { TOPIC_IDS, type TopicId } from "../scams/taxonomy.js";
import { memoByKey } from "../lib/memo.js";
import { buildTrendItems, countByType, RANGES, topicList } from "../trends/service.js";

const Query = z.object({
  range: z.enum(RANGES).default("day"),
  topic: z.enum(TOPIC_IDS).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  lang: z.enum(LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]]).default("en"),
});

/** GET /api/trends?range=day|week|month|year&topic=&limit=&lang= → scam types sorted by number of checks. */
export function trendsRouter(ttlMs = 30_000) {
  const r = Router();
  // Counts change slowly; share one query per range for a few seconds.
  const counts = memoByKey(countByType, ttlMs);
  r.get("/trends", async (req, res) => {
    const q = Query.safeParse(req.query);
    if (!q.success) {
      res.status(400).json({ error: "invalid query", issues: q.error.issues.map((i) => i.path.join(".")) });
      return;
    }
    const { range, topic, limit, lang } = q.data;
    const { counts: byType, demoData } = await counts(range);
    const items = buildTrendItems(byType, lang, topic as TopicId | undefined, limit);
    res.set("Cache-Control", "public, max-age=60");
    res.json({ range, topic: topic ?? null, lang, demoData, total: Object.values(byType).reduce((a, b) => a + b, 0), items, topics: topicList(lang) });
  });
  return r;
}
