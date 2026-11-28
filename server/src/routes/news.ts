import { Router } from "express";
import { z } from "zod";
import { LANGUAGES, type LanguageCode } from "../config/languages.js";
import type { NewsService } from "../news/service.js";
import { NEWS_TYPE_IDS } from "../news/types.js";

const Query = z.object({
  lang: z.enum(LANGUAGES.map((l) => l.code) as [LanguageCode, ...LanguageCode[]]).default("en"),
  limit: z.coerce.number().int().min(1).max(20).default(5),
  /** Related news for a result card: stories of this type first. */
  type: z.enum(NEWS_TYPE_IDS).optional(),
});

/** GET /api/news/week?lang=&limit=&type= → this week's scam stories (summaries included, in the UI language). */
export function newsRouter(news: NewsService) {
  const r = Router();
  r.get("/news/week", async (req, res) => {
    const q = Query.safeParse(req.query);
    if (!q.success) {
      res.status(400).json({ error: "invalid query", issues: q.error.issues.map((i) => i.path.join(".")) });
      return;
    }
    const list = await news.list(q.data.lang, q.data.limit, q.data.type);
    res.set("Cache-Control", list.translated ? "public, max-age=300" : "no-store");
    res.json({ lang: q.data.lang, ...list });
  });
  return r;
}
