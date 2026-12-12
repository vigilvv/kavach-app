import { useI18n } from "../i18n";
import type { Status } from "../lib/api";

/** Subtle notice when voice or LLM keys are missing; the app then uses browser speech + rules. */
export function DemoBanner({ status }: { status: Status | null }) {
  const { t } = useI18n();
  if (!status?.demoMode) return null;
  const missing = [!status.voice.ready && t("demo.voice"), !status.llm.ready && "AI"].filter(Boolean);
  return (
    <div role="status" className="border-b border-kavach-amber/20 bg-kavach-amber/10 px-4 py-2 text-center text-xs text-amber-200 sm:text-sm">
      <span className="font-medium">{t("demo.title")}</span>
      <span className="hidden sm:inline"> ({missing.join(" + ")}). {t("demo.body")}</span>
      <span className="block">{t("demo.notice")}</span>
    </div>
  );
}
