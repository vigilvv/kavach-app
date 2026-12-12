import type { LanguageCode } from "../config/languages.js";
import as from "./content/as.json" with { type: "json" };
import bn from "./content/bn.json" with { type: "json" };
import en from "./content/en.json" with { type: "json" };
import gu from "./content/gu.json" with { type: "json" };
import hi from "./content/hi.json" with { type: "json" };
import kn from "./content/kn.json" with { type: "json" };
import ml from "./content/ml.json" with { type: "json" };
import mr from "./content/mr.json" with { type: "json" };
import or from "./content/or.json" with { type: "json" };
import pa from "./content/pa.json" with { type: "json" };
import ta from "./content/ta.json" with { type: "json" };
import te from "./content/te.json" with { type: "json" };
import ur from "./content/ur.json" with { type: "json" };
import type { ScamTypeId, TopicId, Verdict } from "./taxonomy.js";

export interface ScamTypeText {
  title: string;
  /** One-sentence explanation. */
  short: string;
  /** Typical red flags for this scam type (3). */
  redFlags: string[];
  /** Type-specific steps (2); common steps are added separately. */
  steps: string[];
}

export interface ScamContent {
  topics: Record<TopicId, string>;
  verdicts: Record<Verdict, string>;
  steps: { call1930: string; report: string; chakshu: string };
  types: Record<ScamTypeId, ScamTypeText>;
  /** Fixed lines of the WhatsApp bot. */
  whatsapp: WhatsAppText;
}

export const WHATSAPP_KEYS = ["welcome", "textOnly", "imageFailed", "notHeard", "voiceDown", "youSaid", "limit", "basicCheck", "redFlags", "steps", "footer"] as const;
export type WhatsAppText = Record<(typeof WHATSAPP_KEYS)[number], string>;

/**
 * Scam text in all 13 languages. English is the source; the others were
 * written by Claude and still need native-speaker review. Completeness is
 * enforced by content.test.ts.
 */
export const CONTENT: Record<LanguageCode, ScamContent> = {
  en, hi, bn, ta, te, mr, gu, kn, ml, pa, or, ur, as,
} as Record<LanguageCode, ScamContent>;

export function contentFor(lang: LanguageCode): ScamContent {
  return CONTENT[lang] ?? CONTENT.en;
}
