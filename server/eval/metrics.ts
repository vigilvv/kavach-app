/** Eval scoring. A wrong "safe" on a real scam is the costliest mistake, so false-safe rate is the headline metric. */
export interface EvalItem {
  id: string;
  lang: string;
  variant?: string;
  label: "scam" | "genuine";
  type: string | null;
  tricky: boolean;
  text: string;
}

export interface EvalOutcome {
  id: string;
  group: string; // language or variant (e.g. hinglish)
  label: "scam" | "genuine";
  expectedType: string | null;
  tricky: boolean;
  verdict: "scam" | "likely_scam" | "unclear" | "likely_safe" | "error";
  scamType: string | null;
  route: "fast" | "opus" | "basic" | "error";
  latencyMs: number;
  costInr: number;
  // Detail for reading single stories (results JSON only; not used in the metrics).
  judges?: Array<{ provider: string; verdict: string | null; pScam: number | null; scamType: string | null; error?: string }>;
  english?: string;
  reply?: { spoken: string; redFlags: string[] };
  error?: string;
}

const risky = (v: EvalOutcome["verdict"]) => v === "scam" || v === "likely_scam";
const pct = (a: number, b: number) => (b === 0 ? 0 : a / b);

export interface Summary {
  n: number;
  scams: number;
  genuine: number;
  /** Scams flagged scam/likely_scam. */
  recall: number;
  /** Of everything flagged, how much really was a scam. */
  precision: number;
  /** Scams called likely_safe: the key metric. */
  falseSafeRate: number;
  /** Scams called unclear or likely_safe. */
  missRate: number;
  /** Genuine stories flagged scam/likely_scam. */
  falseAlarmRate: number;
  trickyFalseAlarmRate: number;
  /** Correct scam type among flagged scams. */
  typeAccuracy: number;
  routeShare: Record<"fast" | "opus" | "basic" | "error", number>;
  avgLatencyMs: number;
  p90LatencyMs: number;
  avgCostInr: number;
  errors: number;
  byGroup: Record<string, { n: number; recall: number; falseSafeRate: number; falseAlarmRate: number }>;
}

export function summarize(out: EvalOutcome[]): Summary {
  const scams = out.filter((o) => o.label === "scam");
  const genuine = out.filter((o) => o.label === "genuine");
  const flagged = out.filter((o) => risky(o.verdict));
  const caught = scams.filter((o) => risky(o.verdict));
  const lat = out.map((o) => o.latencyMs).sort((a, b) => a - b);
  const routeShare = { fast: 0, opus: 0, basic: 0, error: 0 };
  for (const o of out) routeShare[o.route] += 1 / out.length;
  const byGroup: Summary["byGroup"] = {};
  for (const g of [...new Set(out.map((o) => o.group))]) {
    const rows = out.filter((o) => o.group === g);
    const s = rows.filter((o) => o.label === "scam");
    const gen = rows.filter((o) => o.label === "genuine");
    byGroup[g] = {
      n: rows.length,
      recall: pct(s.filter((o) => risky(o.verdict)).length, s.length),
      falseSafeRate: pct(s.filter((o) => o.verdict === "likely_safe").length, s.length),
      falseAlarmRate: pct(gen.filter((o) => risky(o.verdict)).length, gen.length),
    };
  }
  return {
    n: out.length,
    scams: scams.length,
    genuine: genuine.length,
    recall: pct(caught.length, scams.length),
    precision: pct(flagged.filter((o) => o.label === "scam").length, flagged.length),
    falseSafeRate: pct(scams.filter((o) => o.verdict === "likely_safe").length, scams.length),
    missRate: pct(scams.filter((o) => o.verdict === "unclear" || o.verdict === "likely_safe" || o.verdict === "error").length, scams.length),
    falseAlarmRate: pct(genuine.filter((o) => risky(o.verdict)).length, genuine.length),
    trickyFalseAlarmRate: pct(genuine.filter((o) => o.tricky && risky(o.verdict)).length, genuine.filter((o) => o.tricky).length),
    typeAccuracy: pct(caught.filter((o) => o.scamType === o.expectedType).length, caught.length),
    routeShare,
    avgLatencyMs: Math.round(lat.reduce((a, b) => a + b, 0) / Math.max(1, lat.length)),
    p90LatencyMs: lat[Math.min(lat.length - 1, Math.floor(lat.length * 0.9))] ?? 0,
    avgCostInr: out.reduce((a, o) => a + o.costInr, 0) / Math.max(1, out.length),
    errors: out.filter((o) => o.verdict === "error").length,
    byGroup,
  };
}

const p = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Comparison table across runs (e.g. "two judges + Haiku + Sonnet" vs "Haiku alone").
 * singleCall: a baseline with no judges and no routing (every story is one Haiku call). */
export function toMarkdown(runs: Array<{ name: string; summary: Summary; singleCall?: boolean }>, meta: string): string {
  const head = `| Metric | ${runs.map((r) => r.name).join(" | ")} |\n|---|${runs.map(() => "---").join("|")}|`;
  const row = (label: string, f: (s: Summary, r: (typeof runs)[number]) => string) => `| ${label} | ${runs.map((r) => f(r.summary, r)).join(" | ")} |`;
  const lines = [
    head,
    row("**False-safe rate** (scam called safe)", (s) => `**${p(s.falseSafeRate)}**`),
    row("Scams caught (recall)", (s) => p(s.recall)),
    row("Precision", (s) => p(s.precision)),
    row("Missed scams (unclear or safe)", (s) => p(s.missRate)),
    row("False alarms on genuine stories", (s) => p(s.falseAlarmRate)),
    row("False alarms on tricky genuine stories", (s) => p(s.trickyFalseAlarmRate)),
    row("Correct scam type (caught scams)", (s) => p(s.typeAccuracy)),
    row("Route: fast path (judges agree scam, Haiku writes) / expert check (Sonnet + web search) / basic check", (s, r) =>
      r.singleCall ? `one Haiku call, no judges or web search (${p(1 - s.routeShare.error)})` : `${p(s.routeShare.fast)} / ${p(s.routeShare.opus)} / ${p(s.routeShare.basic)}`),
    row("Avg / p90 latency", (s) => `${(s.avgLatencyMs / 1000).toFixed(2)} s / ${(s.p90LatencyMs / 1000).toFixed(2)} s`),
    row("Avg cost per check", (s) => `₹${s.avgCostInr.toFixed(3)}`),
    row("Errors", (s) => String(s.errors)),
  ];
  const groups = [...new Set(runs.flatMap((r) => Object.keys(r.summary.byGroup)))];
  const byLang = [
    `| Language | ${runs.map((r) => `${r.name}: recall / false-safe / false alarm`).join(" | ")} |`,
    `|---|${runs.map(() => "---").join("|")}|`,
    ...groups.map((g) => `| ${g} | ${runs.map((r) => { const b = r.summary.byGroup[g]; return b ? `${p(b.recall)} / ${p(b.falseSafeRate)} / ${p(b.falseAlarmRate)}` : "-"; }).join(" | ")} |`),
  ];
  return `# Kavach eval results\n\n${meta}\n\n${lines.join("\n")}\n\n## By language\n\n${byLang.join("\n")}\n`;
}
