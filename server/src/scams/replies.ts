import type { LanguageCode } from "../config/languages.js";
import { contentFor } from "./content.js";
import type { ScamTypeId, Verdict } from "./taxonomy.js";

/** What the result card shows (in the UI language). */
export interface ReplyCard {
  lang: LanguageCode;
  verdict: Verdict;
  verdictLine: string;
  scamType: ScamTypeId;
  scamTitle: string;
  summary: string;
  redFlags: string[];
  steps: string[];
}

/** What Kavach says out loud (in the language the user spoke). */
export interface SpokenReply {
  lang: LanguageCode;
  text: string;
}

export interface Reply {
  card: ReplyCard;
  spoken: SpokenReply;
  source: "writer" | "fallback";
}

export interface ReplyContext {
  verdict: Verdict;
  scamType: ScamTypeId;
  /** Site language chosen by the user. */
  cardLang: LanguageCode;
  /** Language the user spoke (falls back to the site language upstream). */
  spokenLang: LanguageCode;
}

const RISKY: readonly Verdict[] = ["scam", "likely_scam"];

/** Pre-written reply from the taxonomy text. Used when Haiku fails or its output is unusable. */
export function fallbackReply(ctx: ReplyContext): Reply {
  const card = contentFor(ctx.cardLang);
  const spoken = contentFor(ctx.spokenLang);
  const t = card.types[ctx.scamType];
  const st = spoken.types[ctx.scamType];
  return {
    source: "fallback",
    card: {
      lang: ctx.cardLang,
      verdict: ctx.verdict,
      verdictLine: card.verdicts[ctx.verdict],
      scamType: ctx.scamType,
      scamTitle: t.title,
      summary: t.short,
      redFlags: [...t.redFlags],
      steps: [...t.steps, card.steps.call1930, card.steps.report, card.steps.chakshu],
    },
    spoken: {
      lang: ctx.spokenLang,
      text: [spoken.verdicts[ctx.verdict], st.short, st.steps[0], spoken.steps.call1930].join(" "),
    },
  };
}

/** Shape the Haiku writer must return (structured output; defined fully in step 3.4). */
export interface WriterOutput {
  verdict: Verdict;
  /** In the spoken language; calm, under ~30 s. */
  spokenReply: string;
  card: { summary: string; redFlags: string[]; steps: string[] };
  /** Haiku thinks the locked verdict is wrong → escalate to Opus. */
  verdictConcern: boolean;
  concernReason?: string;
}

export const MAX_SPOKEN_CHARS = 700;

export type WriterCheck =
  | { action: "use"; reply: Reply; repaired: string[] }
  | { action: "fallback"; reply: Reply; problems: string[] }
  | { action: "escalate"; reason: string };

/**
 * Accept Haiku's personal reply only if it keeps the locked verdict and is
 * usable. Missing safety steps (1930, reporting) are added rather than
 * discarding the reply; a changed verdict or empty text falls back to the
 * pre-written reply. `verdictConcern` always escalates to Opus.
 */
export function checkWriterOutput(out: WriterOutput, ctx: ReplyContext): WriterCheck {
  if (out.verdictConcern) return { action: "escalate", reason: out.concernReason?.trim() || "writer raised a verdict concern" };

  const problems: string[] = [];
  if (out.verdict !== ctx.verdict) problems.push("verdict_changed");
  if (!out.spokenReply?.trim()) problems.push("empty_spoken_reply");
  if (out.spokenReply && out.spokenReply.length > MAX_SPOKEN_CHARS) problems.push("spoken_reply_too_long");
  if (!out.card?.summary?.trim()) problems.push("empty_summary");
  const redFlags = (out.card?.redFlags ?? []).map((s) => s.trim()).filter(Boolean);
  const steps = (out.card?.steps ?? []).map((s) => s.trim()).filter(Boolean);
  if (redFlags.length === 0) problems.push("no_red_flags");
  if (steps.length === 0) problems.push("no_steps");
  if (problems.length) return { action: "fallback", reply: fallbackReply(ctx), problems };

  const card = contentFor(ctx.cardLang);
  const spoken = contentFor(ctx.spokenLang);
  const repaired: string[] = [];
  let spokenText = out.spokenReply.trim();
  if (RISKY.includes(ctx.verdict)) {
    if (!steps.some((s) => s.includes("1930"))) {
      steps.push(card.steps.call1930);
      repaired.push("added_1930_step");
    }
    if (!steps.some((s) => s.includes("cybercrime.gov.in"))) {
      steps.push(card.steps.report);
      repaired.push("added_report_step");
    }
    if (!spokenText.includes("1930")) {
      spokenText = `${spokenText} ${spoken.steps.call1930}`;
      repaired.push("added_1930_spoken");
    }
  }
  const t = card.types[ctx.scamType];
  return {
    action: "use",
    repaired,
    reply: {
      source: "writer",
      card: {
        lang: ctx.cardLang,
        verdict: ctx.verdict,
        verdictLine: card.verdicts[ctx.verdict],
        scamType: ctx.scamType,
        scamTitle: t.title,
        summary: out.card.summary.trim(),
        redFlags,
        steps,
      },
      spoken: { lang: ctx.spokenLang, text: spokenText },
    },
  };
}
