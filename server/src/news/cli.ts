/**
 * Operator commands for the news stories (run inside the app container, which has the env):
 *   docker compose exec app node server/dist/news/cli.js pick [count]   pick more stories now (spends Anthropic credits)
 *   docker compose exec app node server/dist/news/cli.js backfill [days] [count]   stories from the past days, 4 weekly batches (spends credits)
 *   docker compose exec app node server/dist/news/cli.js translate      translate every story into all 13 languages (spends credits)
 *   docker compose exec -T app node server/dist/news/cli.js export > server/src/news/seed.json
 */
import { loadEnv } from "../config/env.js";
import { LANGUAGES } from "../config/languages.js";
import { pool } from "../db/client.js";
import { AnthropicNewsWriter } from "./claudeNews.js";
import { newsIsLive } from "./index.js";
import { runNewsBackfill, runNewsJob } from "./job.js";
import type { NewsSeed } from "./seed.js";
import { NewsService } from "./service.js";
import { PgNewsStore } from "./store.js";

const ALL = 1000;

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const env = loadEnv();
  const store = new PgNewsStore();
  const writer = new AnthropicNewsWriter({
    apiKey: newsIsLive(env) ? env.ANTHROPIC_API_KEY : undefined,
    model: env.NEWS_MODEL,
    webSearchTool: env.NEWS_WEB_SEARCH_TOOL,
  });
  const log = (m: string) => console.error(`[news] ${m}`);

  if (cmd === "pick") {
    if (!writer.configured) throw new Error("live news is off (needs ANTHROPIC_API_KEY, NEWS_ENABLED=true, MOCK_PROVIDERS=false)");
    const perDay = Number(arg ?? (env.NEWS_PER_DAY || 3));
    console.error(JSON.stringify(await runNewsJob({ store, writer, perDay, force: true, log })));
  } else if (cmd === "backfill") {
    if (!writer.configured) throw new Error("live news is off (needs ANTHROPIC_API_KEY, NEWS_ENABLED=true, MOCK_PROVIDERS=false)");
    const [, days = "30", count = "20"] = process.argv.slice(2); // [cmd, days, count]
    console.error(JSON.stringify(await runNewsBackfill({ store, writer, days: Number(days), total: Number(count), log })));
  } else if (cmd === "translate") {
    if (!writer.configured) throw new Error("live news is off (needs ANTHROPIC_API_KEY, NEWS_ENABLED=true, MOCK_PROVIDERS=false)");
    const service = new NewsService({ store, writer });
    for (const l of LANGUAGES.filter((x) => x.code !== "en")) {
      const list = await service.list(l.code, ALL);
      log(`${l.code}: ${list.items.filter((i) => i.lang === l.code).length}/${list.items.length} translated`);
    }
  } else if (cmd === "export") {
    const stories = await store.latest(ALL);
    const out: NewsSeed = { exportedAt: new Date().toISOString(), stories: [] };
    for (const s of stories) {
      const translations: NewsSeed["stories"][number]["translations"] = {};
      for (const l of LANGUAGES) {
        const t = (await store.translations([s.id], l.code)).get(s.id);
        if (t) translations[l.code] = t;
      }
      out.stories.push({
        runDate: s.runDate, rank: s.rank, title: s.title, source: s.source, googleUrl: s.googleUrl, articleUrl: s.articleUrl,
        imageUrl: s.imageUrl, publishedAt: s.publishedAt.toISOString(), scamType: s.scamType, summary: s.summary, model: s.model, translations,
      });
    }
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
    log(`exported ${out.stories.length} stories`);
  } else {
    throw new Error("usage: cli.js pick [count] | backfill [days] [count] | translate | export");
  }
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => void pool.end());
