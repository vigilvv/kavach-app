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
    latencyMs: integer("latency_ms").notNull().default(0),
    costInr: real("cost_inr").notNull().default(0),
    voiceProvider: text("voice_provider"),
    redactedText: text("redacted_text"),
    result: jsonb("result"),
    isSeed: boolean("is_seed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("checks_created_scam_idx").on(t.createdAt, t.scamType),
    index("checks_user_created_idx").on(t.userId, t.createdAt),
  ],
);

export const newsItems = pgTable(
  "news_items",
  {
    id: serial("id").primaryKey(),
    url: text("url").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    imageUrl: text("image_url"),
    source: text("source"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    provider: text("provider").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("news_items_url_idx").on(t.url), index("news_items_published_idx").on(t.publishedAt)],
);

export const articleSummaries = pgTable("article_summaries", {
  newsItemId: integer("news_item_id")
    .primaryKey()
    .references(() => newsItems.id, { onDelete: "cascade" }),
  summary: jsonb("summary").notNull(),
  fromFullText: boolean("from_full_text").notNull(),
  model: text("model").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("provider_events_created_idx").on(t.createdAt)],
);
