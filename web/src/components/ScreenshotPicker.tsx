import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { prepareScreenshot, type Screenshot, type ScreenshotError } from "../lib/screenshot";

interface Props {
  value: Screenshot | null;
  onChange: (shot: Screenshot | null) => void;
  disabled?: boolean;
}

function ImageIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="9" cy="9" r="1.8" />
      <path d="m21 15-4.5-4.5L6 21" />
    </svg>
  );
}

/** "Upload screenshot" button with preview + remove. One image; paste (Ctrl/Cmd+V) works too. */
export function ScreenshotPicker({ value, onChange, disabled }: Props) {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [error, setError] = useState<ScreenshotError | null>(null);
  const [busy, setBusy] = useState(false);

  const take = async (file: File | undefined | null) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    const out = await prepareScreenshot(file);
    setBusy(false);
    if (typeof out === "string") setError(out);
    else onChange(out);
  };

  // Free the preview URL when the screenshot is replaced or removed.
  useEffect(() => {
    if (!value) return;
    const url = value.url;
    return () => URL.revokeObjectURL(url);
  }, [value]);

  // Paste a screenshot straight from the clipboard.
  useEffect(() => {
    if (disabled) return;
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.kind === "file" && i.type.startsWith("image/"));
      if (item) void take(item.getAsFile());
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [disabled]);

  return (
    <div className="mt-6 flex w-full flex-col items-center">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = ""; // allow picking the same file again
        }}
      />
      <AnimatePresence mode="wait" initial={false}>
        {value ? (
          <motion.figure
            key="preview"
            initial={reduce ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="glass relative flex items-center gap-3 rounded-2xl p-2 pe-4 text-start"
            data-testid="screenshot-preview"
            data-type={value.blob.type}
            data-bytes={value.blob.size}
          >
            <img src={value.url} alt={t("shot.alt")} className="h-20 w-auto max-w-28 rounded-xl object-cover object-top" />
            <figcaption className="max-w-56 text-xs text-slate-300">{t("shot.attached")}</figcaption>
            <button
              type="button"
              onClick={() => onChange(null)}
              disabled={disabled}
              aria-label={t("shot.remove")}
              className="absolute -end-2 -top-2 grid size-8 place-items-center rounded-full border border-white/20 bg-ink-800 text-slate-200 hover:bg-ink-700"
            >
              <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
                <path d="M5 5l10 10M15 5 5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </motion.figure>
        ) : (
          <motion.button
            key="button"
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled || busy}
            aria-describedby={hintId}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 text-sm font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-60"
          >
            <ImageIcon className="size-4 text-slate-300" />
            {t("shot.upload")}
          </motion.button>
        )}
      </AnimatePresence>
      {!value && (
        <p id={hintId} className="mt-2 max-w-sm text-xs text-slate-400">
          {t("shot.hint")}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-200">
          {t(error === "type" ? "shot.errorType" : "shot.errorRead")}
        </p>
      )}
    </div>
  );
}
