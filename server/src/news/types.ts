import type { LanguageCode } from "../config/languages.js";
import type { LlmUsage } from "../analysis/pricing.js";
import { SCAM_TYPE_IDS, type ScamTypeId } from "../scams/taxonomy.js";

/** A headline from Google News RSS (before Haiku checks it). */
export interface Candidate {
  title: string;
  source: string | null;
  googleUrl: string;
  publishedAt: Date;
}

/** Story text shown on the card and in the summary drawer (English, or a translation). */
export interface StoryText {
  headline: string;
  whatHappened: string;
  howItWorked: string;
  redFlags: string[];
  staySafe: string[];
  /** Short name when the scam type is "new"; empty otherwise. */
  newTypeName: string;
}

/** Taxonomy types a story can have ("other" is replaced by "new" with a name). */
export const NEWS_TYPE_IDS = [...SCAM_TYPE_IDS.filter((t) => t !== "other"), "new"] as const;
export type NewsTypeId = Exclude<ScamTypeId, "other"> | "new";

export interface PickedStory {
  candidateIndex: number;
  /** Publisher link from the web search results ("" if none was found). */
  articleUrl: string;
  /** Haiku confirms the linked article is about the same incident as the headline (else dropped). */
  matchesHeadline: boolean;
  scamType: NewsTypeId;
  text: StoryText;
}

export interface PickResult {
  stories: PickedStory[];
  /** Every URL that appeared in the web search results (used to accept articleUrl). */
  searchedUrls: Set<string>;
  usage: LlmUsage;
}

/** The LLM side of the news job; Haiku in production, a mock in tests. */
export interface NewsWriter {
  readonly configured: boolean;
  readonly model: string;
  pick(candidates: Candidate[], alreadyCovered: string[], count: number): Promise<PickResult>;
  translate(stories: Array<{ id: number; text: StoryText }>, lang: LanguageCode): Promise<{ texts: Map<number, StoryText>; usage: LlmUsage }>;
}
