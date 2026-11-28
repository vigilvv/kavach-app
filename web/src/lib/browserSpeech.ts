import type { LanguageCode } from "@shared/languages";

/**
 * Browser speech fallback (no server key, or the voice service failed).
 * Privacy note: Chrome's SpeechRecognition sends audio to Google's servers, so
 * this is only used when ElevenLabs is unavailable.
 */

/** BCP-47 tag browsers understand (Chrome uses or-IN for Odia, not Sarvam's od-IN). */
export const browserLocale = (code: LanguageCode) => `${code}-IN`;

interface RecognitionAlternative { transcript: string }
interface RecognitionResult { isFinal: boolean; 0: RecognitionAlternative }
interface RecognitionEvent { resultIndex: number; results: ArrayLike<RecognitionResult> }
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const canRecognizeInBrowser = () => recognitionCtor() !== null;
export const canSpeakInBrowser = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Listens alongside MediaRecorder; stop() resolves with what was recognised. */
export class BrowserRecognizer {
  private rec: Recognition | null = null;
  private finals: string[] = [];
  private interim = "";
  private ended = true;

  start(lang: LanguageCode): boolean {
    const Ctor = recognitionCtor();
    if (!Ctor) return false;
    this.finals = [];
    this.interim = "";
    const rec = new Ctor();
    rec.lang = browserLocale(lang);
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      this.interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        if (r.isFinal) this.finals.push(r[0].transcript);
        else this.interim += r[0].transcript;
      }
    };
    rec.onerror = () => {};
    rec.onend = () => (this.ended = true);
    try {
      rec.start();
      this.ended = false;
      this.rec = rec;
      return true;
    } catch {
      return false;
    }
  }

  stop(): Promise<string> {
    const text = () => `${this.finals.join(" ")} ${this.interim}`.replace(/\s+/g, " ").trim();
    const rec = this.rec;
    this.rec = null;
    if (!rec || this.ended) return Promise.resolve(text());
    return new Promise((resolve) => {
      const done = () => resolve(text());
      rec.onend = done;
      setTimeout(done, 1500); // some browsers never fire onend
      rec.stop();
    });
  }

  abort() {
    this.rec?.abort();
    this.rec = null;
  }
}

export function speakInBrowser(text: string, lang: LanguageCode, rate = 1): Promise<boolean> {
  if (!canSpeakInBrowser()) return Promise.resolve(false);
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = browserLocale(lang);
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));
    if (voice) u.voice = voice;
    u.rate = rate;
    u.onend = () => resolve(true);
    u.onerror = () => resolve(false);
    synth.speak(u);
  });
}

export function stopBrowserSpeech() {
  if (canSpeakInBrowser()) window.speechSynthesis.cancel();
}
