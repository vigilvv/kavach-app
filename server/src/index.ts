import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { pool } from "./db/client.js";
import { runMigrations, waitForDb } from "./db/migrate.js";
import { buildStatus } from "./routes/status.js";
import { PgUserStore, seedFullAccessUser } from "./auth/users.js";
import { PgRateLimitStore } from "./limits/rateLimit.js";
import { createNews } from "./news/index.js";
import { seedNews } from "./news/seed.js";
import { seedLiveSample } from "./insights/liveSample.js";
import { seedDemoTrends } from "./trends/seed.js";

async function main() {
  await waitForDb();
  await runMigrations();
  if (env.SEED_DEMO_TRENDS) {
    const t0 = Date.now();
    const n = await seedDemoTrends().catch((err: unknown) => (console.warn("[seed] demo trends failed:", err instanceof Error ? err.message : err), 0));
    if (n) console.log(`[seed] inserted ${n} demo checks for trends in ${Date.now() - t0} ms`);
  }

  if (env.SEED_LIVE_SAMPLE) {
    const n = await seedLiveSample().catch((err: unknown) => (console.warn("[seed] live sample failed:", err instanceof Error ? err.message : err), 0));
    if (n) console.log(`[seed] loaded ${n} real checks from the 30 Nov live test run into /insights`);
  }

  if (env.SEED_NEWS) {
    const n = await seedNews().catch((err: unknown) => (console.warn("[seed] news failed:", err instanceof Error ? err.message : err), 0));
    if (n) console.log(`[seed] loaded ${n} shipped news stories`);
  }

  const users = new PgUserStore();
  if (env.FULL_ACCESS_USERNAME && env.FULL_ACCESS_PASSWORD) {
    await seedFullAccessUser(users, env.FULL_ACCESS_USERNAME, env.FULL_ACCESS_PASSWORD).catch((err: unknown) =>
      console.warn("[auth] full-access account not seeded:", err instanceof Error ? err.message : err),
    );
  } else if (env.FULL_ACCESS_REQUIRES_LOGIN) {
    console.warn("[auth] FULL_ACCESS_REQUIRES_LOGIN is on but FULL_ACCESS_USERNAME / FULL_ACCESS_PASSWORD are not set: nobody gets the real providers");
  }
  const limits = new PgRateLimitStore();
  const prune = () => void limits.prune(new Date(Date.now() - 2 * 86_400_000)).catch(() => {});
  prune();
  setInterval(prune, 6 * 3_600_000).unref();

  const news = createNews(env);
  const app = createApp(env, { news: news.service, users, limits });
  const server = app.listen(env.PORT, () => {
    const s = buildStatus(env);
    console.log(`[kavach] listening on :${env.PORT}`);
    console.log(
      `[kavach] mock=${s.mock} demoMode=${s.demoMode} voice: elevenlabs=${s.voice.elevenlabs} (stt ${s.voice.sttModel}, tts ${s.voice.ttsModel}); ` +
        `judges=${s.llm.judges.map((j) => `${j.provider}:${j.model} (${j.state})`).join(" + ")}; anthropic=${s.llm.writer.state}; ` +
        `news=${s.news.live ? (s.news.perDay > 0 ? `live (${s.news.perDay}/day, ${s.news.model})` : `stored stories only (NEWS_PER_DAY=0)`) : "stored or sample stories"}` +
        `; real providers: ${env.FULL_ACCESS_REQUIRES_LOGIN ? "full-access login only" : "everyone"}`,
    );
    stopNews = news.start();
  });

  let stopNews = () => {};
  const shutdown = (signal: string) => {
    stopNews();
    console.log(`[kavach] ${signal} received, shutting down`);
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("[kavach] failed to start:", err instanceof Error ? err.message : err);
  process.exit(1);
});
