import { motion, useMotionValue, useReducedMotion, AnimatePresence } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AskCaption } from "../components/AskCaption";
import { HowItWorks } from "../components/HowItWorks";
import { Link } from "react-router";
import { NewsSection } from "../components/NewsSection";
import { KavachButton, type KavachButtonState } from "../components/KavachButton";
import { ResultSheet } from "../components/ResultSheet";
import { ScreenshotPicker } from "../components/ScreenshotPicker";
import { TrendingSection } from "../components/TrendingSection";
import { useI18n } from "../i18n";
import { BrowserRecognizer, canRecognizeInBrowser } from "../lib/browserSpeech";
import { type CheckResult, submitCheck, useCardInLanguage } from "../lib/check";
import type { Screenshot } from "../lib/screenshot";
import { type Recording, useRecorder } from "../lib/useRecorder";
import { useStatus } from "../lib/useStatus";
import { speak, stopSpeaking } from "../lib/voice";

const MIN_BROWSER_CHARS = 4;
type Notice = "offline" | "fallback" | "unsupported" | "error" | "noSpeech" | "noStory" | "limitAnon" | "limitUser" | "locked" | null;
type Progress = "understanding" | "checking";

export function Home() {
  const { t, lang: uiLang } = useI18n();
  const { status } = useStatus();
  const reduce = useReducedMotion();
  const level = useMotionValue(0);

  const [checking, setChecking] = useState(false);
  const [progress, setProgress] = useState<Progress>("understanding");
  const [result, setResult] = useState<CheckResult | null>(null);
  // The card follows the site language (fetched as soon as it changes, even with the card closed);
  // the spoken reply stays in the language the user spoke.
  const { card, pending: cardTranslating, failed: cardNotTranslated } = useCardInLanguage(result, uiLang);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [speaking, setSpeaking] = useState(false);
  const [shot, setShot] = useState<Screenshot | null>(null);
  const [dailyLimit, setDailyLimit] = useState(0);
  /** Server voice unless status says no key, or it failed during this visit. */
  const [serverVoiceFailed, setServerVoiceFailed] = useState(false);
  const useServerVoice = (status?.voice.ready ?? true) && !serverVoiceFailed;

  const recognizer = useRef(new BrowserRecognizer());
  const browserMode = useRef(false);
  /** Earlier story, sent along when answering Opus's follow-up question. */
  const followUpContext = useRef<string | null>(null);

  /** Counts replies, so a reply that was cut off by a newer one doesn't clear "speaking". */
  const sayRun = useRef(0);
  const say = useCallback(
    async (r: CheckResult, speed = 1) => {
      const run = ++sayRun.current;
      setSpeaking(true);
      await speak(r.reply.spoken.text, r.reply.spoken.lang, { speed, preferServer: useServerVoice, token: r.speakToken });
      if (run === sayRun.current) setSpeaking(false);
    },
    [useServerVoice],
  );

  const onComplete = useCallback(
    async (rec: Recording) => {
      setChecking(true);
      setProgress("understanding");
      const timer = window.setTimeout(() => setProgress("checking"), 1500);
      try {
        let text: string | undefined;
        if (browserMode.current) {
          text = await recognizer.current.stop();
          if (text.replace(/[\s\p{P}]/gu, "").length < MIN_BROWSER_CHARS) return setNotice("noSpeech");
        } else if (!rec.hadSpeech) {
          return setNotice("noSpeech");
        }
        const out = await submitCheck({
          audio: text ? undefined : rec.blob,
          text,
          image: shot?.blob,
          context: followUpContext.current ?? undefined,
          uiLang,
        });
        followUpContext.current = null;
        if (out.kind === "ok") {
          if (out.result.status === "no_story") return setNotice("noStory");
          setResult(out.result);
          setSheetOpen(true);
          void say(out.result);
        } else if (out.kind === "not_heard") setNotice("noSpeech");
        else if (out.kind === "limited") {
          setDailyLimit(out.limit);
          setNotice(out.loggedIn ? "limitUser" : "limitAnon");
        } else if (out.kind === "fallback") {
          setServerVoiceFailed(true);
          setNotice(canRecognizeInBrowser() ? "fallback" : "unsupported");
        } else setNotice("error");
      } finally {
        window.clearTimeout(timer);
        setChecking(false);
      }
    },
    [uiLang, shot, say],
  );

  const rec = useRecorder({ onLevel: (v) => level.set(v), onComplete });

  useEffect(() => () => stopSpeaking(), []);

  // Esc stops an ongoing recording.
  useEffect(() => {
    if (rec.state !== "recording") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && rec.stop();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rec]);

  const state: KavachButtonState = checking ? "processing" : rec.state === "recording" ? "listening" : speaking ? "speaking" : "idle";

  const startRecording = () => {
    if (rec.state !== "idle" || checking) return;
    stopSpeaking();
    setNotice(null);
    setSheetOpen(false);
    if (!navigator.onLine) return setNotice("offline");
    // Live site, not the full-access login (D-84): ask them to log in instead of recording.
    if (status?.locked) return setNotice("locked");
    browserMode.current = !useServerVoice;
    if (browserMode.current) {
      if (!canRecognizeInBrowser()) return setNotice("unsupported");
      recognizer.current.start(uiLang);
    }
    void rec.start();
  };

  const stopReply = () => {
    stopSpeaking();
    setSpeaking(false);
  };

  const onPress = () => (rec.state === "recording" ? rec.stop() : state === "speaking" ? stopReply() : startRecording());

  const statusText =
    rec.state === "requesting" ? t("status.requesting") : checking ? t(progress === "understanding" ? "progress.understanding" : "progress.checking") : t(state === "listening" ? "status.listening" : state === "speaking" ? "status.speaking" : "status.idle");

  const NOTICE_KEY = { offline: "pwa.offlineCheck", fallback: "voice.fallbackNotice", unsupported: "voice.unsupported", error: "voice.error", noSpeech: "rec.noSpeech", noStory: "result.noStory", limitAnon: "limit.anon", limitUser: "limit.user", locked: "voice.locked" } as const;

  return (
    <>
      <div className="relative">
      <section aria-labelledby="hero-title" className="mx-auto flex max-w-3xl flex-col items-center px-4 pb-20 pt-14 text-center sm:pt-20">
        <motion.p initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-full px-4 py-1.5 text-xs text-slate-300 sm:text-sm">
          {t("hero.chip")}
        </motion.p>
        <motion.h1
          id="hero-title"
          initial={reduce ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="mt-6 text-balance break-words text-[clamp(1.75rem,7.5vw,3.75rem)] font-semibold leading-tight tracking-tight"
        >
          {t("hero.title1")} <span className="bg-gradient-to-r from-kavach-red to-kavach-amber bg-clip-text text-transparent">{t("hero.title2")}</span>
        </motion.h1>

        <motion.div initial={reduce ? false : { opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.12, duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="mt-14">
          <KavachButton state={state} level={level} onPress={onPress} disabled={rec.state === "requesting"} />
        </motion.div>

        <div className="mt-10 w-full">
          {/* While a check runs, show only its progress, not the rotating "Ask" words (they read like a prompt to speak). */}
          {state === "processing" ? (
            <div className="relative flex h-12 w-full items-center justify-center overflow-hidden text-center sm:h-14" aria-hidden="true" data-testid="progress-caption">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={statusText}
                  initial={{ opacity: 0, y: reduce ? 0 : 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: reduce ? 0 : -10 }}
                  transition={{ duration: 0.3 }}
                  className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
                >
                  {statusText}
                </motion.span>
              </AnimatePresence>
            </div>
          ) : (
            <AskCaption />
          )}
          {state === "processing" && (
            // Two steps (understanding, then checking): a real sense of progress, not a bare spinner.
            <div className="mx-auto mt-3 flex w-48 gap-1.5" aria-hidden="true" data-testid="progress-steps">
              {(["understanding", "checking"] as const).map((step, i) => {
                const done = progress === "checking" && i === 0;
                const active = progress === step;
                return (
                  <span key={step} className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <span className={`absolute inset-0 rounded-full bg-kavach-violet transition-opacity duration-200 ${done || active ? "opacity-100" : "opacity-0"} ${active ? "opacity-60" : ""}`} />
                    {active && <span className="kavach-sweep absolute inset-y-0 w-2/5 rounded-full bg-white/70" />}
                  </span>
                );
              })}
            </div>
          )}
        </div>
        {/* Keeps its height while processing (no layout jump); the text stays for screen readers. */}
        <p className="mt-2 min-h-6 text-slate-300" aria-live="polite" data-testid="status-line">
          <span className={state === "processing" ? "sr-only" : undefined}>{statusText}</span>
        </p>

        <ScreenshotPicker value={shot} onChange={setShot} disabled={state !== "idle"} />

        <AnimatePresence mode="wait">
          {rec.error && (
            <motion.p key="mic" role="alert" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-6 rounded-xl border border-kavach-red/30 bg-kavach-red/10 px-4 py-3 text-sm text-red-200">
              {t(`mic.${rec.error}`)}
            </motion.p>
          )}
          {notice && !rec.error && (
            <motion.p key={notice} role="alert" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-6 max-w-md rounded-xl border border-kavach-amber/30 bg-kavach-amber/10 px-4 py-3 text-sm text-amber-100">
              {t(NOTICE_KEY[notice], { limit: dailyLimit })}
              {(notice === "limitAnon" || notice === "locked") && (
                <>
                  {" "}
                  <Link to="/login" className="font-semibold underline underline-offset-4">{t("limit.login")}</Link>
                </>
              )}
            </motion.p>
          )}
          {result && !sheetOpen && !checking && (
            <motion.button key="reopen" type="button" onClick={() => setSheetOpen(true)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-6 inline-flex min-h-11 items-center rounded-full border border-white/15 px-5 text-sm hover:bg-white/10">
              {t("result.label")}: {(card ?? result.reply.card).verdictLine}
            </motion.button>
          )}
        </AnimatePresence>
      </section>
      </div>

      <TrendingSection />
      <NewsSection />
      <HowItWorks />

      <ResultSheet
        result={sheetOpen ? result : null}
        card={card}
        translating={cardTranslating}
        notTranslated={cardNotTranslated}
        screenshotUrl={shot?.url}
        speaking={speaking}
        onListen={(speed) => result && void say(result, speed)}
        onStopListening={stopReply}
        onSpeakAgain={startRecording}
        onAnswerFollowUp={() => {
          followUpContext.current = result?.transcript.native ?? null;
          startRecording();
        }}
        onClose={() => {
          stopSpeaking();
          setSheetOpen(false);
        }}
        scamTitle={(id) => (result && id === result.scamType ? (card ?? result.reply.card).scamTitle : id.replaceAll("_", " "))}
      />
    </>
  );
}
