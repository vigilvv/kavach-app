import type { LlmUsage } from "../analysis/pricing.js";
import type { LanguageCode } from "../config/languages.js";
import type { Candidate, NewsTypeId, NewsWriter, PickResult, StoryText } from "./types.js";

const usage = (): LlmUsage => ({ model: "mock-news", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0, costUsd: 0 });

const guessType = (title: string): NewsTypeId =>
  /digital arrest/i.test(title) ? "digital_arrest" : /invest|share|stock|trading/i.test(title) ? "investment_trading" : /sextortion/i.test(title) ? "sextortion" : /job|task/i.test(title) ? "job_task" : "new";

/** Deterministic stand-in for tests: picks the first candidates, "translates" by tagging the text. */
export class MockNewsWriter implements NewsWriter {
  readonly configured = true;
  readonly model = "mock-news";
  calls = { pick: 0, translate: 0 };

  constructor(private readonly opts: { pick?: (c: Candidate[], covered: string[]) => PickResult | Error; translate?: Error } = {}) {}

  async pick(candidates: Candidate[], covered: string[], count: number): Promise<PickResult> {
    this.calls.pick++;
    const custom = this.opts.pick?.(candidates, covered);
    if (custom instanceof Error) throw custom;
    if (custom) return custom;
    const stories = candidates.slice(0, count).map((c, i) => {
      const scamType = guessType(c.title);
      return {
        candidateIndex: i,
        articleUrl: `https://news.example/article-${i + 1}`,
        matchesHeadline: true,
        scamType,
        text: {
          headline: c.title,
          whatHappened: `What happened: ${c.title}.`,
          howItWorked: "The scammers built trust, then created urgency.",
          redFlags: ["Unknown caller", "Pressure to act now"],
          staySafe: ["Hang up and verify", "Call 1930 if you lost money"],
          newTypeName: scamType === "new" ? "Mock new scam" : "",
        },
      };
    });
    return { stories, searchedUrls: new Set(stories.map((s) => s.articleUrl)), usage: usage() };
  }

  async translate(stories: Array<{ id: number; text: StoryText }>, lang: LanguageCode) {
    this.calls.translate++;
    if (this.opts.translate) throw this.opts.translate;
    const tag = (s: string) => (s ? `[${lang}] ${s}` : s);
    const texts = new Map(
      stories.map(({ id, text: t }) => [
        id,
        { headline: tag(t.headline), whatHappened: tag(t.whatHappened), howItWorked: tag(t.howItWorked), redFlags: t.redFlags.map(tag), staySafe: t.staySafe.map(tag), newTypeName: tag(t.newTypeName) },
      ]),
    );
    return { texts, usage: usage() };
  }
}
