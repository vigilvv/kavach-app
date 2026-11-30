import { useEffect } from "react";
import { Outlet, useLocation } from "react-router";
import { useI18n } from "../i18n";
import { useStatus } from "../lib/useStatus";
import { DemoBanner } from "./DemoBanner";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { InstallCard, OfflineBanner } from "./PwaBar";

/**
 * Scroll to `#section` after in-app navigation (e.g. /insights → /#news). Sections like news and
 * trending render only after their data loads, which also pushes later sections down, so for a few
 * seconds keep the target in place — until the visitor scrolls themselves.
 * Without a hash, a new page starts at the top.
 */
function useHashScroll() {
  const { pathname, hash, key } = useLocation();
  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0 });
      return;
    }
    const id = decodeURIComponent(hash.slice(1));
    const started = Date.now();
    let timer = 0;
    let lastTop: number | null = null;
    const stop = () => window.clearTimeout(timer);
    const userEvents = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    userEvents.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
    const tick = () => {
      const el = document.getElementById(id);
      if (el) {
        const top = el.getBoundingClientRect().top;
        // Re-align only when the section moved (first find, or content loaded above it).
        if (lastTop === null || Math.abs(top - lastTop) > 2) el.scrollIntoView({ block: "start", behavior: "instant" });
        lastTop = el.getBoundingClientRect().top;
      }
      if (Date.now() - started < 4000) timer = window.setTimeout(tick, 150);
    };
    tick();
    return () => {
      stop();
      userEvents.forEach((e) => window.removeEventListener(e, stop));
    };
  }, [pathname, hash, key]);
}

export function Layout() {
  useHashScroll();
  const { status } = useStatus();
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="aurora" aria-hidden="true">
        <div className="aurora__blob aurora__blob--a" />
        <div className="aurora__blob aurora__blob--b" />
        <div className="aurora__blob aurora__blob--c" />
      </div>
      <div className="grain" aria-hidden="true" />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-ink-900">
        {t("skip")}
      </a>
      <OfflineBanner />
      <DemoBanner status={status} />
      <Header />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <InstallCard />
    </div>
  );
}
