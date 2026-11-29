import { Outlet } from "react-router";
import { useI18n } from "../i18n";
import { useStatus } from "../lib/useStatus";
import { DemoBanner } from "./DemoBanner";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { InstallCard, OfflineBanner } from "./PwaBar";

export function Layout() {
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
