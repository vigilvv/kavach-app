import { useId, useState } from "react";
import { useI18n } from "../i18n";
import type { Range, TrendItem } from "../lib/trends";
import { ScamIcon } from "./ScamIcon";

/** One scam type: icon, title, 2-line explanation, count badge, topic chip; tap to expand warning signs and steps. */
export function ScamCard({ item, range, compact }: { item: TrendItem; range: Range; compact?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <article className={`glass flex flex-col rounded-2xl p-5 text-start ${compact ? "w-72 shrink-0 snap-start sm:w-auto" : ""}`} data-testid="scam-card">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={panelId} className="flex flex-1 flex-col items-start gap-3 text-start">
        <div className="flex w-full items-start justify-between gap-3">
          <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${item.highStakes ? "bg-kavach-red/15 text-kavach-red" : "bg-white/10 text-slate-200"}`}>
            <ScamIcon name={item.icon} className="size-6" />
          </span>
          <span className="rounded-full bg-kavach-red/15 px-2.5 py-1 text-xs font-medium text-red-200" data-testid="scam-count">
            {t(`trend.count.${range}`, { count: item.count.toLocaleString() })}
          </span>
        </div>
        <h3 className="text-lg font-semibold leading-snug">{item.title}</h3>
        <p className={`text-sm leading-relaxed text-slate-300 ${open ? "" : "line-clamp-2"}`}>{item.short}</p>
        <span className="mt-auto rounded-full border border-white/10 px-2.5 py-0.5 text-xs text-slate-400">{item.topicName}</span>
      </button>
      {open && (
        <div id={panelId} className="mt-4 border-t border-white/10 pt-4 text-sm">
          <p className="font-semibold uppercase tracking-wider text-slate-400">{t("result.redFlags")}</p>
          <ul className="mt-2 space-y-1.5">
            {item.redFlags.map((f) => (
              <li key={f} className="flex gap-2 text-slate-200"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-kavach-red" aria-hidden="true" />{f}</li>
            ))}
          </ul>
          <p className="mt-4 font-semibold uppercase tracking-wider text-slate-400">{t("result.steps")}</p>
          <ol className="mt-2 list-decimal space-y-1.5 ps-5 text-slate-100">
            {item.steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
        </div>
      )}
    </article>
  );
}
