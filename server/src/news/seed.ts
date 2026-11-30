import { eq } from "drizzle-orm";
import type { LanguageCode } from "../config/languages.js";
import { db } from "../db/client.js";
import { newsStories, newsTranslations } from "../db/schema.js";
import seed from "./seed.json" with { type: "json" };
import type { NewsTypeId, StoryText } from "./types.js";

/** Real stories picked by the news job, with translations, shipped with the app (`news export`). */
export interface NewsSeed {
  exportedAt: string;
  stories: Array<{
    runDate: string;
    rank: number;
    title: string;
    source: string | null;
    googleUrl: string;
    articleUrl: string | null;
    imageUrl: string | null;
    publishedAt: string;
    scamType: NewsTypeId;
    summary: StoryText;
    model: string;
    translations: Partial<Record<LanguageCode, StoryText>>;
  }>;
}

export const NEWS_SEED = seed as NewsSeed;

/**
 * Load the shipped stories so the news section and /news page have real stories on a fresh install
 * (no keys needed) and on a new server. Idempotent: stories are matched by Google News URL, and
 * existing stories and translations are left as they are. Returns how many stories were added.
 */
export async function seedNews(data: NewsSeed = NEWS_SEED): Promise<number> {
  let added = 0;
  await db.transaction(async (tx) => {
    for (const s of data.stories) {
      const inserted = await tx
        .insert(newsStories)
        .values({
          runDate: s.runDate, rank: s.rank, title: s.title, source: s.source, googleUrl: s.googleUrl, articleUrl: s.articleUrl,
          imageUrl: s.imageUrl, publishedAt: new Date(s.publishedAt), scamType: s.scamType, summary: s.summary, model: s.model,
        })
        .onConflictDoNothing()
        .returning({ id: newsStories.id });
      if (inserted.length > 0) added++;
      const id = inserted[0]?.id ?? (await tx.select({ id: newsStories.id }).from(newsStories).where(eq(newsStories.googleUrl, s.googleUrl)))[0]?.id;
      if (id === undefined) continue;
      const rows = Object.entries(s.translations).map(([lang, content]) => ({ storyId: id, lang, content, model: s.model }));
      if (rows.length > 0) await tx.insert(newsTranslations).values(rows).onConflictDoNothing();
    }
  });
  return added;
}
