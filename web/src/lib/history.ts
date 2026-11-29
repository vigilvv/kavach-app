import type { CheckResult } from "./check";

/** Mirrors server/src/lib/checks.ts HistoryItem. */
export interface HistoryItem {
  id: number;
  createdAt: string;
  verdict: string;
  scamType: string;
  card: CheckResult["reply"]["card"];
  said: string;
  saidLang: string;
  followUpQuestion: string | null;
}

export async function fetchHistory(signal?: AbortSignal): Promise<HistoryItem[]> {
  const res = await fetch("/api/checks", { signal });
  if (!res.ok) throw new Error(`history ${res.status}`);
  return ((await res.json()) as { items: HistoryItem[] }).items;
}

export async function deleteCheck(id: number): Promise<boolean> {
  const res = await fetch(`/api/checks/${id}`, { method: "DELETE" }).catch(() => null);
  return !!res?.ok;
}
