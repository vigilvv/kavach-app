import { useState } from "react";
import { Link } from "react-router";
import { useI18n } from "../i18n";
import { formatNewsDate, type NewsItem, useNews } from "../lib/news";
import { NewsDrawer } from "./NewsDrawer";
import { NewsThumb } from "./NewsThumb";

/** One story row: thumbnail left, headline + snippet + source/date, "AI summary" button right. */
export function NewsRow({ item, onOpen, compact }: { item: NewsItem; onOpen: (i: NewsItem) => void; compact?: boolean }) {
  const { t, lang } = useI18n();
  const meta = [item.sample ? t("news.sample") : item.source, formatNewsDate(item.publishedAt, lang)].filter(Boolean).join(" · ");
  return (
    <article className={`glass flex min-w-0 items-center gap-3 rounded-2xl text-start sm:gap-4 ${compact ? "p-3" : "p-3 sm:p-4"}`} data-testid="news-card">
      <NewsThumb item={item} className={compact ? "size-14 rounded-xl" : "size-20 rounded-xl sm:h-24 sm:w-32"} />
      <div className="min-w-0 flex-1" lang={item.lang}>
        <h3 className={`font-semibold leading-snug ${compact ? "line-clamp-2 text-sm" : "line-clamp-2"}`}>{item.headline}</h3>
        {!compact && <p className="mt-1 hidden text-sm text-slate-300 sm:line-clamp-2">{item.whatHappened}</p>}
        <p className="mt-1 truncate text-xs text-slate-400">
          {item.isNew && <span className="me-2 rounded-full bg-kavach-violet/20 px-2 py-0.5 text-violet-100">{t("news.newScam")}</span>}
          {meta}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-kavach-violet/20 px-3 text-sm font-medium text-violet-100 hover:bg-kavach-violet/30 sm:px-4"
        data-testid="news-summary-button"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15z" /></svg>
        <span className="max-w-[6.5rem] text-center leading-tight sm:max-w-none">{t("news.aiSummary")}</span>
      </button>
    </article>
  );
}

/** Home: "Major scams reported this week" — the 3 newest stories (D-48) and a link to /news; summaries in the site language. */
export function NewsSection() {
  const { t, lang } = useI18n();
  const data = useNews({ lang, limit: 3 });
  const [open, setOpen] = useState<NewsItem | null>(null);

  if (!data || data.items.length === 0) return null;
  return (
    <section id="news" aria-labelledby="news-title" className="mx-auto mb-20 max-w-6xl px-4 sm:px-6">
      <h2 id="news-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("news.title")}</h2>
      <div className="mt-6 grid grid-cols-1 gap-3">
        {data.items.map((item) => <NewsRow key={item.id} item={item} onOpen={setOpen} />)}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-xs text-slate-400">{data.sample ? t("news.sampleNote") : t("news.aiNote")}</p>
        {!data.sample && <Link to="/news" className="inline-flex min-h-11 items-center text-sm font-medium text-kavach-red hover:underline" data-testid="news-see-all">{t("news.seeAll")}</Link>}
      </div>
      <NewsDrawer item={open} onClose={() => setOpen(null)} />
    </section>
  );
}
