import type { Status } from "../lib/api";

/** Subtle notice when voice or LLM keys are missing; the app then uses browser speech + rules. */
export function DemoBanner({ status }: { status: Status | null }) {
  if (!status?.demoMode) return null;
  const missing = [
    !status.voice.ready && "voice",
    !status.llm.ready && "AI",
  ].filter(Boolean);
  return (
    <div role="status" className="border-b border-amber-400/20 bg-amber-400/10 px-4 py-2 text-center text-sm text-amber-200">
      Demo mode: API key not set ({missing.join(" + ")}). Using browser speech and the built-in rules checker.
    </div>
  );
}
