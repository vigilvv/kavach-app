export type ProviderState = "ready" | "mock" | "key not set";

export interface Status {
  name: string;
  mock: boolean;
  demoMode: boolean;
  voice: { primary: string; secondary: string; elevenlabs: ProviderState; sarvam: ProviderState; ready: boolean };
  llm: {
    decision: { provider: string; model: string; state: ProviderState };
    escalation: { provider: string; model: string; state: ProviderState; webSearch: boolean };
    ready: boolean;
  };
  news: { gnews: ProviderState; fallback: string };
}

export async function getJSON<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin", ...init });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export const fetchStatus = () => getJSON<Status>("/api/status");
