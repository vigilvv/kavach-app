import type { LanguageCode } from "@shared/languages";
import { speakInBrowser, stopBrowserSpeech } from "./browserSpeech";

export type VoiceProviderName = "elevenlabs" | "mock" | "browser";

export interface TranscribeResult {
  text: string;
  language: LanguageCode | null;
  languageProbability: number | null;
  heard: boolean;
  provider: VoiceProviderName;
}

export type TranscribeOutcome =
  | { kind: "ok"; result: TranscribeResult }
  /** Server has no key or the voice service failed: use the browser next time. */
  | { kind: "fallback" }
  | { kind: "error" };

export async function transcribe(audio: Blob): Promise<TranscribeOutcome> {
  const form = new FormData();
  const ext = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
  form.set("audio", audio, `speech.${ext}`);
  try {
    const res = await fetch("/api/transcribe", { method: "POST", body: form });
    if (res.ok) return { kind: "ok", result: (await res.json()) as TranscribeResult };
    const body = (await res.json().catch(() => ({}))) as { fallback?: string };
    return body.fallback === "browser" ? { kind: "fallback" } : { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}

let current: HTMLAudioElement | null = null;
let currentUrl: string | null = null;

export function stopSpeaking() {
  current?.pause();
  current = null;
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = null;
  stopBrowserSpeech();
}

/**
 * Speak via the server (ElevenLabs); if it can't (no key, failure, language),
 * fall back to the browser's own voices. Resolves with who spoke, or null.
 */
export async function speak(text: string, lang: LanguageCode, opts: { speed?: number; preferServer?: boolean } = {}): Promise<VoiceProviderName | null> {
  stopSpeaking();
  const speed = opts.speed ?? 1;
  if (opts.preferServer !== false) {
    try {
      const res = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang, ...(speed !== 1 ? { speed } : {}) }),
      });
      if (res.ok) {
        const provider = (res.headers.get("X-Voice-Provider") ?? "elevenlabs") as VoiceProviderName;
        currentUrl = URL.createObjectURL(await res.blob());
        const audio = new Audio(currentUrl);
        current = audio;
        await audio.play();
        return provider;
      }
    } catch {
      /* fall through to the browser */
    }
  }
  return (await speakInBrowser(text, lang, speed)) ? "browser" : null;
}
