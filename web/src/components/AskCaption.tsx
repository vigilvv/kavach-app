import { LANGUAGES } from "@shared/languages";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { useI18n } from "../i18n";

const INTERVAL_MS = 1800;

/** "Ask" → "पूछिए" → "জিজ্ঞাসা করুন" … generated from the shared languages config. */
export function AskCaption() {
  const reduce = useReducedMotion();
  const { lang } = useI18n();
  // Start the rotation from the visitor's chosen language.
  const [i, setI] = useState(() => Math.max(0, LANGUAGES.findIndex((l) => l.code === lang)));

  useEffect(() => {
    setI(Math.max(0, LANGUAGES.findIndex((l) => l.code === lang)));
  }, [lang]);

  useEffect(() => {
    const t = window.setInterval(() => setI((n) => (n + 1) % LANGUAGES.length), INTERVAL_MS);
    return () => window.clearInterval(t);
  }, []);

  const shown = LANGUAGES[i]!;
  return (
    <div className="relative h-12 w-full overflow-hidden text-center sm:h-14" aria-hidden="true">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={shown.code}
          lang={shown.code}
          dir={shown.dir}
          title={shown.name}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18, filter: "blur(6px)" }}
          animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -18, filter: "blur(6px)" }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-x-0 text-3xl font-semibold tracking-tight text-white sm:text-4xl"
        >
          {shown.ask}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}
