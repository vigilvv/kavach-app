import { useState } from "react";
import { NewsDrawer } from "../components/NewsDrawer";
import { NewsRow } from "../components/NewsSection";
import { useI18n } from "../i18n";
import { type NewsItem, useNews } from "../lib/news";

/** API maximum (server/src/routes/news.ts). */
const ALL_NEWS = 20;

/** /news: every stored scam story, newest first, with AI summaries in the site language. */
export function News() {
  const { t, lang } = useI18n();
  const data = useNews({ lang, limit: ALL_NEWS });
  const [open, setOpen] = useState<NewsItem | null>(null);

  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("news.allTitle")}</h1>
      <p className="mt-2 text-slate-300">{t("news.allSubtitle")}</p>
      <p className="mt-4 rounded-xl border border-kavach-amber/20 bg-kavach-amber/10 px-3 py-2 text-sm text-amber-200" data-testid="news-demo-note">
        {t("news.demoNote")}
      </p>
      <div className="mt-6 grid grid-cols-1 gap-3" data-testid="news-all">
        {data?.items.map((item) => <NewsRow key={item.id} item={item} onOpen={setOpen} />)}
      </div>
      {data && <p className="mt-3 text-xs text-slate-400">{data.sample ? t("news.sampleNote") : t("news.aiNote")}</p>}
      <NewsDrawer item={open} onClose={() => setOpen(null)} />
    </section>
  );
}
