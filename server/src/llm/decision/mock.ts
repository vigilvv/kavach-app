import { SCAM_TYPE_IDS, type ScamTypeId, VERDICTS, type Verdict } from "../../scams/taxonomy.js";
import type { DecisionProvider, JudgeQuestions, RawJudgement } from "./types.js";

/** Deterministic keyword judge for MOCK_PROVIDERS=true (tests, CI, demos without keys). Not a real classifier. */
const RULES: Array<[RegExp, ScamTypeId, Verdict, number]> = [
  [/\b(real bank|genuine|never share|bank fraud alert|bank alert)\b/, "other", "likely_safe", 0.8],
  [/\b(cbi|police|arrest|customs officer|narcotics|video call)\b/, "digital_arrest", "scam", 0.96],
  [/\b(parcel|courier|fedex)\b/, "courier_parcel", "scam", 0.93],
  [/\b(upi pin|receive (the )?money|qr code)\b/, "upi_refund", "scam", 0.95],
  [/\b(otp|kyc|cvv|account (will be )?blocked)\b/, "otp_kyc", "scam", 0.95],
  [/\b(anydesk|teamviewer|screen shar)/, "remote_access", "scam", 0.94],
  [/\b(part[- ]time|like videos|rate hotels|task)\b/, "job_task", "scam", 0.9],
  [/\b(lottery|prize|kbc)\b/, "lottery_prize", "scam", 0.92],
  [/\b(electricity|power (will be )?cut)\b/, "utility_bill", "scam", 0.9],
];

export class MockDecisionProvider implements DecisionProvider {
  readonly provider = "mock" as const;
  readonly configured = true;
  readonly usdPerMInput = 0;
  calls = 0;

  /** `fixed` forces an answer (used to test disagreement and failures). */
  constructor(
    readonly model = "mock-judge",
    private readonly fixed?: { verdict: Verdict; scamType: ScamTypeId; p?: number } | Error,
  ) {}

  async judge(text: string, _q: JudgeQuestions): Promise<RawJudgement> {
    this.calls++;
    if (this.fixed instanceof Error) throw this.fixed;
    const lower = text.toLowerCase();
    const hit = this.fixed
      ? [null, this.fixed.scamType, this.fixed.verdict, this.fixed.p ?? 0.95] as const
      : (RULES.find(([re]) => re.test(lower)) ?? [null, "other", "unclear", 0.5] as const);
    const [, scamType, verdict, p] = hit;
    const spread = (ids: readonly string[], top: string) =>
      Object.fromEntries(ids.map((id) => [id, id === top ? p : (1 - p) / (ids.length - 1)]));
    return {
      verdictProbs: spread(VERDICTS, verdict) as Record<Verdict, number>,
      scamTypeProbs: spread(SCAM_TYPE_IDS, scamType) as Record<ScamTypeId, number>,
      inputTokens: Math.ceil(text.length / 4) + 600,
    };
  }
}
