import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { useI18n } from "../i18n";
import { useAuth } from "../lib/auth";
import { deleteCheck, fetchHistory, type HistoryItem } from "../lib/history";

const DOT: Record<string, string> = { scam: "bg-kavach-red", likely_scam: "bg-orange-400", unclear: "bg-kavach-amber", likely_safe: "bg-kavach-green" };

function HistoryCard({ item, onDelete }: { item: HistoryItem; onDelete: () => void }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const when = new Intl.DateTimeFormat(`${lang}-IN`, { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.createdAt));
  return (
    <article className="glass rounded-2xl p-5 text-start" data-testid="history-item">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold" lang={item.card.lang}>
            <span className={`size-2.5 shrink-0 rounded-full ${DOT[item.verdict] ?? "bg-slate-400"}`} aria-hidden="true" />
            {item.card.verdictLine}
          </p>
          <p className="mt-0.5 text-sm text-slate-400"><span lang={item.card.lang}>{item.card.scamTitle}</span> · {when}</p>
        </div>
        <button type="button" onClick={onDelete} className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-white/15 px-4 text-sm hover:bg-white/10" data-testid="history-delete">
          {t("history.delete")}
        </button>
      </div>
      <p className="mt-3 leading-relaxed text-slate-200" lang={item.card.lang}>{item.card.summary}</p>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-kavach-violet hover:underline">
        {t(open ? "history.less" : "history.more")}
      </button>
      {open && (
        <div className="mt-2 space-y-4 border-t border-white/10 pt-4 text-sm">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{t("voice.heard")}</p>
            <p className="mt-1 whitespace-pre-line text-slate-300" lang={item.saidLang}>{item.said}</p>
          </div>
          <div lang={item.card.lang}>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t("result.redFlags")}</p>
            <ul className="mt-2 space-y-1.5">
              {item.card.redFlags.map((f) => (
                <li key={f} className="flex gap-2 text-slate-200"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-kavach-red" aria-hidden="true" />{f}</li>
              ))}
            </ul>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">{t("result.steps")}</p>
            <ol className="mt-2 list-decimal space-y-1.5 ps-5 text-slate-100">
              {item.card.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
          </div>
        </div>
      )}
    </article>
  );
}

/** /history: the logged-in user's earlier checks (redacted text + result card). */
export function History() {
  const { t } = useI18n();
  const { user, loading } = useAuth();
  const [items, setItems] = useState<HistoryItem[] | null>(null);

  useEffect(() => {
    if (!user) return;
    const ac = new AbortController();
    fetchHistory(ac.signal).then(setItems).catch(() => setItems([]));
    return () => ac.abort();
  }, [user]);

  if (loading) return null;
  if (!user) return <Navigate to="/login?next=/history" replace />;

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <h1 className="text-3xl font-semibold tracking-tight">{t("history.title")}</h1>
      <p className="mt-2 text-sm text-slate-400">{t("history.subtitle")}</p>
      <div className="mt-8 grid grid-cols-1 gap-4" data-testid="history-list">
        {items?.length === 0 && (
          <div className="glass rounded-2xl p-6 text-center text-slate-300">
            <p>{t("history.empty")}</p>
            <Link to="/" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-kavach-red-strong px-5 font-medium text-white hover:brightness-95">{t("history.new")}</Link>
          </div>
        )}
        {items?.map((i) => (
          <HistoryCard
            key={i.id}
            item={i}
            onDelete={async () => {
              if (await deleteCheck(i.id)) setItems((list) => list?.filter((x) => x.id !== i.id) ?? null);
            }}
          />
        ))}
      </div>
    </section>
  );
}
