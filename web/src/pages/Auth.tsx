import { type FormEvent, useEffect, useId, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useI18n } from "../i18n";
import { type AuthError, useAuth } from "../lib/auth";
import { useStatus } from "../lib/useStatus";

/** Only same-site paths are allowed after login (no open redirects). */
const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/");

/** /login and /register: one form, two modes. */
export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { t } = useI18n();
  const { user, login, register } = useAuth();
  const { status } = useStatus();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthError | null>(null);
  const ids = { u: useId(), p: useId(), rules: useId(), err: useId() };

  useEffect(() => {
    if (user) navigate(next, { replace: true });
  }, [user, next, navigate]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(await (mode === "login" ? login : register)(username, password));
    setBusy(false);
  };

  const other = mode === "login" ? "/register" : "/login";
  const otherHref = next !== "/" ? `${other}?next=${encodeURIComponent(next)}` : other;
  const input = "mt-1.5 min-h-12 w-full rounded-xl border border-white/15 bg-black/20 px-4 text-base text-white outline-none transition-colors focus:border-kavach-violet";

  return (
    <section className="mx-auto max-w-md px-4 py-14 sm:py-20">
      <div className="glass rounded-3xl p-6 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">{t(mode === "login" ? "auth.loginTitle" : "auth.registerTitle")}</h1>
        <p className="mt-1 text-sm text-slate-400">{t("auth.subtitle")}</p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate data-testid="auth-form">
          <div>
            <label htmlFor={ids.u} className="text-sm font-medium text-slate-200">{t("auth.username")}</label>
            <input id={ids.u} name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={32} value={username} onChange={(e) => setUsername(e.target.value)} className={input} aria-describedby={mode === "register" ? ids.rules : undefined} aria-invalid={!!error} lang="en" dir="ltr" />
          </div>
          <div>
            <label htmlFor={ids.p} className="text-sm font-medium text-slate-200">{t("auth.password")}</label>
            <div className="relative">
              <input id={ids.p} name="password" type={show ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={8} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} className={`${input} pe-20`} aria-invalid={!!error} dir="ltr" />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute end-1.5 top-1/2 mt-[3px] min-h-9 -translate-y-1/2 rounded-lg px-3 text-sm text-slate-300 hover:bg-white/10" aria-pressed={show}>
                {t(show ? "auth.hide" : "auth.show")}
              </button>
            </div>
          </div>
          {mode === "register" && <p id={ids.rules} className="text-xs text-slate-400">{t("auth.rules")}</p>}
          {error && (
            <p id={ids.err} role="alert" className="rounded-xl border border-kavach-red/30 bg-kavach-red/10 px-3 py-2 text-sm text-red-200">{t(`auth.err.${error}`)}</p>
          )}
          <button type="submit" disabled={busy || !username || !password} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-kavach-red-strong px-4 font-semibold text-white hover:brightness-95 disabled:opacity-50">
            {t(mode === "login" ? "auth.loginButton" : "auth.registerButton")}
          </button>
        </form>

        {mode === "login" && status?.judgeNote && (
          <button
            type="button"
            data-testid="judge-fill"
            onClick={() => {
              setUsername(status.judgeNote!.username);
              setPassword(status.judgeNote!.password);
            }}
            className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-white/15 px-4 text-sm hover:bg-white/10"
          >
            {t("judge.fill")}
          </button>
        )}

        <p className="mt-6 text-center text-sm text-slate-300">
          <Link to={otherHref} className="underline underline-offset-4 hover:text-white">{t(mode === "login" ? "auth.toRegister" : "auth.toLogin")}</Link>
        </p>
      </div>
    </section>
  );
}
