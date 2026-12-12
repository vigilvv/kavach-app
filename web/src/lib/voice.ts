import type { LanguageCode } from "@shared/languages";
import { speakInBrowser, stopBrowserSpeech } from "./browserSpeech";

export type VoiceProviderName = "elevenlabs" | "mock" | "browser";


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
export async function speak(text: string, lang: LanguageCode, opts: { speed?: number; preferServer?: boolean; token?: string | null } = {}): Promise<VoiceProviderName | null> {
  stopSpeaking();
  const speed = opts.speed ?? 1;
  if (opts.preferServer !== false && opts.token) {
    try {
      const res = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang, token: opts.token, ...(speed !== 1 ? { speed } : {}) }),
      });
      if (res.ok) {
        const provider = (res.headers.get("X-Voice-Provider") ?? "elevenlabs") as VoiceProviderName;
        currentUrl = URL.createObjectURL(await res.blob());
        const audio = new Audio(currentUrl);
        current = audio;
        await audio.play();
        // Resolve when the reply has finished (or was stopped), so the page can show "speaking" meanwhile.
        await new Promise<void>((done) => {
          audio.addEventListener("ended", () => done(), { once: true });
          audio.addEventListener("pause", () => done(), { once: true });
          audio.addEventListener("error", () => done(), { once: true });
        });
        return provider;
      }
    } catch {
      /* fall through to the browser */
    }
  }
  return (await speakInBrowser(text, lang, speed)) ? "browser" : null;
}
