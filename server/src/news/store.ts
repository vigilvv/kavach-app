import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { LanguageCode } from "../config/languages.js";
import { db } from "../db/client.js";
import { newsRuns, newsStories, newsTranslations } from "../db/schema.js";
import type { NewsTypeId, StoryText } from "./types.js";

export interface StoredStory {
  id: number;
  runDate: string;
  rank: number;
  title: string;
  source: string | null;
  googleUrl: string;
  articleUrl: string | null;
  imageUrl: string | null;
  publishedAt: Date;
  scamType: NewsTypeId;
  summary: StoryText;
  model: string;
}

export type NewStory = Omit<StoredStory, "id">;

export interface RunResult {
  status: "done" | "failed";
  candidates: number;
  picked: number;
  costUsd: number;
  detail?: string;
}

/** Persistence for the news job; Postgres in the app, in-memory in tests. */
export interface NewsStore {
  /** Claim today's run. False if it already ran (or is running, or failed too often). */
  claimRun(runDate: string): Promise<boolean>;
  finishRun(runDate: string, r: RunResult): Promise<void>;
  /** Stories published since `since`, newest first. */
  recent(since: Date, limit: number): Promise<StoredStory[]>;
  /** The newest stories whatever their age (tops up a quiet week, e.g. a fresh install with seeded news). */
  latest(limit: number): Promise<StoredStory[]>;
  insertStories(stories: NewStory[]): Promise<number>;
  translations(ids: number[], lang: LanguageCode): Promise<Map<number, StoryText>>;
  saveTranslations(lang: LanguageCode, texts: Map<number, StoryText>, model: string): Promise<void>;
}

/** A failed or stuck run may be retried after an hour, up to 3 attempts a day. */
export const MAX_ATTEMPTS = 3;

export class PgNewsStore implements NewsStore {
  async claimRun(runDate: string): Promise<boolean> {
    const rows = await db.execute(sql`
      INSERT INTO news_runs (run_date, status, attempts, started_at) VALUES (${runDate}, 'running', 1, now())
      ON CONFLICT (run_date) DO UPDATE SET status = 'running', attempts = news_runs.attempts + 1, started_at = now(), finished_at = NULL, detail = NULL
      WHERE news_runs.attempts < ${MAX_ATTEMPTS} AND news_runs.started_at < now() - interval '1 hour'
        AND (news_runs.status = 'failed' OR news_runs.status = 'running')
      RETURNING run_date`);
    return rows.rows.length > 0;
  }

  async finishRun(runDate: string, r: RunResult): Promise<void> {
    await db
      .update(newsRuns)
      .set({ status: r.status, candidates: r.candidates, picked: r.picked, costUsd: r.costUsd, detail: r.detail ?? null, finishedAt: new Date() })
      .where(eq(newsRuns.runDate, runDate));
  }

  async recent(since: Date, limit: number): Promise<StoredStory[]> {
    const rows = await db
      .select()
      .from(newsStories)
      .where(gte(newsStories.publishedAt, since))
      .orderBy(desc(newsStories.runDate), newsStories.rank)
      .limit(limit);
    return rows.map((r) => ({ ...r, scamType: r.scamType as NewsTypeId, summary: r.summary as StoryText }));
  }

  async latest(limit: number): Promise<StoredStory[]> {
    const rows = await db.select().from(newsStories).orderBy(desc(newsStories.runDate), newsStories.rank).limit(limit);
    return rows.map((r) => ({ ...r, scamType: r.scamType as NewsTypeId, summary: r.summary as StoryText }));
  }

  async insertStories(stories: NewStory[]): Promise<number> {
    if (stories.length === 0) return 0;
    const rows = await db.insert(newsStories).values(stories).onConflictDoNothing().returning({ id: newsStories.id });
    return rows.length;
  }

  async translations(ids: number[], lang: LanguageCode): Promise<Map<number, StoryText>> {
    if (ids.length === 0) return new Map();
    const rows = await db
      .select()
      .from(newsTranslations)
      .where(and(inArray(newsTranslations.storyId, ids), eq(newsTranslations.lang, lang)));
    return new Map(rows.map((r) => [r.storyId, r.content as StoryText]));
  }

  async saveTranslations(lang: LanguageCode, texts: Map<number, StoryText>, model: string): Promise<void> {
    if (texts.size === 0) return;
    await db
      .insert(newsTranslations)
      .values([...texts].map(([storyId, content]) => ({ storyId, lang, content, model })))
      .onConflictDoNothing();
  }
}

/** In-memory store with the same rules (tests). */
export class MemoryNewsStore implements NewsStore {
  runs = new Map<string, { status: string; attempts: number; startedAt: number } & Partial<Omit<RunResult, "status">>>();
  stories: StoredStory[] = [];
  trans = new Map<string, StoryText>();
  private nextId = 1;

  async claimRun(runDate: string) {
    const r = this.runs.get(runDate);
    if (!r) {
      this.runs.set(runDate, { status: "running", attempts: 1, startedAt: Date.now() });
      return true;
    }
    const retry = r.attempts < MAX_ATTEMPTS && Date.now() - r.startedAt > 3_600_000 && (r.status === "failed" || r.status === "running");
    if (!retry) return false;
    Object.assign(r, { status: "running", attempts: r.attempts + 1, startedAt: Date.now() });
    return true;
  }

  async finishRun(runDate: string, res: RunResult) {
    Object.assign(this.runs.get(runDate)!, res);
  }

  async recent(since: Date, limit: number) {
    return this.stories
      .filter((s) => s.publishedAt >= since)
      .sort((a, b) => b.runDate.localeCompare(a.runDate) || a.rank - b.rank)
      .slice(0, limit);
  }

  async latest(limit: number) {
    return [...this.stories].sort((a, b) => b.runDate.localeCompare(a.runDate) || a.rank - b.rank).slice(0, limit);
  }

  async insertStories(stories: NewStory[]) {
    let n = 0;
    for (const s of stories) {
      if (this.stories.some((x) => x.googleUrl === s.googleUrl)) continue;
      this.stories.push({ ...s, id: this.nextId++ });
      n++;
    }
    return n;
  }

  async translations(ids: number[], lang: LanguageCode) {
    const out = new Map<number, StoryText>();
    for (const id of ids) {
      const t = this.trans.get(`${id}:${lang}`);
      if (t) out.set(id, t);
    }
    return out;
  }

  async saveTranslations(lang: LanguageCode, texts: Map<number, StoryText>) {
    for (const [id, t] of texts) if (!this.trans.has(`${id}:${lang}`)) this.trans.set(`${id}:${lang}`, t);
  }
}
