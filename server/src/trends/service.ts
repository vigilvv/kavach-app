import { sql } from "drizzle-orm";
import type { LanguageCode } from "../config/languages.js";
import { db } from "../db/client.js";
import { contentFor } from "../scams/content.js";
import { SCAM_TYPES, TOPIC_IDS, type ScamTypeId, type TopicId } from "../scams/taxonomy.js";

export const RANGES = ["day", "week", "month", "year"] as const;
export type Range = (typeof RANGES)[number];

/** "day" = since midnight India time; the others are rolling windows. */
const SINCE: Record<Range, ReturnType<typeof sql>> = {
  day: sql`(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')`,
  week: sql`now() - interval '7 days'`,
  month: sql`now() - interval '30 days'`,
  year: sql`now() - interval '365 days'`,
};

export interface TrendItem {
  id: ScamTypeId;
  topic: TopicId;
  topicName: string;
  icon: string;
  highStakes: boolean;
  count: number;
  title: string;
  short: string;
  redFlags: string[];
  steps: string[];
}

/** Pure: counts → localised, filtered, sorted list (every scam type except "other", zeros included). */
export function buildTrendItems(counts: Partial<Record<string, number>>, lang: LanguageCode, topic?: TopicId, limit?: number): TrendItem[] {
  const c = contentFor(lang);
  const items = SCAM_TYPES.filter((t) => t.id !== "other" && (!topic || t.topic === topic)).map((t) => ({
    id: t.id,
    topic: t.topic,
    topicName: c.topics[t.topic],
    icon: t.icon,
    highStakes: t.highStakes,
    count: counts[t.id] ?? 0,
    ...c.types[t.id],
  }));
  items.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  return limit ? items.slice(0, limit) : items;
}

export function topicList(lang: LanguageCode) {
  const c = contentFor(lang);
  return TOPIC_IDS.filter((t) => t !== "other").map((id) => ({ id, name: c.topics[id] }));
}

export async function countByType(range: Range): Promise<{ counts: Record<string, number>; demoData: boolean }> {
  const rows = await db.execute<{ scam_type: string; n: number; seed: boolean }>(
    sql`SELECT scam_type, count(*)::int AS n, bool_or(is_seed) AS seed FROM checks WHERE created_at >= ${SINCE[range]} AND scam_type <> 'other' GROUP BY scam_type`,
  );
  const counts: Record<string, number> = {};
  let demoData = false;
  for (const r of rows.rows) {
    counts[r.scam_type] = r.n;
    demoData ||= r.seed;
  }
  return { counts, demoData };
}
