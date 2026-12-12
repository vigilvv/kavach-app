import { z } from "zod";

/**
 * Treat empty strings (`KEY=`) and untouched .env.example placeholders
 * (`your-…`) as unset, so a copied-but-unfilled .env still boots in demo mode.
 */
const optionalString = z
  .string()
  .optional()
  .transform((v) => {
    const t = v?.trim();
    return t && !/^your[-_]/i.test(t) ? t : undefined;
  });

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === "" ? def : ["1", "true", "yes", "on"].includes(v.trim().toLowerCase())));

const int = (def: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === "" ? def : Number.parseInt(v, 10)))
    .pipe(z.number().int().nonnegative());

const num = (def: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === "" ? def : Number.parseFloat(v)))
    .pipe(z.number());

const withDefault = (def: string) => optionalString.transform((v) => v ?? def);

const EnvSchema = z.object({
  NODE_ENV: withDefault("development"),
  PORT: int(3000),
  DATABASE_URL: withDefault("postgres://kavach:kavach@localhost:5432/kavach"),
  JWT_SECRET: optionalString,
  /**
   * Live demo guard (D-82): when true, only the FULL_ACCESS account uses the real AI and voice
   * providers; everyone else gets browser speech + the basic check, so strangers spend no credits.
   */
  FULL_ACCESS_REQUIRES_LOGIN: bool(false),
  /** Private account seeded on boot (no defaults: unset = no such account). Never shown in the app. */
  FULL_ACCESS_USERNAME: optionalString,
  FULL_ACCESS_PASSWORD: optionalString,

  // Anthropic: Haiku (translate, read screenshots, write replies, news summaries) + Opus (hard cases).
  ANTHROPIC_API_KEY: optionalString,
  WRITER_MODEL: withDefault("claude-haiku-5-5"),
  ESCALATION_MODEL: withDefault("claude-sonnet-5-5"), // D-69: Sonnet (half Opus's price); Opus still works here
  ESCALATION_WEB_SEARCH: bool(true),
  // Judges (decision models): "provider:model". Both must agree on SCAM for the fast path.
  DECISION_PRIMARY: withDefault("cloudflare:@cf/cloudflare/clef").pipe(z.string().regex(/^(cloudflare|openai|mock):.+$/)),
  DECISION_SECOND: withDefault("openai:gpt-6-luna").pipe(z.string().regex(/^(cloudflare|openai|mock):.+$/)),
  CLOUDFLARE_ACCOUNT_ID: optionalString,
  CLOUDFLARE_API_TOKEN: optionalString,
  OPENAI_API_KEY: optionalString,
  MOCK_PROVIDERS: bool(false),
  ESCALATION_CONFIDENCE: num(0.85).pipe(z.number().min(0).max(1)),

  // Voice: ElevenLabs only for the hackathon (Sarvam can be added later as a fallback).
  ELEVENLABS_API_KEY: optionalString,
  ELEVENLABS_STT_MODEL: withDefault("scribe_v3"),
  // eleven_v3 covers all 13 languages on the standard TTS endpoint; eleven_v4_turbo works there too (live, 30 Nov).
  ELEVENLABS_TTS_MODEL: withDefault("eleven_v3"),
  // Zero Retention Mode (enable_logging=false): enterprise/trial plans only, else STT returns 403 (D-66).
  ELEVENLABS_ZERO_RETENTION: bool(false),
  // Example voice from the ElevenLabs docs; pick Indian-language voices in your account and set these.
  ELEVENLABS_VOICE_ID_DEFAULT: withDefault("JBFqnCBsd6RMkjVDRZzb"),
  /** Per-language overrides: "hi:voiceId,ta:voiceId". */
  ELEVENLABS_VOICE_IDS: optionalString,

  // News (D-48): once a day, Haiku + web search picks the top scam stories from Google News RSS.
  NEWS_ENABLED: bool(true),
  /** Stories the daily job picks; 0 = daily job off (only the stories already stored / shipped in news/seed.json). */
  NEWS_PER_DAY: int(3).pipe(z.number().int().min(0).max(10)),
  /** First IST day (YYYY-MM-DD) the daily pick runs; unset = from the first boot (D-85). */
  NEWS_START_DATE: optionalString.pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  NEWS_MODEL: withDefault("claude-haiku-5-5"),
  NEWS_WEB_SEARCH_TOOL: withDefault("web_search_20250305").pipe(z.enum(["web_search_20250305", "web_search_20260209"])),

  // WhatsApp bot (Meta Cloud API): on only when the first four are set.
  WHATSAPP_PHONE_NUMBER_ID: optionalString,
  WHATSAPP_ACCESS_TOKEN: optionalString,
  WHATSAPP_APP_SECRET: optionalString,
  WHATSAPP_VERIFY_TOKEN: optionalString,
  /** Not used by the code; kept with the others for Meta API calls by hand. */
  WHATSAPP_BUSINESS_ACCOUNT_ID: optionalString,
  /** Optional allowlist: "919800000000,919811111111". Unset = anyone (still rate limited). */
  WHATSAPP_ALLOWED_NUMBERS: optionalString,
  RATE_LIMIT_WHATSAPP_PER_DAY: int(20),

  // Per India day; 0 turns a limit off. Checks: per IP when anonymous, per account when logged in.
  RATE_LIMIT_ANON_PER_DAY: int(3), // D-74: 3 free checks a day without login
  RATE_LIMIT_USER_PER_DAY: int(20), // D-74: 20 a day when logged in
  /** Spoken replies (ElevenLabs) per IP / account per day. */
  RATE_LIMIT_SPEAK_PER_DAY: int(60),
  /** Login + register attempts per IP per hour. */
  RATE_LIMIT_AUTH_PER_HOUR: int(20),
  /** Extra origins allowed to POST to the API (comma-separated), e.g. a separate front-end host. */
  ALLOWED_ORIGINS: optionalString,
  /**
   * Behind a Cloudflare Tunnel (live demo): take the visitor IP from CF-Connecting-IP for rate limits.
   * Safe only when nothing but cloudflared can reach the app, so it stays off for local runs.
   * DEPLOY_* vars (Terraform/scripts) are not part of this schema and are ignored.
   */
  TRUST_CF_CONNECTING_IP: bool(false),
  SEED_DEMO_TRENDS: bool(true),
  /** Load the real checks from the 30 Nov live test run into /insights once (D-73). */
  SEED_LIVE_SAMPLE: bool(true),
  /** Load the news stories shipped in news/seed.json (real stories with translations) on startup. */
  SEED_NEWS: bool(true),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    // Never echo values here: they may contain secrets.
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}

export const env = loadEnv();
