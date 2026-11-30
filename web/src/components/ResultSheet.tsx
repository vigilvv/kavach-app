import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { useI18n } from "../i18n";
import type { Card, CheckResult, Verdict } from "../lib/check";
import { DecisionPanel } from "./DecisionPanel";

/** "Share on WhatsApp" is hidden for now; set true to bring it back. */
const SHOW_SHARE = false;

const TONE: Record<Verdict, { ring: string; bg: string; text: string; dot: string }> = {
  scam: { ring: "border-kavach-red/50", bg: "bg-kavach-red/15", text: "text-red-100", dot: "bg-kavach-red" },
  likely_scam: { ring: "border-orange-400/50", bg: "bg-orange-400/15", text: "text-orange-100", dot: "bg-orange-400" },
  unclear: { ring: "border-kavach-amber/50", bg: "bg-kavach-amber/10", text: "text-amber-100", dot: "bg-kavach-amber" },
  likely_safe: { ring: "border-kavach-green/50", bg: "bg-kavach-green/10", text: "text-emerald-100", dot: "bg-kavach-green" },
};

interface Props {
  result: CheckResult | null;
  /** The card in the current site language (useCardInLanguage), and whether a translation is on its way or failed. */
  card: Card | undefined;
  translating: boolean;
  notTranslated: boolean;
  screenshotUrl?: string;
  speaking: boolean;
  onListen: (speed: number) => void;
  onSpeakAgain: () => void;
  onAnswerFollowUp: () => void;
  onClose: () => void;
  scamTitle: (id: string) => string;
}

/** The answer: verdict, red flags, steps, actions, follow-up and "How Kavach decided". Modal on desktop, bottom sheet on phones. */
export function ResultSheet({ result, card, translating, notTranslated, screenshotUrl, speaking, onListen, onSpeakAgain, onAnswerFollowUp, onClose, scamTitle }: Props) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!result) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result, onClose]);

  const tone = card ? TONE[card.verdict] : TONE.unclear;
  const shareUrl = card
    ? `https://wa.me/?text=${encodeURIComponent(t("result.shareText", { verdict: card.verdictLine, title: card.scamTitle, summary: card.summary }))}`
    : "#";

  return (
    <AnimatePresence>
      {result && card && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="result-verdict"
            data-testid="result-sheet"
            data-verdict={card.verdict}
            initial={reduce ? { opacity: 0 } : { y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { y: 40, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-ink-800/95 p-5 pb-8 text-start shadow-2xl backdrop-blur-xl sm:rounded-3xl sm:p-7"
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/15 sm:hidden" aria-hidden="true" />
            <button ref={closeRef} type="button" onClick={onClose} aria-label={t("result.close")} className="absolute end-4 top-4 grid size-10 place-items-center rounded-full hover:bg-white/10">
              <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>

            <p className="sr-only">{t("result.label")}</p>
            <div className={`rounded-2xl border ${tone.ring} ${tone.bg} p-4 pe-12`}>
              <p id="result-verdict" className={`flex items-center gap-2 text-xl font-semibold sm:text-2xl ${tone.text}`} lang={card.lang}>
                <span className={`size-3 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
                {card.verdictLine}
              </p>
              <p className="mt-1 text-sm text-slate-300" lang={card.lang}>{card.scamTitle}</p>
            </div>

            {(translating || notTranslated) && (
              <p role="status" className="mt-3 flex items-center gap-2 text-sm text-slate-300" data-testid="card-translating">
                {translating && <span className="size-3 animate-spin rounded-full border-2 border-white/20 border-t-white/70" aria-hidden="true" />}
                {t(translating ? "result.translating" : "result.notTranslated")}
              </p>
            )}

            {result.caution && (
              <p role="note" className="mt-3 rounded-xl border border-kavach-amber/30 bg-kavach-amber/10 px-3 py-2 text-sm text-amber-100">{t(`caution.${result.caution}`)}</p>
            )}

            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={() => onListen(1)} disabled={speaking} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium hover:bg-white/15 disabled:opacity-60">
                <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
                {t("voice.listen")}
              </button>
            </div>

            <p className="mt-5 leading-relaxed text-slate-100" lang={card.lang}>{card.summary}</p>

            {result.followUpQuestion && (
              <div className="mt-4 rounded-2xl border border-kavach-violet/40 bg-kavach-violet/10 p-4">
                <p className="text-xs font-medium uppercase tracking-wider text-violet-200">{t("result.followUp")}</p>
                <p className="mt-1 text-slate-100" lang={result.reply.spoken.lang}>{result.followUpQuestion}</p>
                <button type="button" onClick={onAnswerFollowUp} className="mt-3 inline-flex min-h-11 items-center rounded-full bg-kavach-violet/30 px-4 text-sm font-medium hover:bg-kavach-violet/40">
                  {t("result.answer")}
                </button>
              </div>
            )}

            <h3 className="mt-6 text-sm font-semibold uppercase tracking-wider text-slate-400">{t("result.redFlags")}</h3>
            <ul className="mt-2 space-y-1.5" lang={card.lang}>
              {card.redFlags.map((f) => (
                <li key={f} className="flex gap-2 text-slate-200"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-kavach-red" aria-hidden="true" />{f}</li>
              ))}
            </ul>

            <h3 className="mt-6 text-sm font-semibold uppercase tracking-wider text-slate-400">{t("result.steps")}</h3>
            <ol className="mt-2 space-y-2" lang={card.lang}>
              {card.steps.map((s, i) => (
                <li key={s} className="flex gap-3 text-slate-100">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-semibold">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>

            <div className={`mt-6 grid gap-2 ${SHOW_SHARE ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
              <a href="tel:1930" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-kavach-red-strong px-4 font-semibold text-white hover:brightness-95">{t("result.call1930")}</a>
              <a href="https://cybercrime.gov.in" target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/15 px-4 hover:bg-white/10">{t("result.report")}</a>
              {SHOW_SHARE && <a href={shareUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/15 px-4 hover:bg-white/10">{t("result.share")}</a>}
            </div>

            <div className="mt-6 rounded-2xl bg-black/20 p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{t("voice.heard")}</p>
              <p className="mt-1 whitespace-pre-line text-slate-200" lang={result.transcript.language}>{result.transcript.native}</p>
              {screenshotUrl && <img src={screenshotUrl} alt={t("shot.alt")} className="mt-3 h-24 w-auto rounded-lg object-cover object-top" />}
              <button type="button" onClick={onSpeakAgain} className="mt-3 inline-flex min-h-11 items-center rounded-full border border-white/15 px-4 text-sm hover:bg-white/10">
                {t("result.notWhatISaid")}
              </button>
            </div>

            <div className="mt-4">
              <DecisionPanel trace={result.trace} scamTitle={scamTitle} defaultOpen />
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
