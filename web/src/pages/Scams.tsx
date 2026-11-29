import { useEffect, useState } from "react";
import { ScamCard } from "../components/ScamCard";
import { useI18n } from "../i18n";
import { fetchTrends, type Range, type Trends } from "../lib/trends";

const RANGES: Range[] = ["day", "week", "month", "year"];

/** /scams: every scam type, filtered by topic and time range, sorted by number of checks. */
export function Scams() {
  const { t, lang } = useI18n();
  const [range, setRange] = useState<Range>("day");
  const [topic, setTopic] = useState<string | null>(null);
  const [data, setData] = useState<Trends | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    setError(false);
    fetchTrends({ range, lang, topic: topic ?? undefined }, ac.signal).then(setData).catch((e: unknown) => !(e instanceof DOMException) && setError(true));
    return () => ac.abort();
  }, [range, topic, lang]);

  const chip = (active: boolean) =>
    `inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm transition-colors ${active ? "border-kavach-red/60 bg-kavach-red/15 text-white" : "border-white/15 text-slate-300 hover:bg-white/10"}`;

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("scams.title")}</h1>
      <p className="mt-2 text-slate-300">{t("scams.subtitle")}</p>

      <div role="tablist" aria-label={t("scams.title")} className="mt-8 inline-flex max-w-full overflow-x-auto rounded-full border border-white/10 bg-white/5 p-1">
        {RANGES.map((r) => (
          <button key={r} role="tab" aria-selected={range === r} onClick={() => setRange(r)} className={`min-h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-sm ${range === r ? "bg-white/15 font-medium text-white" : "text-slate-300 hover:text-white"}`}>
            {t(`trend.range.${r}`)}
          </button>
        ))}
      </div>

      <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0" data-testid="topic-chips">
        <button type="button" aria-pressed={topic === null} onClick={() => setTopic(null)} className={chip(topic === null)}>{t("trend.all")}</button>
        {data?.topics.map((tp) => (
          <button key={tp.id} type="button" aria-pressed={topic === tp.id} onClick={() => setTopic(tp.id)} className={chip(topic === tp.id)}>{tp.name}</button>
        ))}
      </div>

      {error && <p role="alert" className="mt-6 text-amber-200">{t("voice.error")}</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="scam-list">
        {data?.items.map((item) => <ScamCard key={`${range}-${item.id}`} item={item} range={range} />)}
      </div>
      {data?.demoData && <p className="mt-4 text-xs text-slate-400">{t("trend.demoNote")}</p>}
    </section>
  );
}
