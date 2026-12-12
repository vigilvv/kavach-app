import type { LanguageCode } from "../config/languages.js";
import type { DecisionProvider } from "../llm/decision/types.js";
import { checkWriterOutput, fallbackReply, type Reply, type ReplyContext } from "../scams/replies.js";
import type { ScamTypeId, Verdict } from "../scams/taxonomy.js";
import type { ScreenshotInput, Thinker, Understanding } from "./claude.js";
import { type JudgeOutcome, runJudges } from "./decide.js";
import { decideRoute, type EscalationReason } from "./escalation.js";
import { type LlmUsage, toInr } from "./pricing.js";
import { redact, redactedCount } from "./redact.js";
import { basicCheck } from "./rules.js";

export type Stage = "transcribe" | "understand" | "judges" | "writer" | "opus" | "basic_check";

export interface StageTrace {
  stage: Stage;
  status: "ok" | "skipped" | "failed";
  latencyMs: number;
  model?: string;
  detail?: string;
}

export interface DecisionTrace {
  stages: StageTrace[];
  judges: Array<{ provider: string; model: string; ok: boolean; verdict?: Verdict; pScam?: number; scamType?: ScamTypeId; pType?: number; latencyMs: number; error?: string }>;
  agreement: boolean;
  route: "fast" | "opus" | "basic";
  reasons: (EscalationReason | "writer_concern")[];
  writer?: { action: "use" | "fallback" | "escalate"; repaired?: string[]; problems?: string[] };
  redactions: number;
  voiceProvider: string | null;
  totalLatencyMs: number;
  costUsd: number;
  costInr: number;
  costBreakdown: Array<{ label: string; usd: number }>;
}

export interface CheckInput {
  transcript: { text: string; language: LanguageCode | null; provider: string | null; latencyMs?: number };
  screenshot?: ScreenshotInput;
  uiLang: LanguageCode;
  /**
   * Screenshot with no words (WhatsApp): picks the card and spoken language from the text read
   * off the screenshot. Unset (website): languages come from speech and the UI.
   */
  languageOfScreenshot?: (screenshotText: string) => LanguageCode;
}

export type Caution = "basic_check" | "opus_unavailable" | "no_ai_writer";

export interface CheckResult {
  status: "ok" | "no_story";
  verdict: Verdict;
  scamType: ScamTypeId;
  reply: Reply;
  followUpQuestion: string | null;
  caution: Caution | null;
  transcript: { native: string; english: string; screenshotText: string; language: LanguageCode };
  trace: DecisionTrace;
}

export interface PipelineDeps {
  thinker: Thinker | null;
  judges: DecisionProvider[];
  threshold: number;
  judgeTimeoutMs?: number;
}

const MONEY_SENT_FALLBACK = /\b(already (paid|sent|transferred)|i paid|i sent|i transferred|shared the otp)\b|भेज दिए|दे दिया|पैसे चले गए/i;

/**
 * transcript → redact → Haiku understand (translate / read screenshot) → redact
 * → two judges in parallel → fast path (Haiku writes, verdict locked) or Opus
 * (+ web search). Missing pieces degrade instead of failing (see Caution).
 */
