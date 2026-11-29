import { Link } from "react-router";
import { useI18n } from "../i18n";

export function Footer() {
  const { t, rich } = useI18n();
  return (
    <footer className="mt-24 border-t border-white/10 bg-ink-950/60">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm text-slate-400 sm:grid-cols-3 sm:px-6">
        <div>
          <p className="font-medium text-slate-200">{t("footer.lost.title")}</p>
          <p className="mt-1">
            {rich("footer.lost.body", {
              phone: (
                <a href="tel:1930" className="font-semibold text-white underline underline-offset-4">
                  1930
                </a>
              ),
            })}
          </p>
        </div>
        <div>
          <p className="font-medium text-slate-200">{t("footer.report.title")}</p>
          <p className="mt-1">
            {rich("footer.report.body", {
              site: (
                <a href="https://cybercrime.gov.in" target="_blank" rel="noreferrer" className="text-white underline underline-offset-4" dir="ltr">
                  cybercrime.gov.in
                </a>
              ),
            })}
          </p>
        </div>
        <div className="sm:text-end">
          <p>{t("footer.disclaimer")}</p>
          <p className="mt-1 text-slate-500">{t("footer.built")}</p>
          <p className="mt-3">
            <Link to="/insights" className="text-slate-300 underline underline-offset-4 hover:text-white">{t("nav.insights")}</Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
