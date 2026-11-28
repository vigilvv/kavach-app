import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { pool } from "./db/client.js";
import { runMigrations, waitForDb } from "./db/migrate.js";
import { buildStatus } from "./routes/status.js";
import { seedDemoTrends } from "./trends/seed.js";

async function main() {
  await waitForDb();
  await runMigrations();
  if (env.SEED_DEMO_TRENDS) {
    const t0 = Date.now();
    const n = await seedDemoTrends().catch((err: unknown) => (console.warn("[seed] demo trends failed:", err instanceof Error ? err.message : err), 0));
    if (n) console.log(`[seed] inserted ${n} demo checks for trends in ${Date.now() - t0} ms`);
  }

  const app = createApp(env);
  const server = app.listen(env.PORT, () => {
    const s = buildStatus(env);
    console.log(`[kavach] listening on :${env.PORT}`);
    console.log(
      `[kavach] mock=${s.mock} demoMode=${s.demoMode} voice: elevenlabs=${s.voice.elevenlabs} (stt ${s.voice.sttModel}, tts ${s.voice.ttsModel}); ` +
        `judges=${s.llm.judges.map((j) => `${j.provider}:${j.model} (${j.state})`).join(" + ")}; anthropic=${s.llm.writer.state}`,
    );
  });

  const shutdown = (signal: string) => {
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
