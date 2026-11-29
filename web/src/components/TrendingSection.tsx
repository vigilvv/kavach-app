import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useI18n } from "../i18n";
import { fetchTrends, type Trends } from "../lib/trends";
import { ScamCard } from "./ScamCard";

/** Home: "Scams people are asking about today" — top 5 by today's checks. */
export function TrendingSection() {
  const { t, lang } = useI18n();
  const [data, setData] = useState<Trends | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    fetchTrends({ range: "day", lang, limit: 5 }, ac.signal).then(setData).catch(() => {});
    return () => ac.abort();
  }, [lang]);

  if (!data) return null;
  return (
    <section id="trending" aria-labelledby="trending-title" className="mx-auto mb-20 max-w-6xl px-4 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="trending-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("trend.title")}</h2>
        <Link to="/scams" className="inline-flex min-h-11 items-center text-sm font-medium text-kavach-red hover:underline">{t("trend.seeMore")}</Link>
      </div>
      <div className="-mx-4 mt-6 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-5">
        {data.items.map((item) => <ScamCard key={item.id} item={item} range="day" compact />)}
      </div>
      {data.demoData && <p className="mt-3 text-xs text-slate-400">{t("trend.demoNote")}</p>}
    </section>
  );
}
