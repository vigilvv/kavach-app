import type { LanguageCode } from "@shared/languages";
import { useEffect, useState } from "react";

export type Verdict = "scam" | "likely_scam" | "unclear" | "likely_safe";
export type Stage = "transcribe" | "understand" | "judges" | "writer" | "opus" | "basic_check";
export type Caution = "basic_check" | "opus_unavailable" | "no_ai_writer";
export type Reason =
  | "judge_unavailable" | "judge_not_scam" | "low_confidence" | "verdict_disagreement" | "type_disagreement"
  | "unknown_type" | "high_stakes_type" | "money_already_sent" | "writer_concern";

/** Mirrors server/src/analysis/pipeline.ts CheckResult (the parts the page shows). */
export interface CheckResult {
  status: "ok" | "no_story";
  verdict: Verdict;
  scamType: string;
  reply: {
    source: "writer" | "fallback";
    card: { lang: LanguageCode; verdict: Verdict; verdictLine: string; scamTitle: string; summary: string; redFlags: string[]; steps: string[] };
    spoken: { lang: LanguageCode; text: string };
  };
  followUpQuestion: string | null;
  caution: Caution | null;
  /** Lets /api/speak read this reply aloud (signed by the server, D-35). */
  speakToken: string | null;
  transcript: { native: string; english: string; screenshotText: string; language: LanguageCode };
  trace: {
    stages: Array<{ stage: Stage; status: "ok" | "skipped" | "failed"; latencyMs: number; model?: string; detail?: string }>;
    judges: Array<{ provider: string; model: string; ok: boolean; verdict?: Verdict; pScam?: number; scamType?: string; pType?: number; latencyMs: number; error?: string }>;
    agreement: boolean;
    route: "fast" | "opus" | "basic";
    reasons: Reason[];
    redactions: number;
    voiceProvider: string | null;
    totalLatencyMs: number;
    costInr: number;
  };
}

export type CheckOutcome =
  | { kind: "ok"; result: CheckResult }
  | { kind: "not_heard" }
  /** No voice key / voice service down: retry with the browser's own recognition. */
  | { kind: "fallback" }
  /** Daily check limit reached. */
  | { kind: "limited"; limit: number; loggedIn: boolean }
  | { kind: "error" };

export interface CheckRequest {
  audio?: Blob;
  text?: string;
  image?: Blob;
  context?: string;
  uiLang: LanguageCode;
}

/** One tap = one request (D-38): audio or browser text, optional screenshot, site language. */
export async function submitCheck(req: CheckRequest): Promise<CheckOutcome> {
  const form = new FormData();
  form.set("uiLang", req.uiLang);
  if (req.context) form.set("context", req.context);
  if (req.text) form.set("text", req.text);
  if (req.audio) {
    const ext = req.audio.type.includes("mp4") ? "m4a" : req.audio.type.includes("ogg") ? "ogg" : "webm";
    form.set("audio", req.audio, `speech.${ext}`);
  }
  if (req.image) form.set("image", req.image, req.image.type === "image/jpeg" ? "screenshot.jpg" : "screenshot.webp");
  try {
    const res = await fetch("/api/check", { method: "POST", body: form });
    const body = (await res.json().catch(() => ({}))) as { status?: string; fallback?: string; limit?: number; loggedIn?: boolean };
    if (res.status === 429) return { kind: "limited", limit: body.limit ?? 0, loggedIn: !!body.loggedIn };
    if (res.ok && body.status === "not_heard") return { kind: "not_heard" };
    if (res.ok) return { kind: "ok", result: body as CheckResult };
    return body.fallback === "browser" ? { kind: "fallback" } : { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}

export type Card = CheckResult["reply"]["card"];

/** Ask the server for this card in another site language (built-in text, or Haiku for AI-written text). */
export async function fetchCardIn(result: CheckResult, to: LanguageCode, from: Card, signal?: AbortSignal): Promise<Card> {
  const res = await fetch("/api/check/card", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      to,
      verdict: result.verdict,
      scamType: result.scamType,
      source: result.reply.source,
      card: { lang: from.lang, summary: from.summary, redFlags: from.redFlags, steps: from.steps },
    }),
    signal,
  });
  if (!res.ok) throw new Error(`card ${res.status}`);
  return ((await res.json()) as { card: Card }).card;
}

/**
 * The result card in the current site language. The card follows the site language (the spoken
 * reply doesn't): on a switch we keep showing the current card, fetch the new one, then swap it in.
 * Each language is fetched once per result, so switching back is instant.
 */
export function useCardInLanguage(result: CheckResult | null, lang: LanguageCode): { card: Card | undefined; pending: boolean; failed: boolean } {
  const [state, setState] = useState<{ result: CheckResult | null; cards: Partial<Record<LanguageCode, Card>>; shown: LanguageCode | null; failed: LanguageCode[] }>({
    result: null, cards: {}, shown: null, failed: [],
  });
  // New result: start over from the card the check returned.
  const current = state.result === result ? state : { result, cards: result ? { [result.reply.card.lang]: result.reply.card } : {}, shown: result?.reply.card.lang ?? null, failed: [] };
  if (current !== state) setState(current);

  const want = current.cards[lang] ? lang : null;
  useEffect(() => {
    if (!result) return;
    if (want) {
      setState((s) => (s.result === result && s.shown !== want ? { ...s, shown: want } : s));
      return;
    }
    const ac = new AbortController();
    const from = current.cards[current.shown ?? result.reply.card.lang] ?? result.reply.card;
    fetchCardIn(result, lang, from, ac.signal)
      .then((card) => setState((s) => (s.result === result ? { ...s, cards: { ...s.cards, [lang]: card }, shown: lang } : s)))
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setState((s) => (s.result === result ? { ...s, failed: [...s.failed, lang] } : s));
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch only when the result or language changes
  }, [result, lang, want]);

  const card = current.shown ? current.cards[current.shown] : undefined;
  const failed = current.failed.includes(lang);
  return { card, pending: !!result && current.shown !== lang && !failed, failed: failed && current.shown !== lang };
}
