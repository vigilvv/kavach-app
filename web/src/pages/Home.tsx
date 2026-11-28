import { AnimatePresence, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AskCaption } from "../components/AskCaption";
import { HowItWorks } from "../components/HowItWorks";
import { KavachButton, type KavachButtonState } from "../components/KavachButton";
import { useI18n } from "../i18n";
import { type Recording, useRecorder } from "../lib/useRecorder";

const STATUS_KEY = { idle: "status.idle", listening: "status.listening", processing: "status.processing" } as const;

export function Home() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const level = useMotionValue(0);
  const [processing, setProcessing] = useState(false);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const onComplete = useCallback((rec: Recording) => {
    // Step 3 sends this to /api/check. For now, show what was captured.
    setProcessing(true);
    timer.current = window.setTimeout(() => {
      setProcessing(false);
      setRecording(rec);
    }, 900);
  }, []);

  const rec = useRecorder({ onLevel: (v) => level.set(v), onComplete });

  useEffect(() => {
    if (!recording) return;
    const url = URL.createObjectURL(recording.blob);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [recording]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Esc stops an ongoing recording.
  useEffect(() => {
    if (rec.state !== "recording") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && rec.stop();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rec]);

  const state: KavachButtonState = processing ? "processing" : rec.state === "recording" ? "listening" : "idle";

  const onPress = () => {
    if (rec.state === "recording") rec.stop();
    else if (rec.state === "idle") {
      setRecording(null);
      void rec.start();
    }
  };

  return (
    <>
      <section aria-labelledby="hero-title" className="mx-auto flex max-w-3xl flex-col items-center px-4 pb-20 pt-14 text-center sm:pt-20">
        <motion.p
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-full px-4 py-1.5 text-xs text-slate-300 sm:text-sm"
        >
          {t("hero.chip")}
        </motion.p>
        <motion.h1
          id="hero-title"
          initial={reduce ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="mt-6 text-balance break-words text-[clamp(1.75rem,7.5vw,3.75rem)] font-semibold leading-tight tracking-tight"
        >
          {t("hero.title1")}{" "}
          <span className="bg-gradient-to-r from-kavach-red to-kavach-amber bg-clip-text text-transparent">{t("hero.title2")}</span>
        </motion.h1>

        <motion.div
          initial={reduce ? false : { opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.12, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="mt-14"
        >
          <KavachButton state={state} level={level} onPress={onPress} disabled={rec.state === "requesting"} />
        </motion.div>

        <div className="mt-10 w-full">
          <AskCaption />
        </div>
        <p className="mt-2 min-h-6 text-slate-300" aria-live="polite">
          {rec.state === "requesting" ? t("status.requesting") : t(STATUS_KEY[state])}
        </p>

        <AnimatePresence>
          {rec.error && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-6 rounded-xl border border-kavach-red/30 bg-kavach-red/10 px-4 py-3 text-sm text-red-200"
            >
              {t(`mic.${rec.error}`)}
            </motion.p>
          )}
          {recording && !processing && (
            <motion.div
              key="rec"
              initial={reduce ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="glass mt-8 w-full max-w-md rounded-2xl p-5 text-start"
            >
              {recording.hadSpeech ? (
                <>
                  <p className="text-sm text-slate-300">
                    {t("rec.captured", { seconds: (recording.durationMs / 1000).toFixed(1) })}
                    <span className="text-slate-500"> · {t(`rec.stop.${recording.stopReason}`)}</span>
                  </p>
                  {audioUrl && <audio controls src={audioUrl} className="mt-3 w-full" />}
                  <p className="mt-3 text-xs text-slate-500">{t("rec.pending")}</p>
                </>
              ) : (
                <p className="text-sm text-amber-200">{t("rec.noSpeech")}</p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <HowItWorks />
    </>
  );
}
