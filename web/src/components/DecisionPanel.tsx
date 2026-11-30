import { useI18n } from "../i18n";
import type { CheckResult, Stage } from "../lib/check";

const STAGES: Stage[] = ["transcribe", "understand", "judges", "writer", "opus", "basic_check"];
/** 850 → "850 ms", 2300 → "2.3 s". */
const fmt = (ms: number) => (ms < 1000 ? `${Math.max(1, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`);
const JUDGE_NAMES: Record<string, string> = { cloudflare: "Cloudflare Clef", openai: "OpenAI Decisions", mock: "Mock judge" };
/** "Cloudflare Clef" or "Cloudflare Clef-flash", from the model id the server reports. */
const judgeName = (provider: string, model?: string) =>
  provider === "cloudflare" && model?.endsWith("clef-flash") ? "Cloudflare Clef-flash" : (JUDGE_NAMES[provider] ?? provider);

/** "How Kavach decided": which stages ran, both judges, agreement, why it escalated, time and cost. */
export function DecisionPanel({ trace, scamTitle, defaultOpen = false }: { trace: CheckResult["trace"]; scamTitle: (id: string) => string; defaultOpen?: boolean }) {
  const { t } = useI18n();
  const ran = new Map(trace.stages.map((s) => [s.stage, s]));
  const visible = STAGES.filter((s) => ran.has(s));

  return (
    <details open={defaultOpen} className="group rounded-2xl border border-white/10 bg-white/[0.03] p-4" data-testid="decision-panel">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-medium">
        {t("trace.title")}
        <svg viewBox="0 0 20 20" className="size-4 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true">
          <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </summary>

      <ol className="mt-3 flex flex-wrap items-center gap-1.5 text-xs" aria-label={t("trace.title")}>
        {visible.map((s, i) => {
          const st = ran.get(s)!;
          const tone = st.status === "ok" ? "border-kavach-green/40 bg-kavach-green/10 text-emerald-200" : st.status === "failed" ? "border-kavach-red/40 bg-kavach-red/10 text-red-200" : "border-white/10 text-slate-400 line-through";
          return (
            <li key={s} className="flex items-center gap-1.5">
              {i > 0 && <span className="text-slate-600" aria-hidden="true">→</span>}
              <span className={`rounded-full border px-2.5 py-1 ${tone}`} title={st.model ?? st.detail}>
                {t(`trace.stage.${s}`)}
                {st.latencyMs > 0 && <span className="ms-1 opacity-70">{fmt(st.latencyMs)}</span>}
              </span>
            </li>
          );
        })}
      </ol>

      {trace.judges.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            {t("trace.judges")} · <span className={trace.agreement ? "text-emerald-300" : "text-amber-300"}>{t(trace.agreement ? "trace.agreed" : "trace.disagreed")}</span>
          </p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {trace.judges.map((j) => (
              <li key={j.provider + j.model} className="rounded-xl bg-black/20 p-3 text-sm">
                <p className="font-medium text-slate-200">{judgeName(j.provider, j.model)}</p>
                {j.ok ? (
                  <>
                    <p className="mt-1 text-slate-300">
                      <span lang="en">{j.verdict}</span> · {j.scamType ? scamTitle(j.scamType) : ""}
                    </p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`P(scam) ${Math.round((j.pScam ?? 0) * 100)}%`}>
                      <div className="h-full rounded-full bg-kavach-red" style={{ width: `${Math.round((j.pScam ?? 0) * 100)}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-slate-400" lang="en">P(scam) {Math.round((j.pScam ?? 0) * 100)}% · {fmt(j.latencyMs)}</p>
                  </>
                ) : (
                  <p className="mt-1 text-slate-400">{t("trace.unavailable")}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 text-sm text-slate-300">
        {trace.route === "fast" && <p>{t("trace.route.fast")}</p>}
        {trace.route === "basic" && <p>{t("trace.route.basic")}</p>}
        {trace.route === "opus" && (
          <>
            <p>{t("trace.route.opus")}</p>
            <ul className="mt-1 list-disc ps-5 text-slate-400">
              {trace.reasons.map((r) => (
                <li key={r}>{t(`trace.reason.${r}`)}</li>
              ))}
            </ul>
          </>
        )}
      </div>

      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
        <span>{t("trace.time", { seconds: (trace.totalLatencyMs / 1000).toFixed(1) })}</span>
        <span>{t("trace.cost", { cost: trace.costInr.toFixed(2) })}</span>
        <span>{t("trace.redacted", { count: trace.redactions })}</span>
        {trace.voiceProvider && <span lang="en">voice: {trace.voiceProvider}</span>}
      </p>
    </details>
  );
}
