import { useState } from "react";
import { useI18n } from "../i18n";
import { type NewsItem, useNews } from "../lib/news";
import { NewsDrawer } from "./NewsDrawer";
import { NewsRow } from "./NewsSection";

/** Result card: 3 recent news stories, same scam type first. Hidden when there is only sample news. */
export function RelatedNews({ scamType }: { scamType: string }) {
  const { t, lang } = useI18n();
  const data = useNews({ lang, limit: 3, type: scamType });
  const items = data && !data.sample ? data.items : [];
  const [open, setOpen] = useState<NewsItem | null>(null);

  if (items.length === 0) return null;
  return (
    <div className="mt-6" data-testid="related-news">
      <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{t("news.related")}</h3>
      <div className="mt-2 grid grid-cols-1 gap-2">
        {items.map((i) => <NewsRow key={i.id} item={i} onOpen={setOpen} compact />)}
      </div>
      <NewsDrawer item={open} onClose={() => setOpen(null)} />
    </div>
  );
}
