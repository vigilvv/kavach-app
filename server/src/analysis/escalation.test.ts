import { describe, expect, it } from "vitest";
import type { Judgement } from "../llm/decision/types.js";
import { SCAM_TYPE_IDS, type ScamTypeId, VERDICTS, type Verdict } from "../scams/taxonomy.js";
import type { JudgeOutcome } from "./decide.js";
import { decideRoute } from "./escalation.js";

function judge(verdict: Verdict, scamType: ScamTypeId, pScam = verdict === "scam" ? 0.95 : 0.1, provider = "cloudflare"): JudgeOutcome {
  const verdictProbs = Object.fromEntries(VERDICTS.map((v) => [v, v === "scam" ? pScam : v === verdict ? 1 - pScam : 0])) as Record<Verdict, number>;
  if (verdict === "scam") verdictProbs.likely_scam = 1 - pScam;
  const scamTypeProbs = Object.fromEntries(SCAM_TYPE_IDS.map((t) => [t, t === scamType ? 1 : 0])) as Record<ScamTypeId, number>;
  const j: Judgement = { provider, model: "m", verdict, scamType, verdictProbs, scamTypeProbs, inputTokens: 900, latencyMs: 200, costUsd: 0 };
  return { ok: true, judgement: j };
}
const failed: JudgeOutcome = { ok: false, provider: "openai", model: "gpt-6-luna", error: "timeout", message: "t", latencyMs: 8000 };
const opts = { threshold: 0.85, moneyAlreadySent: false };

describe("decideRoute: the fast path", () => {
  it("is taken only when both judges agree on a confident, known, ordinary SCAM", () => {
    const d = decideRoute([judge("scam", "otp_kyc"), judge("scam", "otp_kyc", 0.9, "openai")], opts);
    expect(d).toEqual({ route: "fast", verdict: "scam", scamType: "otp_kyc", agreement: true, reasons: [] });
  });

  it("uses the threshold inclusively", () => {
    expect(decideRoute([judge("scam", "upi_refund", 0.85), judge("scam", "upi_refund", 0.85)], opts).route).toBe("fast");
    expect(decideRoute([judge("scam", "upi_refund", 0.84), judge("scam", "upi_refund", 0.99)], opts).reasons).toEqual(["low_confidence"]);
  });
});

describe("decideRoute: never fast-path anything but an agreed SCAM", () => {
  for (const v of ["likely_scam", "unclear", "likely_safe"] as const) {
    it(`escalates when both judges say ${v}`, () => {
      const d = decideRoute([judge(v, "otp_kyc"), judge(v, "otp_kyc")], opts);
      expect(d.route).toBe("opus");
      expect(d.reasons).toContain("judge_not_scam");
      expect(d.agreement).toBe(true); // agreeing on "safe" is still not enough
    });
  }

  it("escalates when the judges disagree on the verdict (straight to Opus, D-24)", () => {
    const d = decideRoute([judge("scam", "otp_kyc"), judge("likely_safe", "otp_kyc")], opts);
    expect(d.route).toBe("opus");
    expect(d.reasons).toEqual(expect.arrayContaining(["verdict_disagreement", "judge_not_scam"]));
    expect(d.verdict).toBeNull();
  });

  it("escalates when they agree it's a scam but disagree on the type", () => {
    const d = decideRoute([judge("scam", "otp_kyc"), judge("scam", "upi_refund")], opts);
    expect(d.reasons).toEqual(["type_disagreement"]);
    expect(d.route).toBe("opus");
  });

  it("escalates unknown (other) and high-stakes types", () => {
    expect(decideRoute([judge("scam", "other"), judge("scam", "other")], opts).reasons).toEqual(["unknown_type"]);
    expect(decideRoute([judge("scam", "digital_arrest"), judge("scam", "digital_arrest")], opts).reasons).toEqual(["high_stakes_type"]);
    expect(decideRoute([judge("scam", "investment_trading"), judge("scam", "investment_trading")], opts).reasons).toEqual(["high_stakes_type"]);
  });

  it("escalates when money was already sent", () => {
    const d = decideRoute([judge("scam", "otp_kyc"), judge("scam", "otp_kyc")], { ...opts, moneyAlreadySent: true });
    expect(d).toMatchObject({ route: "opus", reasons: ["money_already_sent"] });
  });

  it("escalates when a judge fails or is missing; one judge alone is never enough", () => {
    expect(decideRoute([judge("scam", "otp_kyc"), failed], opts)).toMatchObject({ route: "opus", agreement: false, reasons: ["judge_unavailable"] });
    expect(decideRoute([judge("scam", "otp_kyc")], opts).route).toBe("opus");
    expect(decideRoute([], opts).route).toBe("opus");
  });
});
