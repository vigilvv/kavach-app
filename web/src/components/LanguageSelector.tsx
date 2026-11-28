import type { LanguageCode } from "@shared/languages";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { LANGUAGES, useI18n } from "../i18n";

function GlobeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
    </svg>
  );
}

/** Pill button next to Login; opens a listbox of all supported languages in their own script. */
export function LanguageSelector() {
  const { lang, language, setLang, t } = useI18n();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLLIElement | null)[]>([]);
  const listId = useId();

  // Focus the current language when the list opens.
  useEffect(() => {
    if (!open) return;
    const i = LANGUAGES.findIndex((l) => l.code === lang);
    optionRefs.current[Math.max(0, i)]?.focus();
  }, [open, lang]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const choose = (code: LanguageCode) => {
    setOpen(false);
    if (code !== lang) setLang(code);
    buttonRef.current?.focus();
  };

  const onListKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const i = optionRefs.current.findIndex((el) => el === document.activeElement);
    const focusAt = (n: number) => optionRefs.current[(n + LANGUAGES.length) % LANGUAGES.length]?.focus();
    switch (e.key) {
      case "ArrowDown":
      case "ArrowRight":
        e.preventDefault();
        focusAt(i + 1);
        break;
      case "ArrowUp":
      case "ArrowLeft":
        e.preventDefault();
        focusAt(i - 1);
        break;
      case "Home":
        e.preventDefault();
        focusAt(0);
        break;
      case "End":
        e.preventDefault();
        focusAt(LANGUAGES.length - 1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (i >= 0) choose(LANGUAGES[i]!.code);
        break;
      case "Escape":
        e.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  return (
    <div ref={rootRef} className="sm:relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${t("lang.change")}: ${language.nativeName} (${language.name})`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 text-white transition-colors hover:bg-white/10 sm:px-4"
      >
        <GlobeIcon className="size-4 shrink-0 text-slate-300" />
        <span lang={language.code} className="max-w-[6.5rem] truncate font-medium">
          {language.nativeName}
        </span>
        <svg viewBox="0 0 20 20" className={`hidden size-4 text-slate-400 transition-transform sm:block ${open ? "rotate-180" : ""}`} aria-hidden="true">
          <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            id={listId}
            role="listbox"
            aria-label={t("lang.label")}
            onKeyDown={onListKey}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            // Phones: full-width panel under the header (anchored to the header row, since Login sits beside us).
            className="absolute inset-x-4 top-full z-40 mt-2 grid grid-cols-2 sm:inset-x-auto sm:end-0 sm:w-[21rem] gap-1 rounded-2xl border border-white/10 bg-ink-800/95 p-2 shadow-2xl shadow-black/50 backdrop-blur-xl"
          >
            {LANGUAGES.map((l, i) => {
              const selected = l.code === lang;
              return (
                <li
                  key={l.code}
                  ref={(el) => {
                    optionRefs.current[i] = el;
                  }}
                  role="option"
                  aria-selected={selected}
                  tabIndex={-1}
                  onClick={() => choose(l.code)}
                  className={`flex min-h-12 cursor-pointer flex-col justify-center rounded-xl px-3 py-1.5 outline-none transition-colors hover:bg-white/10 focus-visible:bg-white/10 focus-visible:ring-2 focus-visible:ring-kavach-violet ${
                    selected ? "bg-white/10 ring-1 ring-kavach-red/50" : ""
                  }`}
                >
                  <span lang={l.code} dir={l.dir} className="self-start text-base leading-tight text-white">
                    {l.nativeName}
                  </span>
                  <span lang="en" className="text-xs text-slate-400">
                    {l.name}
                  </span>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