export async function runCheck(input: CheckInput, deps: PipelineDeps): Promise<CheckResult> {
  const started = performance.now();
  const stages: StageTrace[] = [];
  const costs: Array<{ label: string; usd: number }> = [];
  let spokenLang = input.transcript.language ?? input.uiLang;
  let cardLang = input.uiLang;
  const time = async <T>(fn: () => Promise<T>) => {
    const t0 = performance.now();
    const value = await fn();
    return { value, ms: Math.round(performance.now() - t0) };
  };
  const addCost = (label: string, u: LlmUsage) => costs.push({ label, usd: u.costUsd });

  if (input.transcript.provider) {
    stages.push({ stage: "transcribe", status: "ok", latencyMs: input.transcript.latencyMs ?? 0, model: input.transcript.provider });
  }

  // 1. Redact what the person said before any model sees it.
  const spoken = redact(input.transcript.text);
  let redactions = redactedCount(spoken);

  // 2. Understand: English translation + screenshot text (Haiku).
  let understanding: Omit<Understanding, "usage">;
  if (deps.thinker?.configured) {
    try {
      const { value, ms } = await time(() => deps.thinker!.understand(spoken.text, input.transcript.language, input.screenshot));
      understanding = value;
      addCost("Haiku: understand", value.usage);
      stages.push({ stage: "understand", status: "ok", latencyMs: ms, model: value.usage.model });
    } catch (err) {
      understanding = { english: spoken.text, screenshotText: "", moneyAlreadySent: MONEY_SENT_FALLBACK.test(spoken.text), hasStory: true };
      stages.push({ stage: "understand", status: "failed", latencyMs: 0, detail: err instanceof Error ? err.message.slice(0, 120) : "failed" });
    }
  } else {
    understanding = { english: spoken.text, screenshotText: "", moneyAlreadySent: MONEY_SENT_FALLBACK.test(spoken.text), hasStory: true };
    stages.push({ stage: "understand", status: "skipped", latencyMs: 0, detail: "no Anthropic key: judges read the original text" });
  }

  // Anything the model copied from the screenshot or translation is redacted too.
  const shot = redact(understanding.screenshotText);
  const english = redact(understanding.english);
  redactions += redactedCount(shot) + redactedCount(english);
  const native = shot.text ? (spoken.text ? `${spoken.text}\n[Screenshot] ${shot.text}` : `[Screenshot] ${shot.text}`) : spoken.text;
  if (input.languageOfScreenshot && !spoken.text.trim() && shot.text.trim()) spokenLang = cardLang = input.languageOfScreenshot(shot.text);
  const ctxBase = { cardLang, spokenLang };

  const baseTrace = () => ({ redactions, voiceProvider: input.transcript.provider });
  const finish = (r: Omit<CheckResult, "transcript" | "trace">, t: Pick<DecisionTrace, "judges" | "agreement" | "route" | "reasons" | "writer">): CheckResult => {
    const costUsd = costs.reduce((a, c) => a + c.usd, 0);
    return {
      ...r,
      transcript: { native, english: english.text, screenshotText: shot.text, language: spokenLang },
      trace: { stages, ...t, ...baseTrace(), totalLatencyMs: Math.round(performance.now() - started) + (input.transcript.latencyMs ?? 0), costUsd, costInr: toInr(costUsd), costBreakdown: costs },
    };
  };

  if (!understanding.hasStory) {
    const reply = fallbackReply({ ...ctxBase, verdict: "unclear", scamType: "other" });
    return finish({ status: "no_story", verdict: "unclear", scamType: "other", reply, followUpQuestion: null, caution: null }, { judges: [], agreement: false, route: "basic", reasons: [] });
  }

  // 3. Basic check only: nothing else is reachable.
  const anyJudge = deps.judges.some((j) => j.configured);
  const basic = (caution: Caution, judgesTrace: DecisionTrace["judges"] = [], reasons: DecisionTrace["reasons"] = []): CheckResult => {
    const t0 = performance.now();
    const b = basicCheck(`${native}\n${english.text}`);
    stages.push({ stage: "basic_check", status: "ok", latencyMs: Math.round(performance.now() - t0), detail: b.matched.slice(0, 6).join(", ") || "no keywords matched" });
    const reply = fallbackReply({ ...ctxBase, verdict: b.verdict, scamType: b.scamType });
    return finish({ status: "ok", verdict: b.verdict, scamType: b.scamType, reply, followUpQuestion: null, caution }, { judges: judgesTrace, agreement: false, route: "basic", reasons });
  };
  if (!anyJudge && !deps.thinker?.configured) return basic("basic_check");

  // 4. Judges (both, in parallel).
  const { value: outcomes, ms: judgeMs } = await time(() => runJudges(deps.judges, english.text, deps.judgeTimeoutMs));
  const judgesTrace = outcomes.map(traceJudge);
  for (const o of outcomes) if (o.ok && o.judgement.costUsd > 0) costs.push({ label: `Judge: ${o.judgement.provider}`, usd: o.judgement.costUsd });
  stages.push({ stage: "judges", status: outcomes.some((o) => o.ok) ? "ok" : "failed", latencyMs: judgeMs });
  const route = decideRoute(outcomes, { threshold: deps.threshold, moneyAlreadySent: understanding.moneyAlreadySent });
  const reasons: DecisionTrace["reasons"] = [...route.reasons];

  // 5a. Fast path: agreed SCAM → Haiku writes a personal reply with the verdict locked.
  if (route.route === "fast" && route.verdict && route.scamType) {
    const ctx: ReplyContext = { ...ctxBase, verdict: route.verdict, scamType: route.scamType };
    if (!deps.thinker?.configured) {
      return finish({ status: "ok", verdict: ctx.verdict, scamType: ctx.scamType, reply: fallbackReply(ctx), followUpQuestion: null, caution: "no_ai_writer" }, { judges: judgesTrace, agreement: true, route: "fast", reasons });
    }
    try {
      const { value, ms } = await time(() => deps.thinker!.write({ ...ctx, native, english: english.text }));
      addCost("Haiku: write reply", value.usage);
      const checked = checkWriterOutput(value.output, ctx);
      stages.push({ stage: "writer", status: "ok", latencyMs: ms, model: value.usage.model });
      if (checked.action !== "escalate") {
        const writer = checked.action === "use" ? { action: "use" as const, repaired: checked.repaired } : { action: "fallback" as const, problems: checked.problems };
        return finish({ status: "ok", verdict: ctx.verdict, scamType: ctx.scamType, reply: checked.reply, followUpQuestion: null, caution: null }, { judges: judgesTrace, agreement: true, route: "fast", reasons, writer });
      }
      reasons.push("writer_concern"); // Haiku thinks the verdict is wrong → Opus decides
    } catch (err) {
      stages.push({ stage: "writer", status: "failed", latencyMs: 0, detail: err instanceof Error ? err.message.slice(0, 120) : "failed" });
      return finish({ status: "ok", verdict: ctx.verdict, scamType: ctx.scamType, reply: fallbackReply(ctx), followUpQuestion: null, caution: null }, { judges: judgesTrace, agreement: true, route: "fast", reasons, writer: { action: "fallback", problems: ["writer_failed"] } });
    }
  }

  // 5b. Opus decides (with web search) for everything else.
  const agreedNotSafe = route.agreement && route.verdict && route.scamType && route.verdict !== "likely_safe" ? { verdict: route.verdict, scamType: route.scamType } : null;
  if (deps.thinker?.configured) {
    try {
      const { value: o, ms } = await time(() =>
        deps.thinker!.escalate({ ...ctxBase, native, english: english.text, judges: outcomes, reasons, moneyAlreadySent: understanding.moneyAlreadySent }),
      );
      addCost(`Expert check (${o.usage.model}): decide + reply`, o.usage);
      stages.push({ stage: "opus", status: "ok", latencyMs: ms, model: o.usage.model, detail: o.usage.webSearches ? `${o.usage.webSearches} web search(es)` : undefined });
      const ctx: ReplyContext = { ...ctxBase, verdict: o.verdict, scamType: o.scamType };
      // Same safety net as the writer: adds missing 1930/report steps for risky verdicts.
      const checked = checkWriterOutput({ verdict: o.verdict, spokenReply: o.spokenReply, card: { summary: o.summary, redFlags: o.redFlags, steps: o.steps }, verdictConcern: false }, ctx);
      const reply = checked.action === "escalate" ? fallbackReply(ctx) : checked.reply;
      return finish(
        { status: "ok", verdict: o.verdict, scamType: o.scamType, reply, followUpQuestion: o.followUpQuestion || null, caution: null },
        { judges: judgesTrace, agreement: route.agreement, route: "opus", reasons },
      );
    } catch (err) {
      stages.push({ stage: "opus", status: "failed", latencyMs: 0, detail: err instanceof Error ? err.message.slice(0, 120) : "failed" });
    }
  } else {
    stages.push({ stage: "opus", status: "skipped", latencyMs: 0, detail: "no Anthropic key" });
  }

  // 5c. Opus unavailable: fall back to the judges' agreed (non-safe) answer, else the basic check.
  if (agreedNotSafe) {
    const ctx: ReplyContext = { ...ctxBase, ...agreedNotSafe };
    return finish({ status: "ok", verdict: ctx.verdict, scamType: ctx.scamType, reply: fallbackReply(ctx), followUpQuestion: null, caution: "opus_unavailable" }, { judges: judgesTrace, agreement: true, route: "opus", reasons });
  }
  return basic("opus_unavailable", judgesTrace, reasons);
}

function traceJudge(o: JudgeOutcome): DecisionTrace["judges"][number] {
  if (!o.ok) return { provider: o.provider, model: o.model, ok: false, latencyMs: o.latencyMs, error: o.error };
  const j = o.judgement;
  return { provider: j.provider, model: j.model, ok: true, verdict: j.verdict, pScam: round(j.verdictProbs.scam), scamType: j.scamType, pType: round(j.scamTypeProbs[j.scamType]), latencyMs: j.latencyMs };
}

const round = (n: number) => Math.round(n * 1000) / 1000;
