import type { ScamTypeId, Verdict } from "../../scams/taxonomy.js";

/** One multiple-choice question: option id → plain-English description. */
export interface ChoiceQuestion<T extends string> {
  instructions: string;
  options: Record<T, string>;
}

/** The only two questions the judges answer (D-18): verdict and scam type. */
export interface JudgeQuestions {
  verdict: ChoiceQuestion<Verdict>;
  scamType: ChoiceQuestion<ScamTypeId>;
}

export interface RawJudgement {
  /** Probability per option, normalised to sum to ~1. */
  verdictProbs: Record<Verdict, number>;
  scamTypeProbs: Record<ScamTypeId, number>;
  inputTokens: number;
}

export interface Judgement extends RawJudgement {
  provider: string;
  model: string;
  verdict: Verdict;
  scamType: ScamTypeId;
  latencyMs: number;
  costUsd: number;
}

export interface DecisionProvider {
  readonly provider: "cloudflare" | "openai" | "mock";
  readonly model: string;
  readonly configured: boolean;
  /** USD per million input tokens (output is free on both judges). */
  readonly usdPerMInput: number;
  judge(englishText: string, questions: JudgeQuestions, signal: AbortSignal): Promise<RawJudgement>;
}

export class DecisionError extends Error {
  constructor(
    readonly code: "key_not_set" | "provider_failed" | "refused" | "bad_response" | "timeout",
    message: string,
  ) {
    super(message);
    this.name = "DecisionError";
  }
}

/** Fill any missing option with 0 and renormalise; pick the top option. */
export function normalise<T extends string>(ids: readonly T[], raw: Partial<Record<string, number>>): { probs: Record<T, number>; top: T } {
  const probs = {} as Record<T, number>;
  let sum = 0;
  for (const id of ids) {
    const p = Number(raw[id] ?? 0);
    probs[id] = Number.isFinite(p) && p > 0 ? p : 0;
    sum += probs[id];
  }
  if (sum <= 0) throw new DecisionError("bad_response", "judge returned no probabilities");
  let top = ids[0]!;
  for (const id of ids) {
    probs[id] = probs[id] / sum;
    if (probs[id] > probs[top]) top = id;
  }
  return { probs, top };
}
