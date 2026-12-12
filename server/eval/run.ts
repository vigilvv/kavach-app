/**
 * npm run eval -- [--mode pipeline|haiku-alone|both] [--subset N] [--lang hi,ta] [--threshold 0.85]
 *                 [--max-false-safe 0.05] [--concurrency 4]
 * Uses real providers when keys are set (spends credits: ask first), mocks with MOCK_PROVIDERS=true.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AnthropicThinker } from "../src/analysis/claude.js";
import { createPipelineDeps } from "../src/analysis/index.js";
import { MockThinker } from "../src/analysis/mockThinker.js";
import { type PipelineDeps, runCheck } from "../src/analysis/pipeline.js";
import { env } from "../src/config/env.js";
import { findLanguage } from "../src/config/languages.js";
import { type EvalItem, type EvalOutcome, summarize, toMarkdown } from "./metrics.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name: string, def?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};

const mode = arg("mode", "both")!;
const threshold = Number(arg("threshold", String(env.ESCALATION_CONFIDENCE)));
const maxFalseSafe = arg("max-false-safe") ? Number(arg("max-false-safe")) : null;
const concurrency = Number(arg("concurrency", "4"));
const langs = arg("lang")?.split(",");

let items = JSON.parse(fs.readFileSync(path.join(here, "dataset.json"), "utf8")) as EvalItem[];
if (langs) items = items.filter((i) => langs.includes(i.variant ?? i.lang));
const subset = arg("subset") ? Number(arg("subset")) : null;
if (subset && subset < items.length) {
  const step = items.length / subset; // spread across languages and labels
  items = Array.from({ length: subset }, (_, k) => items[Math.floor(k * step)]!);
}

function depsFor(m: "pipeline" | "haiku-alone"): PipelineDeps {
  if (m === "pipeline") return { ...createPipelineDeps(env), threshold };
  // Baseline (D-33): one LLM (Haiku) classifies and writes; no judges, no web search.
  const thinker = env.MOCK_PROVIDERS
    ? new MockThinker()
    : new AnthropicThinker({ apiKey: env.ANTHROPIC_API_KEY, writerModel: env.WRITER_MODEL, escalationModel: env.WRITER_MODEL, webSearch: false });
  return { thinker, judges: [], threshold };
}

async function evaluate(m: "pipeline" | "haiku-alone"): Promise<EvalOutcome[]> {
  const deps = depsFor(m);
  const out: EvalOutcome[] = [];
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const it = items[next++]!;
      const started = performance.now();
      try {
        const r = await runCheck({ transcript: { text: it.text, language: findLanguage(it.lang)?.code ?? null, provider: null }, uiLang: "en" }, deps);
        out.push({ id: it.id, group: it.variant ?? it.lang, label: it.label, expectedType: it.type, tricky: it.tricky, verdict: r.verdict, scamType: r.scamType, route: r.trace.route, latencyMs: r.trace.totalLatencyMs, costInr: r.trace.costInr,
          judges: r.trace.judges.map((j) => ({ provider: j.provider, verdict: j.verdict ?? null, pScam: j.pScam ?? null, scamType: j.scamType ?? null, ...(j.error ? { error: j.error } : {}) })),
          english: r.transcript.english,
          reply: { spoken: r.reply.spoken.text, redFlags: r.reply.card.redFlags },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`  ${it.id}: ${message}`);
        out.push({ id: it.id, group: it.variant ?? it.lang, label: it.label, expectedType: it.type, tricky: it.tricky, verdict: "error", scamType: null, route: "error", latencyMs: Math.round(performance.now() - started), costInr: 0, error: message });
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return out;
}

const modes = mode === "both" ? (["pipeline", "haiku-alone"] as const) : ([mode as "pipeline" | "haiku-alone"] as const);
const names = { pipeline: "Two judges + Haiku + Sonnet", "haiku-alone": "Haiku alone" };
console.log(`Kavach eval: ${items.length} stories, threshold ${threshold}, ${env.MOCK_PROVIDERS ? "MOCK providers" : "LIVE providers (spends credits)"}`);

const runs = [];
const outcomes: Record<string, EvalOutcome[]> = {};
for (const m of modes) {
  console.log(`\n▶ ${names[m]}`);
  const o = await evaluate(m);
  outcomes[m] = o;
  runs.push({ name: names[m], summary: summarize(o), singleCall: m === "haiku-alone" });
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const meta = `${new Date().toISOString()} · ${items.length} stories · threshold ${threshold} · ${env.MOCK_PROVIDERS ? "**mock providers (plumbing check only, not real accuracy)**" : "live providers"}`;
const md = toMarkdown(runs, meta);
console.log(`\n${md}`);
const dir = path.join(here, "results");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `${stamp}${env.MOCK_PROVIDERS ? "-mock" : ""}.md`), md);
fs.writeFileSync(path.join(dir, `${stamp}${env.MOCK_PROVIDERS ? "-mock" : ""}.json`), JSON.stringify({ meta, runs, outcomes }, null, 1));

if (maxFalseSafe !== null) {
  const worst = Math.max(...runs.map((r) => r.summary.falseSafeRate));
  if (runs[0]!.summary.falseSafeRate > maxFalseSafe) {
    console.error(`✗ false-safe rate ${(runs[0]!.summary.falseSafeRate * 100).toFixed(1)}% exceeds ${maxFalseSafe * 100}%`);
    process.exit(1);
  }
  console.log(`✓ false-safe rate within ${maxFalseSafe * 100}% (worst across modes ${(worst * 100).toFixed(1)}%)`);
}
