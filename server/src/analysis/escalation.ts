import { getScamType, type ScamTypeId, type Verdict } from "../scams/taxonomy.js";
import type { JudgeOutcome } from "./decide.js";

export type EscalationReason =
  | "judge_unavailable"
  | "judge_not_scam"
  | "low_confidence"
  | "verdict_disagreement"
  | "type_disagreement"
  | "unknown_type"
  | "high_stakes_type"
  | "money_already_sent"
  | "writer_concern";

export interface RouteDecision {
  route: "fast" | "opus";
  /** Agreed verdict/type when the judges agree (fast path always "scam"). */
  verdict: Verdict | null;
  scamType: ScamTypeId | null;
  agreement: boolean;
  reasons: EscalationReason[];
}

/**
 * Asymmetric-risk policy (DECISIONS D-18, D-21, D-24, D-25, D-38):
 * the fast path (Haiku writes the reply) is allowed ONLY when both judges
 * say "scam" with p ≥ threshold, agree on a known, non-high-stakes type, and
 * no money has been sent yet. Everything else goes to Opus. The judges never
 * clear a story as safe on their own.
 */
export function decideRoute(outcomes: JudgeOutcome[], opts: { threshold: number; moneyAlreadySent: boolean }): RouteDecision {
  const reasons = new Set<EscalationReason>();
  const ok = outcomes.flatMap((o) => (o.ok ? [o.judgement] : []));

  if (outcomes.length < 2 || ok.length < outcomes.length) reasons.add("judge_unavailable");

  const verdicts = new Set(ok.map((j) => j.verdict));
  const types = new Set(ok.map((j) => j.scamType));
  const agreement = ok.length >= 2 && verdicts.size === 1 && types.size === 1;
  if (ok.length >= 2 && verdicts.size > 1) reasons.add("verdict_disagreement");
  if (ok.length >= 2 && types.size > 1) reasons.add("type_disagreement");

  for (const j of ok) {
    if (j.verdict !== "scam") reasons.add("judge_not_scam");
    else if (j.verdictProbs.scam < opts.threshold) reasons.add("low_confidence");
    if (j.scamType === "other") reasons.add("unknown_type");
    else if (getScamType(j.scamType)?.highStakes) reasons.add("high_stakes_type");
  }
  if (opts.moneyAlreadySent) reasons.add("money_already_sent");

  const first = ok[0];
  return {
    route: reasons.size === 0 && ok.length >= 2 ? "fast" : "opus",
    verdict: agreement && first ? first.verdict : null,
    scamType: agreement && first ? first.scamType : null,
    agreement,
    reasons: [...reasons],
  };
}
