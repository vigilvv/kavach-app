import type { Env } from "../config/env.js";
import { AnthropicNewsWriter } from "./claudeNews.js";
import { type NewsJobDeps, startNewsScheduler } from "./job.js";
import { NewsService } from "./service.js";
import { PgNewsStore } from "./store.js";
import type { NewsWriter } from "./types.js";

/** Live news needs the Anthropic key; mock mode stays offline and shows sample stories. */
export function newsIsLive(env: Env): boolean {
  return env.NEWS_ENABLED && !env.MOCK_PROVIDERS && !!env.ANTHROPIC_API_KEY;
}

export function createNews(env: Env) {
  const store = new PgNewsStore();
  const writer: NewsWriter = new AnthropicNewsWriter({
    apiKey: newsIsLive(env) ? env.ANTHROPIC_API_KEY : undefined,
    model: env.NEWS_MODEL,
    webSearchTool: env.NEWS_WEB_SEARCH_TOOL,
  });
  const job: NewsJobDeps = { store, writer, perDay: env.NEWS_PER_DAY, startDate: env.NEWS_START_DATE };
  return {
    service: new NewsService({ store, writer }),
    // NEWS_PER_DAY=0: no daily pick; stored stories are still shown and translated on demand.
    start: () => (newsIsLive(env) && env.NEWS_PER_DAY > 0 ? startNewsScheduler(job) : () => {}),
  };
}
