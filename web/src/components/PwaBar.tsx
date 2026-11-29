import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { useInstall, useOnline } from "../lib/pwa";
import { KavachIcon } from "./KavachIcon";

const KEY = "kavach.install.dismissed";
const readDismissed = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

/** Offline notice (top) + "Install Kavach" card (bottom; Share-menu hint on iPhone). */
export function OfflineBanner() {
  const { t } = useI18n();
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="border-b border-sky-400/20 bg-sky-400/10 px-4 py-2 text-center text-xs text-sky-100 sm:text-sm" data-testid="offline-banner">
      {t("pwa.offline")}
    </div>
  );
}

export function InstallCard() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const { mode, install } = useInstall();
  const [dismissed, setDismissed] = useState(readDismissed);
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* private mode: hide for this visit only */
    }
  };
  // Wait until the visitor scrolls past the hero so the card never covers the Kavach button.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (scrolled || mode === null || dismissed) return;
    const onScroll = () => window.scrollY > window.innerHeight * 0.6 && setScrolled(true);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [scrolled, mode, dismissed]);
  const show = mode !== null && !dismissed && scrolled;

  return (
    <AnimatePresence>
      {show && (
        <motion.aside
          aria-label={t("pwa.install")}
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
          className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-white/10 bg-ink-800/95 p-3 shadow-2xl shadow-black/50 backdrop-blur-xl sm:inset-x-auto sm:end-6"
          data-testid="install-card"
        >
          <KavachIcon className="size-10 shrink-0 text-kavach-red" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium text-white">{t("pwa.install")}</p>
            <p className="text-slate-300">{t(mode === "ios" ? "pwa.iosHint" : "pwa.body")}</p>
          </div>
          {mode === "prompt" && (
            <button type="button" onClick={() => void install()} className="min-h-11 shrink-0 rounded-full bg-white px-4 text-sm font-semibold text-ink-900 hover:bg-slate-200">
              {t("pwa.installButton")}
            </button>
          )}
          <button type="button" onClick={dismiss} className="grid size-11 shrink-0 place-items-center rounded-full text-slate-300 hover:bg-white/10" aria-label={t("pwa.notNow")}>
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
