import type { LanguageCode } from "../config/languages.js";

export type VoiceProviderName = "elevenlabs" | "mock";

export interface Transcript {
  text: string;
  /** Our language code, if the provider's code maps to a supported language. */
  language: LanguageCode | null;
  /** Language code exactly as the provider returned it (e.g. "hin" or "hi"). */
  rawLanguage: string | null;
  languageProbability: number | null;
  durationSec: number | null;
}

export interface SpeechAudio {
  /** Audio bytes as a web stream so the server can pipe it to the browser as it arrives. */
  stream: ReadableStream<Uint8Array>;
  contentType: string;
}

export interface SpeakOptions {
  /** 1 = normal; < 1 slower ("Slower" button). */
  speed?: number;
}

export interface VoiceProvider {
  readonly name: VoiceProviderName;
  /** Has the credentials it needs. */
  readonly configured: boolean;
  supportsTts(lang: LanguageCode): boolean;
  transcribe(audio: Buffer, mimeType: string, signal: AbortSignal): Promise<Transcript>;
  speak(text: string, lang: LanguageCode, opts: SpeakOptions, signal: AbortSignal): Promise<SpeechAudio>;
}

export type VoiceErrorCode = "key_not_set" | "unsupported_language" | "provider_failed" | "timeout" | "bad_audio";

export class VoiceError extends Error {
  constructor(
    readonly code: VoiceErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "VoiceError";
  }
}

export interface ProviderEvent {
  kind: "stt" | "tts";
  provider: VoiceProviderName;
  outcome: "ok" | "error" | "timeout" | "unsupported";
  detail?: string;
  latencyMs: number;
}
