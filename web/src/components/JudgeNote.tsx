import { useState } from "react";
import { useI18n } from "../i18n";
import { useAuth } from "../lib/auth";
import { useStatus } from "../lib/useStatus";

const KEY = "kavach.judgeNote.hidden";
const read = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

function CopyField({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-black/25 py-1 ps-3 pe-1">
      <span className="min-w-0 truncate text-sm">
        <span className="text-slate-400">{label}: </span>
        <code className="font-mono text-white" lang="en" dir="ltr">{value}</code>
      </span>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="inline-flex min-h-9 shrink-0 items-center rounded-lg px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10"
        aria-label={`${t("judge.copy")} ${label}`}
      >
        {t(copied ? "judge.copied" : "judge.copy")}
      </button>
    </div>
  );
}

/** "Hackathon judges: demo login …" with copy buttons and one-tap login; dismissible, hidden once logged in. */
export function JudgeNote() {
  const { t } = useI18n();
  const { status } = useStatus();
  const { user, loading, login } = useAuth();
  const [hidden, setHidden] = useState(read);
  const note = status?.judgeNote;
  if (!note || hidden || loading || user) return null;

  return (
    <aside aria-label={t("judge.title")} className="glass relative mx-auto mt-10 w-full max-w-sm rounded-2xl p-4 text-start lg:absolute lg:bottom-8 lg:end-6 lg:mt-0 lg:w-72" data-testid="judge-note">
      <button
        type="button"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem(KEY, "1");
          } catch {
            /* private mode: hide for this visit only */
          }
        }}
        aria-label={t("judge.dismiss")}
        className="absolute end-2 top-2 grid size-9 place-items-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white"
      >
        <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
      <p className="pe-8 text-sm font-semibold">{t("judge.title")}</p>
      <p className="mt-0.5 text-xs text-slate-400">{t("judge.body")}</p>
      <div className="mt-3 space-y-1.5">
        <CopyField label={t("auth.username")} value={note.username} />
        <CopyField label={t("auth.password")} value={note.password} />
      </div>
      <button type="button" onClick={() => void login(note.username, note.password)} className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-white/10 px-4 text-sm font-medium hover:bg-white/15" data-testid="judge-login">
        {t("judge.login")}
      </button>
    </aside>
  );
}
