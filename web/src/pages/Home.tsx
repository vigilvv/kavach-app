import { findLanguage, type LanguageCode } from "@shared/languages";
import { AnimatePresence, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AskCaption } from "../components/AskCaption";
import { HowItWorks } from "../components/HowItWorks";
import { KavachButton, type KavachButtonState } from "../components/KavachButton";
import { ScreenshotPicker } from "../components/ScreenshotPicker";
import { useI18n } from "../i18n";
import { BrowserRecognizer, canRecognizeInBrowser } from "../lib/browserSpeech";
import type { Screenshot } from "../lib/screenshot";
import { type Recording, useRecorder } from "../lib/useRecorder";
import { useStatus } from "../lib/useStatus";
import { speak, stopSpeaking, transcribe, type TranscribeResult, type VoiceProviderName } from "../lib/voice";

const STATUS_KEY = { idle: "status.idle", listening: "status.listening", processing: "status.processing" } as const;
const MIN_BROWSER_CHARS = 4;

type Notice = "fallback" | "unsupported" | "error" | null;

export function Home() {
  const { t, lang: uiLang } = useI18n();
  const { status } = useStatus();
  const reduce = useReducedMotion();
  const level = useMotionValue(0);

  const [processing, setProcessing] = useState(false);
  const [heard, setHeard] = useState<TranscribeResult | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [speaking, setSpeaking] = useState(false);
  /** Optional screenshot; sent with the voice description to /api/check (Step 3.4). */
  const [shot, setShot] = useState<Screenshot | null>(null);
  /** Server voice unless status says no key, or it failed during this visit. */
  const [serverVoiceFailed, setServerVoiceFailed] = useState(false);
  const useServerVoice = (status?.voice.ready ?? true) && !serverVoiceFailed;

  const recognizer = useRef(new BrowserRecognizer());
  const browserMode = useRef(false);

  const onComplete = useCallback(
    async (rec: Recording) => {
      setProcessing(true);
      try {
        if (browserMode.current) {
          const text = await recognizer.current.stop();
          setHeard({
            text,
            language: uiLang, // browsers can't auto-detect; they listen in the chosen site language
            languageProbability: null,
            heard: text.replace(/[\s\p{P}]/gu, "").length >= MIN_BROWSER_CHARS,
            provider: "browser",
          });
          return;
        }
        if (!rec.hadSpeech) {
          setHeard({ text: "", language: null, languageProbability: null, heard: false, provider: "elevenlabs" });
          return;
        }
        const out = await transcribe(rec.blob);
        if (out.kind === "ok") setHeard(out.result);
        else if (out.kind === "fallback") {
          setServerVoiceFailed(true);
          setNotice(canRecognizeInBrowser() ? "fallback" : "unsupported");
        } else setNotice("error");
      } finally {
        setProcessing(false);
      }
    },
    [uiLang],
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

  const state: KavachButtonState = processing ? "processing" : rec.state === "recording" ? "listening" : "idle";

  const onPress = () => {
    if (rec.state === "recording") {
      rec.stop();
      return;
    }
    if (rec.state !== "idle") return;
    stopSpeaking();
    setHeard(null);
    setNotice(null);
    browserMode.current = !useServerVoice;
    if (browserMode.current) {
      if (!canRecognizeInBrowser()) {
        setNotice("unsupported");
        return;
      }
      recognizer.current.start(uiLang);
    }
    void rec.start();
  };

  const replyLang: LanguageCode = heard?.language ?? uiLang;
  const listen = async (speed = 1) => {
    if (!heard?.text) return;
    setSpeaking(true);
    await speak(heard.text, replyLang, { speed, preferServer: useServerVoice });
    setSpeaking(false);
  };

  const providerLabel = (p: VoiceProviderName) => (p === "browser" ? t("voice.browser") : p === "mock" ? "mock" : "ElevenLabs");
  const heardLanguage = heard?.language ? findLanguage(heard.language) : undefined;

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

        <ScreenshotPicker value={shot} onChange={setShot} disabled={state !== "idle"} />

        <AnimatePresence mode="wait">
          {rec.error && (
            <motion.p key="mic" role="alert" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="mt-6 rounded-xl border border-kavach-red/30 bg-kavach-red/10 px-4 py-3 text-sm text-red-200">
              {t(`mic.${rec.error}`)}
            </motion.p>
          )}
          {notice && !rec.error && (
            <motion.p key={notice} role="alert" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="mt-6 max-w-md rounded-xl border border-kavach-amber/30 bg-kavach-amber/10 px-4 py-3 text-sm text-amber-100">
              {t(notice === "fallback" ? "voice.fallbackNotice" : notice === "unsupported" ? "voice.unsupported" : "voice.error")}
            </motion.p>
          )}
          {heard && !processing && (
            <motion.div key="heard" initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="glass mt-8 w-full max-w-lg rounded-2xl p-5 text-start" data-testid="heard-card">
              {heard.heard ? (
                <>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{t("voice.heard")}</p>
                  <p className="mt-2 text-lg leading-relaxed text-white" lang={heard.language ?? undefined} dir={heardLanguage?.dir}>
                    {heard.text}
                  </p>
                  <p className="mt-3 text-xs text-slate-400">
                    {heardLanguage && <span lang={heardLanguage.code}>{t("voice.detected", { language: heardLanguage.nativeName })} · </span>}
                    {t("voice.via", { provider: providerLabel(heard.provider) })}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void listen(1)} disabled={speaking}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium hover:bg-white/15 disabled:opacity-60">
                      <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
                      {t("voice.listen")}
                    </button>
                    <button type="button" onClick={() => void listen(0.8)} disabled={speaking}
                      className="inline-flex min-h-11 items-center rounded-full border border-white/15 px-4 text-sm hover:bg-white/10 disabled:opacity-60">
                      {t("voice.slower")}
                    </button>
                  </div>
                  <p className="mt-4 text-xs text-slate-500">{t("rec.pending")}</p>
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
