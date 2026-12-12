import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type CSSProperties, useEffect, useRef } from "react";
import { useI18n } from "../i18n";
import type { Card, CheckResult, Verdict } from "../lib/check";
import { DecisionPanel } from "./DecisionPanel";

/** "Share on WhatsApp" is hidden for now; set true to bring it back. */
const SHOW_SHARE = false;

type Tone = { ring: string; bg: string; text: string; icon: string; glyph: "alert" | "question" | "check" | "info" };

/** Scam = red, suspicious = amber, safe = green, basic (offline) check = neutral. Each has its own icon, not only a colour. */
const TONE: Record<Verdict | "basic", Tone> = {
  scam: { ring: "border-kavach-red/60", bg: "bg-kavach-red/15", text: "text-red-50", icon: "text-kavach-red", glyph: "alert" },
  likely_scam: { ring: "border-orange-400/60", bg: "bg-orange-400/15", text: "text-orange-50", icon: "text-orange-400", glyph: "alert" },
  unclear: { ring: "border-kavach-amber/60", bg: "bg-kavach-amber/10", text: "text-amber-50", icon: "text-kavach-amber", glyph: "question" },
  likely_safe: { ring: "border-kavach-green/60", bg: "bg-kavach-green/10", text: "text-emerald-50", icon: "text-kavach-green", glyph: "check" },
  basic: { ring: "border-white/25", bg: "bg-white/5", text: "text-slate-50", icon: "text-slate-300", glyph: "info" },
};

function VerdictGlyph({ glyph, className }: { glyph: Tone["glyph"]; className: string }) {
  const paths = {
    alert: <path d="M12 3 2 21h20L12 3Zm0 6v5m0 3.5v.5" />,
    question: <><circle cx="12" cy="12" r="9.5" /><path d="M9.2 9.3a2.9 2.9 0 1 1 3.9 2.7c-.7.3-1.1.9-1.1 1.6v.4M12 17.5v.5" /></>,
    check: <><circle cx="12" cy="12" r="9.5" /><path d="m7.5 12.5 3 3 6-6.5" /></>,
    info: <><circle cx="12" cy="12" r="9.5" /><path d="M12 11v6M12 7.5v.5" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[glyph]}
    </svg>
  );
}

interface Props {
  result: CheckResult | null;
  /** The card in the current site language (useCardInLanguage), and whether a translation is on its way or failed. */
  card: Card | undefined;
  translating: boolean;
  notTranslated: boolean;
  screenshotUrl?: string;
  speaking: boolean;
  onListen: (speed: number) => void;
  onStopListening: () => void;
  onSpeakAgain: () => void;
  onAnswerFollowUp: () => void;
  onClose: () => void;
  scamTitle: (id: string) => string;
}

/** The answer: verdict, red flags, steps, actions, follow-up and "How Kavach decided". Modal on desktop, bottom sheet on phones. */
export function ResultSheet({ result, card, translating, notTranslated, screenshotUrl, speaking, onListen, onStopListening, onSpeakAgain, onAnswerFollowUp, onClose, scamTitle }: Props) {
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

  const basic = result?.caution === "basic_check" || result?.trace.route === "basic";
  const tone = !card ? TONE.unclear : basic ? TONE.basic : TONE[card.verdict];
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

            <div className={`rounded-2xl border-2 ${tone.ring} ${tone.bg} p-4 pe-12 sm:p-5 sm:pe-14`} data-tone={basic ? "basic" : card.verdict}>
              <h2 id="result-verdict" lang={card.lang} className={`flex items-start gap-3 text-2xl font-bold leading-tight sm:text-3xl ${tone.text}`}>
                <VerdictGlyph glyph={tone.glyph} className={`mt-0.5 size-8 shrink-0 sm:size-9 ${tone.icon}`} />
                <span>
                  <span className="sr-only">{t("result.label")}: </span>
                  {card.verdictLine}
                </span>
              </h2>
              <p className="mt-2 ps-11 text-base text-slate-200 sm:ps-12" lang={card.lang}>{card.scamTitle}</p>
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
              {speaking ? (
                <button type="button" onClick={onStopListening} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-sky-400/15 px-4 text-sm font-medium text-sky-100 ring-1 ring-sky-400/40 transition-colors duration-200 hover:bg-sky-400/25" data-testid="stop-reply">
                  <span className="flex h-4 items-center gap-0.5 text-sky-300" aria-hidden="true">
                    {[0.5, 1, 0.7].map((bar, i) => (
                      <span key={i} className="kavach-talk h-full w-1 rounded-full bg-current" style={{ "--bar": bar, animationDelay: `${i * 120}ms` } as CSSProperties} />
                    ))}
                  </span>
                  {t("voice.stop")}
                </button>
              ) : (
                <button type="button" onClick={() => onListen(1)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium transition-colors duration-200 hover:bg-white/15">
                  <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
                  {t("voice.listen")}
                </button>
              )}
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
              <a href="tel:1930" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-kavach-red-strong px-4 font-semibold text-white hover:brightness-95">
                <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" /></svg>
                {t("result.call1930")}
              </a>
              <a href="https://cybercrime.gov.in" target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 px-4 font-medium hover:bg-white/10">
                <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
                {t("result.report")}
                <span className="sr-only"> (cybercrime.gov.in)</span>
              </a>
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
