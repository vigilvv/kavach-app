import { publisherFromUrl } from "./publishers.js";
import type { LanguageCode } from "../config/languages.js";
import { contentFor } from "../scams/content.js";
import { SCAM_TYPES, type ScamTypeId } from "../scams/taxonomy.js";
import type { NewsStore, StoredStory } from "./store.js";
import type { NewsTypeId, NewsWriter, StoryText } from "./types.js";

export interface NewsCard {
  id: string;
  sample: boolean;
  headline: string;
  source: string | null;
  publishedAt: string | null;
  /** Publisher article if web search found it, else the Google News page. */
  url: string;
  imageUrl: string | null;
  scamType: NewsTypeId;
  scamTypeName: string;
  isNew: boolean;
  icon: string;
  whatHappened: string;
  howItWorked: string;
  redFlags: string[];
  staySafe: string[];
  /** Language the text is in (English when a translation isn't available). */
  lang: LanguageCode;
}

export interface NewsList {
  items: NewsCard[];
  sample: boolean;
  /** False when some text is still English because translation failed or no key is set. */
  translated: boolean;
}

const SAMPLE_TYPES: Array<Exclude<ScamTypeId, "other">> = ["digital_arrest", "investment_trading", "upi_refund", "job_task", "sextortion"];
const iconOf = (t: NewsTypeId) => SCAM_TYPES.find((s) => s.id === t)?.icon ?? "help";

/** Pure: sample stories built from the taxonomy text (already in all 13 languages). */
export function sampleCards(lang: LanguageCode, limit: number, preferType?: string): NewsCard[] {
  const c = contentFor(lang);
  const types = preferType && SAMPLE_TYPES.includes(preferType as (typeof SAMPLE_TYPES)[number]) ? [preferType as (typeof SAMPLE_TYPES)[number], ...SAMPLE_TYPES.filter((t) => t !== preferType)] : SAMPLE_TYPES;
  return types.slice(0, limit).map((t) => ({
    id: `sample-${t}`,
    sample: true,
    headline: c.types[t].title,
    source: null,
    publishedAt: null,
    url: "https://cybercrime.gov.in",
    imageUrl: null,
    scamType: t,
    scamTypeName: c.types[t].title,
    isNew: false,
    icon: iconOf(t),
    whatHappened: c.types[t].short,
    howItWorked: "",
    redFlags: c.types[t].redFlags,
    staySafe: [...c.types[t].steps, c.steps.call1930],
    lang,
  }));
}

/** Pure: stored story + text in the wanted language → card. */
export function toCard(s: StoredStory, text: StoryText, textLang: LanguageCode, uiLang: LanguageCode): NewsCard {
  const isNew = s.scamType === "new";
  return {
    id: String(s.id),
    sample: false,
    headline: text.headline,
    // Name the publisher of the page the link opens (stories stored before D-71 had the RSS source).
    source: publisherFromUrl(s.articleUrl)?.name ?? s.source,
    publishedAt: s.publishedAt.toISOString(),
    url: s.articleUrl ?? s.googleUrl,
    imageUrl: s.imageUrl,
    scamType: s.scamType,
    scamTypeName: isNew ? text.newTypeName || s.summary.newTypeName : contentFor(uiLang).types[s.scamType as ScamTypeId].title,
    isNew,
    icon: iconOf(s.scamType),
    whatHappened: text.whatHappened,
    howItWorked: text.howItWorked,
    redFlags: text.redFlags,
    staySafe: text.staySafe,
    lang: textLang,
  };
}

export interface NewsServiceDeps {
  store: NewsStore;
  writer: NewsWriter;
  now?: () => Date;
}

export class NewsService {
  /** One translation call per language + story set at a time (concurrent visitors share it). */
  private pending = new Map<string, Promise<Map<number, StoryText>>>();

  constructor(private readonly deps: NewsServiceDeps) {}

  /** Week list (or related list when `preferType` is set: matching type first, last 30 days). */
  async list(lang: LanguageCode, limit: number, preferType?: string): Promise<NewsList> {
    const now = this.deps.now?.() ?? new Date();
    const days = preferType ? 30 : 7;
    let stories = await this.deps.store.recent(new Date(now.getTime() - days * 86_400_000), preferType ? 50 : limit);
    // A quiet week (or a fresh install with only the seeded stories): top up with older stories.
    if (stories.length < limit) {
      const have = new Set(stories.map((s) => s.id));
      stories = [...stories, ...(await this.deps.store.latest(limit + stories.length)).filter((s) => !have.has(s.id))];
    }
    if (stories.length === 0) return { items: sampleCards(lang, limit, preferType), sample: true, translated: true };
    if (preferType) stories = [...stories.filter((s) => s.scamType === preferType), ...stories.filter((s) => s.scamType !== preferType)];
    stories = stories.slice(0, limit);

    if (lang === "en") return { items: stories.map((s) => toCard(s, s.summary, "en", lang)), sample: false, translated: true };

    const have = await this.deps.store.translations(stories.map((s) => s.id), lang);
    const missing = stories.filter((s) => !have.has(s.id));
    if (missing.length > 0 && this.deps.writer.configured) {
      for (const [id, t] of await this.translate(missing, lang)) have.set(id, t);
    }
    const items = stories.map((s) => {
      const t = have.get(s.id);
      return t ? toCard(s, t, lang, lang) : toCard(s, s.summary, "en", lang);
    });
    return { items, sample: false, translated: items.every((i) => i.lang === lang) };
  }

  private translate(stories: StoredStory[], lang: LanguageCode): Promise<Map<number, StoryText>> {
    const key = `${lang}:${stories.map((s) => s.id).join(",")}`;
    const existing = this.pending.get(key);
    if (existing) return existing;
    const p = (async () => {
      try {
        const { texts } = await this.deps.writer.translate(stories.map((s) => ({ id: s.id, text: s.summary })), lang);
        await this.deps.store.saveTranslations(lang, texts, this.deps.writer.model);
        return texts;
      } catch (err) {
        console.warn(`[news] translation to ${lang} failed:`, err instanceof Error ? err.message : err);
        return new Map<number, StoryText>();
      } finally {
        this.pending.delete(key);
      }
    })();
    this.pending.set(key, p);
    return p;
  }
}
