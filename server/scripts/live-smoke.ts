/**
 * Opt-in live smoke test: one small real call per configured provider.
 * Spends real credits (a few paise per run). Never runs in CI.
 *
 *   npm run test:live                      # every provider that has a key
 *   npm run test:live -- --only openai     # some: cloudflare,openai,elevenlabs,anthropic,news
 *   npm run test:live -- --record          # also save the real responses as contract fixtures
 */
import Anthropic from "@anthropic-ai/sdk";
import { AnthropicThinker } from "../src/analysis/claude.js";
import { JUDGE_QUESTIONS } from "../src/analysis/decide.js";
import { loadEnv } from "../src/config/env.js";
import { type Contract, loadContract, recordingFetch, redactRecorded, requestProblems, saveContract } from "../src/contracts/replay.js";
import { CloudflareDecisionProvider } from "../src/llm/decision/cloudflare.js";
import { OpenAIDecisionProvider } from "../src/llm/decision/openai.js";
import { fetchCandidates } from "../src/news/googleNews.js";
import { ElevenLabsProvider } from "../src/voice/providers/elevenlabs.js";

const env = loadEnv(process.env);
const args = process.argv.slice(2);
const record = args.includes("--record");
const only = args.includes("--only") ? (args[args.indexOf("--only") + 1] ?? "").split(",") : null;
const STORY =
  "Someone called saying he is from the CBI. He said a parcel in my name had drugs, I must stay on video call and transfer money or I will be arrested.";

interface Outcome {
  name: string;
  status: "ok" | "failed" | "skipped";
  ms?: number;
  detail: string;
}
const results: Outcome[] = [];

/** Run one provider call through a recording fetch; compare the request with its contract and optionally save the response. */
async function run(name: string, hasKey: boolean, fixture: string | null, call: (f: typeof fetch) => Promise<string>) {
  if (only && !only.includes(name)) return;
  if (!hasKey) {
    results.push({ name, status: "skipped", detail: "key not set" });
    return;
  }
  const rec = recordingFetch();
  const t0 = performance.now();
  try {
    let detail = await call(rec.impl);
    let ok = true;
    const last = rec.log.at(-1);
    if (fixture && last) {
      const c = loadContract(fixture);
      const problems = requestProblems(c, last.req);
      if (problems.length) {
        ok = false;
        detail += ` | contract: ${problems.join("; ")}`;
      }
      if (record && ok && last.body) {
        const next: Contract = { ...c, source: "live-recorded", recordedAt: new Date().toISOString(), response: { status: last.status, body: redactRecorded(last.body) } };
        saveContract(fixture, next);
        detail += " | fixture recorded (check `expect` still matches)";
      }
    }
    results.push({ name, status: ok ? "ok" : "failed", ms: Math.round(performance.now() - t0), detail });
  } catch (err) {
    results.push({ name, status: "failed", ms: Math.round(performance.now() - t0), detail: err instanceof Error ? err.message.slice(0, 200) : String(err) });
  }
}

await run("cloudflare", Boolean(env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN), "cloudflare-clef", async (f) => {
  // The configured judge-1 model if it is Cloudflare, else Clef.
  const model = env.DECISION_PRIMARY.startsWith("cloudflare:") ? env.DECISION_PRIMARY.slice("cloudflare:".length) : "@cf/cloudflare/clef";
  const judge = new CloudflareDecisionProvider(model, { accountId: env.CLOUDFLARE_ACCOUNT_ID, apiToken: env.CLOUDFLARE_API_TOKEN, fetchImpl: f });
  const r = await judge.judge(STORY, JUDGE_QUESTIONS, AbortSignal.timeout(20_000));
  return `${model}: P(scam)=${r.verdictProbs.scam.toFixed(2)}, ${r.inputTokens} input tokens`;
});

await run("openai", Boolean(env.OPENAI_API_KEY), "openai-decisions", async (f) => {
  const r = await new OpenAIDecisionProvider("gpt-6-luna", { apiKey: env.OPENAI_API_KEY, fetchImpl: f }).judge(STORY, JUDGE_QUESTIONS, AbortSignal.timeout(20_000));
  return `P(scam)=${r.verdictProbs.scam.toFixed(2)}, ${r.inputTokens} input tokens`;
});

await run("elevenlabs", Boolean(env.ELEVENLABS_API_KEY), "elevenlabs-stt", async (f) => {
  const p = new ElevenLabsProvider({
    apiKey: env.ELEVENLABS_API_KEY,
    sttModel: env.ELEVENLABS_STT_MODEL,
    ttsModel: env.ELEVENLABS_TTS_MODEL,
    defaultVoiceId: env.ELEVENLABS_VOICE_ID_DEFAULT,
    zeroRetention: env.ELEVENLABS_ZERO_RETENTION,
    voiceIds: {},
    fetchImpl: f,
  });
  // Speak a short Hindi line, then transcribe it back (STT is the last call, so it is the one compared/recorded).
  const speech = await p.speak("नमस्ते, मैं कवच हूँ।", "hi", { speed: 1 }, AbortSignal.timeout(30_000));
  const audio = Buffer.from(await new Response(speech.stream).arrayBuffer());
  const t = await p.transcribe(audio, speech.contentType, AbortSignal.timeout(30_000));
  return `TTS ${audio.length} bytes → STT "${t.text}" (${t.rawLanguage} → ${t.language})`;
});

await run("anthropic", Boolean(env.ANTHROPIC_API_KEY), "anthropic-understand", async (f) => {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, fetch: f, maxRetries: 0 });
  const u = await new AnthropicThinker({ writerModel: env.WRITER_MODEL, escalationModel: env.ESCALATION_MODEL, webSearch: false, client }).understand(STORY, "en");
  const x = u.usage;
  return `${x.model}: hasStory=${u.hasStory}, moneyAlreadySent=${u.moneyAlreadySent}, tokens in ${x.inputTokens} / out ${x.outputTokens} / cache read ${x.cacheReadTokens} / cache write ${x.cacheWriteTokens}, cost $${x.costUsd.toFixed(5)} | english: "${u.english.slice(0, 120)}"`;
});

// Free, no key: just checks the feed still parses.
await run("news", true, null, async (f) => {
  const items = await fetchCandidates(5, f);
  return `${items.length} headlines, e.g. "${items[0]?.title.slice(0, 60) ?? "none"}"`;
});

console.log(`\nLive provider smoke test${record ? " (recording fixtures)" : ""}`);
for (const r of results) {
  const mark = r.status === "ok" ? "✓" : r.status === "skipped" ? "-" : "✗";
  console.log(`${mark} ${r.name.padEnd(11)} ${(r.ms != null ? `${r.ms} ms` : "").padStart(8)}  ${r.detail}`);
}
process.exit(results.some((r) => r.status === "failed") ? 1 : 0);
