import { Link } from "react-router";
import { KavachIcon } from "./KavachIcon";

const NAV = [
  { href: "/#trending", label: "Trending" },
  { href: "/#news", label: "News" },
  { href: "/#how", label: "How it works" },
];

export function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-white/5 bg-ink-900/60 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 rounded-lg" aria-label="Kavach home">
          <KavachIcon className="size-8 text-kavach-red" />
          <span className="text-lg font-semibold tracking-tight">Kavach</span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 text-sm text-slate-300 sm:gap-2">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="hidden rounded-full px-3 py-2 transition-colors hover:bg-white/5 hover:text-white md:inline">
              {n.label}
            </a>
          ))}
          <Link
            to="/login"
            className="ml-2 inline-flex min-h-11 items-center rounded-full border border-white/15 bg-white/5 px-5 font-medium text-white transition-colors hover:bg-white/10"
          >
            Login
          </Link>
        </nav>
      </div>
    </header>
  );
}
