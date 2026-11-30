import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    username: text("username").notNull(),
    passwordHash: text("password_hash").notNull(),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_username_idx").on(t.username)],
);

/**
 * One row per analysis. Anonymous checks store only anonymised fields
 * (scam_type, verdict, language, metrics). Redacted text is kept only for
 * logged-in users so they can see "My checks".
 */
export const checks = pgTable(
  "checks",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    scamType: text("scam_type").notNull(),
    verdict: text("verdict").notNull(),
    language: text("language").notNull(),
    tiersUsed: text("tiers_used").array().notNull().default([]),
    /** fast | opus | basic (null on rows from before 0003). */
    route: text("route"),
    latencyMs: integer("latency_ms").notNull().default(0),
    costInr: real("cost_inr").notNull().default(0),
    voiceProvider: text("voice_provider"),
    redactedText: text("redacted_text"),
    result: jsonb("result"),
    isSeed: boolean("is_seed").notNull().default(false),
    /** Real checks from our 30 Nov 2026 live test run, shipped with the app and loaded once (D-73). */
    isLiveSample: boolean("is_live_sample").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("checks_created_scam_idx").on(t.createdAt, t.scamType),
    index("checks_user_created_idx").on(t.userId, t.createdAt),
    // /insights reads real checks only; the demo seed is ~120k rows.
    index("checks_real_created_idx").on(t.createdAt).where(sql`NOT ${t.isSeed}`),
  ],
);

/**
 * Scam news (D-48): up to NEWS_PER_DAY stories a day, picked and summarised
 * (in English) by Haiku with web search from Google News RSS candidates.
 */
export const newsStories = pgTable(
  "news_stories",
  {
    id: serial("id").primaryKey(),
    /** IST date of the daily run that picked it (YYYY-MM-DD). */
    runDate: text("run_date").notNull(),
    rank: integer("rank").notNull(),
    /** Original headline from Google News. */
    title: text("title").notNull(),
    source: text("source"),
    googleUrl: text("google_url").notNull(),
    /** Publisher link, only if it appeared in Haiku's web search results. */
    articleUrl: text("article_url"),
    imageUrl: text("image_url"),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    /** Taxonomy id, or "new" for a kind of scam the taxonomy doesn't cover. */
    scamType: text("scam_type").notNull(),
    /** English summary: { headline, whatHappened, howItWorked, redFlags[], staySafe[], newTypeName }. */
    summary: jsonb("summary").notNull(),
    model: text("model").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("news_stories_google_url_idx").on(t.googleUrl), index("news_stories_published_idx").on(t.publishedAt)],
);

/** Summary translated into a UI language the first time someone opens it there. */
export const newsTranslations = pgTable(
  "news_translations",
  {
    storyId: integer("story_id")
      .notNull()
      .references(() => newsStories.id, { onDelete: "cascade" }),
    lang: text("lang").notNull(),
    content: jsonb("content").notNull(),
    model: text("model").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.storyId, t.lang] })],
);

/** One row per IST date: the daily news job runs at most once a day (retries a failed run a few times). */
export const newsRuns = pgTable("news_runs", {
  runDate: text("run_date").primaryKey(),
  status: text("status").notNull(), // running | done | failed
  attempts: integer("attempts").notNull().default(1),
  candidates: integer("candidates").notNull().default(0),
  picked: integer("picked").notNull().default(0),
  costUsd: real("cost_usd").notNull().default(0),
  detail: text("detail"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

/** Fixed-window counters; key is e.g. "check:ip:<hash>" or "check:user:<id>". */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

/** Generic key/value cache with TTL (news lists etc.); swappable for Redis later. */
export const cacheEntries = pgTable("cache_entries", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/** Voice/LLM provider outcomes (successes, failures, failovers) for /insights. */
export const providerEvents = pgTable(
  "provider_events",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(), // stt | tts | llm
    provider: text("provider").notNull(),
    outcome: text("outcome").notNull(), // ok | error | timeout | unsupported | failover
    detail: text("detail"),
    latencyMs: integer("latency_ms"),
    /** From the shipped live-run sample (D-73). */
    isLiveSample: boolean("is_live_sample").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("provider_events_created_idx").on(t.createdAt)],
);
