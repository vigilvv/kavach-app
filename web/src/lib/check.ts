import type { LanguageCode } from "@shared/languages";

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
