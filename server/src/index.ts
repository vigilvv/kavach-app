import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { pool } from "./db/client.js";
import { runMigrations, waitForDb } from "./db/migrate.js";
import { buildStatus } from "./routes/status.js";

async function main() {
  await waitForDb();
  await runMigrations();

  const app = createApp(env);
  const server = app.listen(env.PORT, () => {
    const s = buildStatus(env);
    console.log(`[kavach] listening on :${env.PORT}`);
    console.log(
      `[kavach] mock=${s.mock} demoMode=${s.demoMode} voice(${s.voice.primary}→${s.voice.secondary}): elevenlabs=${s.voice.elevenlabs}, sarvam=${s.voice.sarvam}; ` +
        `decision=${s.llm.decision.provider}:${s.llm.decision.model} (${s.llm.decision.state}); ` +
        `escalation=${s.llm.escalation.provider}:${s.llm.escalation.model} (${s.llm.escalation.state}); gnews=${s.news.gnews}`,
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
