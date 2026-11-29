import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { useI18n } from "../i18n";
import { formatNewsDate, type NewsItem } from "../lib/news";
import { NewsThumb } from "./NewsThumb";

/** AI summary of one news story: side drawer on desktop, bottom sheet on phones. */
export function NewsDrawer({ item, onClose }: { item: NewsItem | null; onClose: () => void }) {
  const { t, lang } = useI18n();
  const reduce = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!item) return;
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      prev?.focus?.();
    };
  }, [item, onClose]);

  return (
    <AnimatePresence>
      {item && (
        <motion.div className="fixed inset-0 z-[60] flex items-end justify-end sm:items-stretch" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="news-drawer-title"
            data-testid="news-drawer"
            initial={reduce ? { opacity: 0 } : { x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { x: 40, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="relative max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-ink-800/95 p-5 pb-8 text-start shadow-2xl backdrop-blur-xl sm:max-h-none sm:max-w-md sm:rounded-none sm:rounded-s-3xl sm:p-7"
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15 sm:hidden" aria-hidden="true" />
            <button ref={closeRef} type="button" onClick={onClose} aria-label={t("result.close")} className="absolute end-4 top-4 grid size-10 place-items-center rounded-full hover:bg-white/10">
              <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>

            <NewsThumb item={item} className="h-40 w-full rounded-2xl" />
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              {!item.sample && (
                <span className={`rounded-full px-2.5 py-1 font-medium ${item.isNew ? "bg-kavach-violet/20 text-violet-100" : "bg-kavach-red/15 text-red-200"}`}>
                  {item.isNew ? `${t("news.newScam")}: ${item.scamTypeName}` : item.scamTypeName}
                </span>
              )}
              {item.sample && <span className="rounded-full border border-white/15 px-2.5 py-1 text-slate-300">{t("news.sample")}</span>}
            </div>
            <h2 id="news-drawer-title" className="mt-3 pe-8 text-xl font-semibold leading-snug" lang={item.lang}>{item.headline}</h2>
            {(item.source || item.publishedAt) && (
              <p className="mt-1 text-sm text-slate-400">{[item.source, formatNewsDate(item.publishedAt, lang)].filter(Boolean).join(" · ")}</p>
            )}

            {!item.sample && <p className="mt-5 text-xs font-medium uppercase tracking-wider text-kavach-violet">{t("news.aiSummary")}</p>}
            <div lang={item.lang}>
              <h3 className="mt-3 text-sm font-semibold uppercase tracking-wider text-slate-400">{t("news.whatHappened")}</h3>
              <p className="mt-1 leading-relaxed text-slate-100">{item.whatHappened}</p>
              {item.howItWorked && (
                <>
                  <h3 className="mt-4 text-sm font-semibold uppercase tracking-wider text-slate-400">{t("news.howItWorked")}</h3>
                  <p className="mt-1 leading-relaxed text-slate-100">{item.howItWorked}</p>
                </>
              )}
              <h3 className="mt-4 text-sm font-semibold uppercase tracking-wider text-slate-400">{t("result.redFlags")}</h3>
              <ul className="mt-2 space-y-1.5">
                {item.redFlags.map((f) => (
                  <li key={f} className="flex gap-2 text-slate-200"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-kavach-red" aria-hidden="true" />{f}</li>
                ))}
              </ul>
              <h3 className="mt-4 text-sm font-semibold uppercase tracking-wider text-slate-400">{t("news.staySafe")}</h3>
              <ol className="mt-2 list-decimal space-y-1.5 ps-5 text-slate-100">
                {item.staySafe.map((s) => <li key={s}>{s}</li>)}
              </ol>
            </div>

            {item.lang !== lang && <p className="mt-4 rounded-xl bg-white/5 px-3 py-2 text-xs text-slate-400">{t("news.untranslated")}</p>}
            <p className="mt-4 text-xs text-slate-400">{item.sample ? t("news.sampleNote") : t("news.aiNote")}</p>

            <a href={item.url} target="_blank" rel="noreferrer" className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-white/15 px-4 font-medium hover:bg-white/10" data-testid="news-read-full">
              {item.sample ? t("result.report") : t("news.readFull")} ↗
            </a>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
