import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useI18n } from "../i18n";
import { useAuth } from "../lib/auth";

const pill = "inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-white/15 bg-white/5 font-medium text-white transition-colors hover:bg-white/10";

/** Login button, or an avatar menu (My checks, Log out) when signed in. */
export function UserMenu() {
  const { t } = useI18n();
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (loading) return <span className="inline-block min-h-11 w-11" aria-hidden="true" />;
  if (!user) {
    return (
      <Link to="/login" className={`${pill} px-4 sm:px-5`} data-testid="login-link">
        {t("nav.login")}
      </Link>
    );
  }

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} aria-label={t("nav.account")} className={`${pill} gap-2 ps-1.5 pe-3`} data-testid="user-menu">
        <span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-kavach-red to-kavach-violet text-sm font-semibold uppercase" aria-hidden="true">{user.username[0]}</span>
        <span className="hidden max-w-28 truncate sm:inline" lang="en">{user.username}</span>
      </button>
      {open && (
        <div id={menuId} role="menu" className="absolute end-0 top-full z-40 mt-2 w-52 overflow-hidden rounded-2xl border border-white/10 bg-ink-800/95 p-1.5 shadow-2xl backdrop-blur-xl">
          <p className="truncate px-3 py-2 text-xs text-slate-400" lang="en">{user.username}</p>
          <Link role="menuitem" to="/history" onClick={() => setOpen(false)} className="flex min-h-11 items-center rounded-xl px-3 text-sm hover:bg-white/10">
            {t("nav.myChecks")}
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              // Leave first: a login-only page would otherwise redirect to /login as the user clears.
              navigate("/");
              await logout();
            }}
            className="flex min-h-11 w-full items-center rounded-xl px-3 text-start text-sm hover:bg-white/10"
          >
            {t("nav.logout")}
          </button>
        </div>
      )}
    </div>
  );
}
