import type { CheckResult } from "../analysis/pipeline.js";
import type { LanguageCode } from "../config/languages.js";
import { contentFor } from "../scams/content.js";
import type { Verdict } from "../scams/taxonomy.js";
import { MAX_TEXT } from "./client.js";

const SCRIPTS: Array<[RegExp, LanguageCode]> = [
  [/[ऀ-ॿ]/g, "hi"],
  [/[ঀ-৿]/g, "bn"],
  [/[਀-੿]/g, "pa"],
  [/[઀-૿]/g, "gu"],
  [/[଀-୿]/g, "or"],
  [/[஀-௿]/g, "ta"],
  [/[ఀ-౿]/g, "te"],
  [/[ಀ-೿]/g, "kn"],
  [/[ഀ-ൿ]/g, "ml"],
  [/[؀-ۿ]/g, "ur"],
];

const MARATHI = /ळ|(^|[\s,.!?])(आहे|आहेत|नाही|मला|तुम्ही|आणि|काय|माझ्या|केला|झाले)(?=$|[\s,.!?])/;
const ASSAMESE = /[ৰৱ]/;

/**
 * A WhatsApp text has no spoken language, so the reply language comes from the script:
 * the most-used Indian script wins, Latin (English, Hinglish) answers in English.
 * Devanagari is Hindi unless Marathi words show up; Bengali script is Assamese if it uses ৰ or ৱ.
 */
export function guessLanguage(text: string): LanguageCode {
  let best: LanguageCode = "en";
  let bestCount = 0;
  for (const [re, lang] of SCRIPTS) {
    const n = text.match(re)?.length ?? 0;
    if (n > bestCount) [best, bestCount] = [lang, n];
  }
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  if (bestCount === 0 || bestCount < latin / 3) return "en";
  if (best === "hi" && MARATHI.test(text)) return "mr";
  if (best === "bn" && ASSAMESE.test(text)) return "as";
  return best;
}

const MARK: Record<Verdict, string> = { scam: "🔴", likely_scam: "🟠", unclear: "🟡", likely_safe: "🟢" };

/** Longest "You said" echo of a voice note (the full text was already checked). */
const MAX_HEARD = 400;

/**
 * The result card as one WhatsApp message (WhatsApp formatting: *bold*, _italic_).
 * For a voice note, `heard` (what speech-to-text heard) is echoed first, so the user can spot a mishearing.
 */
export function formatReply(r: CheckResult, opts: { heard?: string } = {}): string {
  const card = r.reply.card;
  const t = contentFor(card.lang).whatsapp;
  const out: string[] = [];
  if (opts.heard) {
    const h = opts.heard.length > MAX_HEARD ? `${opts.heard.slice(0, MAX_HEARD)}…` : opts.heard;
    out.push(`🎙️ *${t.youSaid}:* _${h.replace(/[_*]/g, "")}_`, "");
  }
  if (r.trace.route === "basic") out.push(`ℹ️ ${t.basicCheck}`, "");
  out.push(`${MARK[r.verdict]} *${card.verdictLine}*`, `_${card.scamTitle}_`, "", card.summary);
  if (card.redFlags.length) out.push("", `⚠️ *${t.redFlags}*`, ...card.redFlags.map((f) => `• ${f}`));
  if (card.steps.length) out.push("", `✅ *${t.steps}*`, ...card.steps.map((s, i) => `${i + 1}. ${s}`));
  if (r.followUpQuestion) out.push("", `❓ *${r.followUpQuestion}*`);
  out.push("", `_${t.footer}_`);
  return out.join("\n").slice(0, MAX_TEXT);
}
