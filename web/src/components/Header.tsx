import { Link } from "react-router";
import { useI18n } from "../i18n";
import { KavachIcon } from "./KavachIcon";
import { LanguageSelector } from "./LanguageSelector";
import { UserMenu } from "./UserMenu";

const NAV = [
  { href: "/#trending", key: "nav.trending" },
  { href: "/#news", key: "nav.news" },
  { href: "/#how", key: "nav.how" },
  { href: "/insights", key: "nav.insights" },
] as const;

export function Header() {
  const { t } = useI18n();
  return (
    <header className="sticky top-0 z-30 border-b border-white/5 bg-ink-900/60 backdrop-blur-xl">
      <div className="relative mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2.5 rounded-lg" aria-label={t("nav.home")}>
          <KavachIcon className="size-8 text-kavach-red" />
          <span lang="en" className="hidden text-lg font-semibold tracking-tight min-[380px]:inline">Kavach</span>
        </Link>
        <nav aria-label={t("nav.main")} className="flex items-center gap-1 text-sm text-slate-300 sm:gap-2">
          {NAV.map((n) => (
            n.href.startsWith("/#") ? (
              <a key={n.href} href={n.href} className="hidden rounded-full px-3 py-2 transition-colors hover:bg-white/5 hover:text-white lg:inline">
                {t(n.key)}
              </a>
            ) : (
              <Link key={n.href} to={n.href} className="hidden rounded-full px-3 py-2 transition-colors hover:bg-white/5 hover:text-white lg:inline">
                {t(n.key)}
              </Link>
            )
          ))}
          <LanguageSelector />
          <UserMenu />
        </nav>
      </div>
    </header>
  );
}
