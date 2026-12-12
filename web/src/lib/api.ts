export type ProviderState = "ready" | "mock" | "key not set";

export interface Status {
  name: string;
  mock: boolean;
  demoMode: boolean;
  /** Live demo guard on and this visitor isn't the full-access login (D-82, D-84). */
  locked: boolean;
  voice: { elevenlabs: ProviderState; sttModel: string; ttsModel: string; ready: boolean };
  llm: {
    judges: Array<{ provider: string; model: string; state: ProviderState }>;
    writer: { model: string; state: ProviderState };
    escalation: { model: string; state: ProviderState; webSearch: boolean };
    ready: boolean;
  };
  news: { source: string; perDay: number; model: string; live: boolean };
}

export async function getJSON<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin", ...init });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export const fetchStatus = () => getJSON<Status>("/api/status");
