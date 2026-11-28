/**
 * Scam types Kavach recognises. The judges (decision models) pick one of these
 * ids (or `other`); trends, fast-path advice and escalation all key off it.
 * Text for each type lives in ./content/<lang>.json (English is the source).
 */

export const TOPIC_IDS = [
  "upi",
  "impersonation",
  "banking",
  "jobs_investment",
  "loans",
  "courier",
  "family",
  "sextortion",
  "lottery",
  "customer_care",
  "utility",
  "other",
] as const;
export type TopicId = (typeof TOPIC_IDS)[number];

export const SCAM_TYPE_IDS = [
  "digital_arrest",
  "courier_parcel",
  "upi_refund",
  "otp_kyc",
  "remote_access",
  "fake_customer_care",
  "job_task",
  "investment_trading",
  "loan_app",
  "family_emergency",
  "sextortion",
  "lottery_prize",
  "utility_bill",
  "telecom_disconnect",
  "other",
] as const;
export type ScamTypeId = (typeof SCAM_TYPE_IDS)[number];

export interface ScamType {
  id: ScamTypeId;
  topic: TopicId;
  /** Always escalate to Opus: losses tend to be large and scripts evolve fast. */
  highStakes: boolean;
  /** Icon name for the web UI. */
  icon: string;
}

export const SCAM_TYPES: readonly ScamType[] = [
  { id: "digital_arrest", topic: "impersonation", highStakes: true, icon: "badge" },
  { id: "courier_parcel", topic: "courier", highStakes: false, icon: "package" },
  { id: "upi_refund", topic: "upi", highStakes: false, icon: "upi" },
  { id: "otp_kyc", topic: "banking", highStakes: false, icon: "key" },
  { id: "remote_access", topic: "banking", highStakes: false, icon: "screen" },
  { id: "fake_customer_care", topic: "customer_care", highStakes: false, icon: "headset" },
  { id: "job_task", topic: "jobs_investment", highStakes: false, icon: "briefcase" },
  { id: "investment_trading", topic: "jobs_investment", highStakes: true, icon: "chart" },
  { id: "loan_app", topic: "loans", highStakes: false, icon: "rupee" },
  { id: "family_emergency", topic: "family", highStakes: false, icon: "family" },
  { id: "sextortion", topic: "sextortion", highStakes: false, icon: "eye-off" },
  { id: "lottery_prize", topic: "lottery", highStakes: false, icon: "gift" },
  { id: "utility_bill", topic: "utility", highStakes: false, icon: "bolt" },
  { id: "telecom_disconnect", topic: "impersonation", highStakes: false, icon: "sim" },
  { id: "other", topic: "other", highStakes: false, icon: "help" },
];

const byId = new Map(SCAM_TYPES.map((t) => [t.id, t]));

export function getScamType(id: string): ScamType | undefined {
  return byId.get(id as ScamTypeId);
}

export const isScamTypeId = (id: string): id is ScamTypeId => byId.has(id as ScamTypeId);

export const VERDICTS = ["scam", "likely_scam", "unclear", "likely_safe"] as const;
export type Verdict = (typeof VERDICTS)[number];
