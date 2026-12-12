import { findLanguage } from "@shared/languages";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { type MessageKey, useI18n } from "../i18n";
import { fetchInsights, type InsightRange, type Insights as Data } from "../lib/insights";
import { useStatus } from "../lib/useStatus";

const RANGES: InsightRange[] = ["day", "week", "month"];
const KIND_KEY: Record<string, MessageKey> = { stt: "insights.kind.stt", tts: "insights.kind.tts", llm: "insights.kind.llm" };
const PROVIDER_NAMES: Record<string, string> = { elevenlabs: "ElevenLabs", cloudflare: "Cloudflare Clef", openai: "OpenAI Decisions", anthropic: "Anthropic", mock: "Mock", browser: "Browser", whatsapp: "WhatsApp" };

/** /insights: public, anonymous metrics of real checks (demo seed data excluded). */
export function Insights() {
  const { t, lang } = useI18n();
  const { status } = useStatus();
  const [range, setRange] = useState<InsightRange>("month");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    setError(false);
    fetchInsights(range, lang, ac.signal).then(setData).catch((e: unknown) => !(e instanceof DOMException) && setError(true));
    return () => ac.abort();
  }, [range, lang]);

  const locale = `${lang}-IN`;
  const num = (n: number, d = 0) => n.toLocaleString(locale, { maximumFractionDigits: d, minimumFractionDigits: d });
  const secs = (ms: number | null) => (ms == null ? "–" : num(ms / 1000, 1));
  const inr = (v: number | null, d = 2) => (v == null ? "–" : `₹${num(v, d)}`);
  const pct = (s: number) => `${num(s * 100)}%`;
  const fast = data?.routes.find((r) => r.route === "fast");
  const empty = data && data.totals.checks === 0;

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6" aria-labelledby="insights-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 id="insights-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("insights.title")}</h1>
          <p className="mt-2 text-slate-300">{t("insights.subtitle")}</p>
        </div>
        {status?.mock && <span className="rounded-full border border-kavach-amber/30 bg-kavach-amber/10 px-3 py-1 text-xs text-amber-200">{t("insights.mock")}</span>}
      </div>

      <div role="tablist" aria-label={t("insights.title")} className="mt-8 inline-flex max-w-full overflow-x-auto rounded-full border border-white/10 bg-white/5 p-1">
        {RANGES.map((r) => (
          <button key={r} role="tab" aria-selected={range === r} onClick={() => setRange(r)} className={`min-h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-sm ${range === r ? "bg-white/15 font-medium text-white" : "text-slate-300 hover:text-white"}`}>
            {t(`insights.range.${r}`)}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="mt-6 text-amber-200">{t("insights.error")}</p>}

      {data && (
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4" data-testid="insights">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Tile label={t("insights.checks")} value={num(data.totals.checks)} testid="tile-checks" />
            <Tile label={t("insights.avgLatency")} value={`${secs(data.totals.avgLatencyMs)} s`} hint={data.totals.p90LatencyMs != null ? t("insights.p90", { seconds: secs(data.totals.p90LatencyMs) }) : undefined} />
            <Tile label={t("insights.avgCost")} value={inr(data.totals.avgCostInr, 3)} hint={t("insights.totalCost", { cost: inr(data.totals.totalCostInr) })} />
            <Tile label={t("insights.fastShare")} value={empty ? "–" : pct(fast?.share ?? 0)} hint={t("insights.fastShareHint")} />
          </div>

          {empty && (
            <p className="glass rounded-2xl p-5 text-slate-300" data-testid="insights-empty">
              {t("insights.empty")}{" "}
              <Link to="/" className="font-medium text-white underline underline-offset-4">{t("insights.tryOne")}</Link>
            </p>
          )}

          <Card title={t("insights.overTime")}>
            <Columns series={data.series} range={range} locale={locale} label={(n) => t("insights.checksN", { count: num(n) })} />
          </Card>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <Card title={t("insights.routes")}>
              <ul className="space-y-4">
                {data.routes.map((r) => (
                  <li key={r.route}>
                    <Bar label={t(`insights.route.${r.route}`)} share={r.share} value={`${num(r.count)} · ${pct(r.share)}`} />
                    <p className="mt-1 text-xs text-slate-400">{t("insights.routeStats", { seconds: secs(r.avgLatencyMs), cost: inr(r.avgCostInr, 3) })}</p>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title={t("insights.verdicts")}>
              <ul className="space-y-4">
                {data.verdicts.map((v) => (
                  <li key={v.verdict}><Bar label={t(`insights.verdict.${v.verdict}`)} share={v.share} value={`${num(v.count)} · ${pct(v.share)}`} /></li>
                ))}
              </ul>
            </Card>
            <Card title={t("insights.languages")}>
              {data.languages.length ? (
                <ul className="space-y-3">
                  {data.languages.slice(0, 8).map((l) => {
                    const info = findLanguage(l.code);
                    return <li key={l.code}><Bar label={info ? `${info.nativeName} · ${info.name}` : l.code} share={l.share} value={pct(l.share)} /></li>;
                  })}
                </ul>
              ) : <Nothing />}
            </Card>
            <Card title={t("insights.topTypes")}>
              {data.scamTypes.length ? (
                <ul className="space-y-3">
                  {data.scamTypes.map((s) => <li key={s.id}><Bar label={s.title} share={s.count / (data.scamTypes[0]?.count || 1)} value={num(s.count)} /></li>)}
                </ul>
              ) : <Nothing />}
            </Card>
          </div>

          <Card title={t("insights.providers")}>
            {data.providers.length || data.voice.length ? (
              <div className="-mx-2 overflow-x-auto" tabIndex={0} role="region" aria-label={t("insights.providers")}>
                <table className="w-full min-w-[32rem] text-start text-sm" data-testid="provider-table">
                  <thead className="text-xs text-slate-400">
                    <tr>
                      <th scope="col" className="px-2 py-2 text-start font-medium">{t("insights.col.provider")}</th>
                      <th scope="col" className="px-2 py-2 text-end font-medium">{t("insights.col.calls")}</th>
                      <th scope="col" className="px-2 py-2 text-end font-medium">{t("insights.col.success")}</th>
                      <th scope="col" className="px-2 py-2 text-end font-medium">{t("insights.col.failovers")}</th>
                      <th scope="col" className="px-2 py-2 text-end font-medium">{t("insights.col.latency")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {data.providers.map((p) => (
                      <tr key={`${p.kind}:${p.provider}`}>
                        <th scope="row" className="px-2 py-2.5 text-start font-normal">
                          <span className="text-white">{PROVIDER_NAMES[p.provider] ?? p.provider}</span>
                          <span className="ms-2 text-xs text-slate-400">{KIND_KEY[p.kind] ? t(KIND_KEY[p.kind]!) : p.kind}</span>
                        </th>
                        <td className="px-2 py-2.5 text-end tabular-nums">{num(p.total)}</td>
                        <td className="px-2 py-2.5 text-end tabular-nums">
                          <Health rate={p.successRate} text={p.successRate == null ? "–" : pct(p.successRate)} />
                        </td>
                        <td className="px-2 py-2.5 text-end tabular-nums">{num(p.failovers + p.errors)}</td>
                        <td className="px-2 py-2.5 text-end tabular-nums">{secs(p.avgLatencyMs)} s</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data.voice.length > 0 && (
                  <p className="mt-3 px-2 text-xs text-slate-400">
                    {t("insights.voice")}: {data.voice.map((v) => `${PROVIDER_NAMES[v.provider] ?? v.provider} ${pct(v.share)}`).join(" · ")}
                  </p>
                )}
              </div>
            ) : <Nothing />}
          </Card>

          {data.totals.liveSampleChecks > 0 && (
            <p className="glass rounded-2xl px-5 py-3 text-sm text-slate-300" data-testid="insights-live-sample">
              {t("insights.liveSample", { count: num(data.totals.liveSampleChecks) })}
            </p>
          )}

          <p className="text-xs text-slate-400">
            {t("insights.privacy")} {t("insights.updated", { time: new Date(data.generatedAt).toLocaleTimeString(locale, { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }) })}
          </p>
        </div>
      )}
    </section>
  );
}

function Tile({ label, value, hint, testid }: { label: string; value: string; hint?: string; testid?: string }) {
  return (
    <div className="glass min-w-0 rounded-2xl p-4 sm:p-5" data-testid={testid}>
      <p className="text-sm text-slate-300">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-white" dir="ltr">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="glass min-w-0 rounded-2xl p-5" aria-label={title}>
      <h2 className="mb-4 text-base font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}

function Nothing() {
  return <p className="text-sm text-slate-400">–</p>;
}

/** Horizontal single-hue bar: label + value as text, the bar only shows proportion. */
function Bar({ label, share, value }: { label: string; share: number; value: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-slate-200">{label}</span>
        <span className="shrink-0 tabular-nums text-slate-300" dir="ltr">{value}</span>
      </div>
      <div className="mt-1.5 h-2 rounded-full bg-white/[0.06]" aria-hidden="true">
        <div className="h-full rounded-full bg-kavach-violet" style={{ width: `${Math.max(share > 0 ? 2 : 0, Math.min(100, share * 100))}%` }} />
      </div>
    </div>
  );
}

function Health({ rate, text }: { rate: number | null; text: string }) {
  const tone = rate == null ? "bg-slate-500" : rate >= 0.98 ? "bg-kavach-green" : rate >= 0.9 ? "bg-kavach-amber" : "bg-kavach-red";
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`size-2 rounded-full ${tone}`} aria-hidden="true" />
      {text}
    </span>
  );
}

/** Column chart of checks per hour (today) or per day, with hover/focus tooltips and a screen-reader table. */
function Columns({ series, range, locale, label }: { series: Data["series"]; range: InsightRange; locale: string; label: (n: number) => string }) {
  const max = Math.max(1, ...series.map((s) => s.count));
  const when = (tt: string) => {
    const d = new Date(range === "day" ? `${tt}:00` : `${tt}T00:00:00`);
    return range === "day" ? d.toLocaleTimeString(locale, { hour: "numeric" }) : d.toLocaleDateString(locale, { day: "numeric", month: "short" });
  };
  const every = Math.ceil(series.length / 8);
  return (
    <div>
      <div className="flex h-40 items-end gap-[2px]" dir="ltr" aria-hidden="true">
        {series.map((s) => (
          <div key={s.t} className="group relative flex h-full min-w-0 flex-1 items-end">
            <div className="w-full rounded-t-[4px] bg-kavach-violet/80 transition-colors group-hover:bg-kavach-violet" style={{ height: `${(s.count / max) * 100}%`, minHeight: s.count ? 3 : 1 }} />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/10 bg-ink-800 px-2 py-1 text-xs text-white shadow-lg group-hover:block">
              {when(s.t)} · {label(s.count)}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-[2px] text-[10px] text-slate-400" dir="ltr" aria-hidden="true">
        {series.map((s, i) => <span key={s.t} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">{i % every === 0 ? when(s.t) : ""}</span>)}
      </div>
      <table className="sr-only">
        <tbody>{series.map((s) => <tr key={s.t}><th scope="row">{when(s.t)}</th><td>{label(s.count)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
