import { Link } from "react-router";
import { useI18n } from "../i18n";

export function NotFound() {
  const { t } = useI18n();
  return (
    <section className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-3xl font-semibold">{t("notFound.title")}</h1>
      <Link to="/" className="mt-6 inline-block underline">{t("notFound.back")}</Link>
    </section>
  );
}
