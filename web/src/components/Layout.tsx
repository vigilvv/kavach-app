import { Link, Outlet } from "react-router";
import { useStatus } from "../lib/useStatus";
import { DemoBanner } from "./DemoBanner";

export function Layout() {
  const { status } = useStatus();
  return (
    <div className="flex min-h-dvh flex-col">
      <DemoBanner status={status} />
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4">
        <Link to="/" className="text-lg font-semibold tracking-tight">
          Kavach
        </Link>
        <nav className="flex items-center gap-5 text-sm text-slate-300">
          <a href="/#trending" className="hidden hover:text-white sm:inline">Trending</a>
          <a href="/#news" className="hidden hover:text-white sm:inline">News</a>
          <a href="/#how" className="hidden hover:text-white sm:inline">How it works</a>
          <Link to="/login" className="rounded-full border border-white/15 px-4 py-1.5 hover:bg-white/10">
            Login
          </Link>
        </nav>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-white/10 px-4 py-6 text-center text-xs text-slate-400">
        Cyber fraud helpline <a className="text-slate-200 underline" href="tel:1930">1930</a> ·{" "}
        <a className="text-slate-200 underline" href="https://cybercrime.gov.in" target="_blank" rel="noreferrer">
          cybercrime.gov.in
        </a>{" "}
        · Kavach gives guidance, not legal advice.
      </footer>
    </div>
  );
}
