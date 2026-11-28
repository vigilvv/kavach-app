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

const llmProvider = withDefault("anthropic").pipe(z.enum(["anthropic", "openrouter"]));
const voiceProvider = withDefault("elevenlabs").pipe(z.enum(["elevenlabs", "sarvam"]));

const EnvSchema = z.object({
  NODE_ENV: withDefault("development"),
  PORT: int(8080),
  DATABASE_URL: withDefault("postgres://kavach:kavach@localhost:5432/kavach"),
  JWT_SECRET: optionalString,
  DEMO_USERNAME: withDefault("judge"),
  DEMO_PASSWORD: withDefault("Kavach@2026"),

  ANTHROPIC_API_KEY: optionalString,
  OPENROUTER_API_KEY: optionalString,
  DECISION_PROVIDER: llmProvider,
  DECISION_MODEL: withDefault("claude-haiku-5-5"),
  ESCALATION_PROVIDER: llmProvider,
  ESCALATION_MODEL: withDefault("claude-opus-5-5"),
  MOCK_PROVIDERS: bool(false),
  ESCALATION_CONFIDENCE: num(0.85).pipe(z.number().min(0).max(1)),
  ESCALATION_WEB_SEARCH: bool(true),

  ELEVENLABS_API_KEY: optionalString,
  ELEVENLABS_STT_MODEL: optionalString,
  ELEVENLABS_TTS_MODEL: optionalString,
  ELEVENLABS_VOICE_ID_DEFAULT: optionalString,
  SARVAM_API_KEY: optionalString,
  VOICE_PRIMARY: voiceProvider,
  VOICE_SECONDARY: optionalString.transform((v) => v ?? "sarvam").pipe(z.enum(["elevenlabs", "sarvam", "none"])),

  GNEWS_API_KEY: optionalString,

  RATE_LIMIT_ANON_PER_DAY: int(10),
  RATE_LIMIT_USER_PER_DAY: int(50),
  SEED_DEMO_TRENDS: bool(true),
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
