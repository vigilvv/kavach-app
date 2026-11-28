import type { LanguageCode } from "../config/languages.js";
import {
  type ProviderEvent,
  type SpeakOptions,
  type SpeechAudio,
  type Transcript,
  VoiceError,
  type VoiceProvider,
  type VoiceProviderName,
} from "./types.js";

export interface VoiceRouterOptions {
  /** In priority order. ElevenLabs only for now; Sarvam can be appended later. */
  providers: VoiceProvider[];
  sttTimeoutMs?: number;
  ttsTimeoutMs?: number;
  onEvent?: (e: ProviderEvent) => void;
}

export interface Served<T> {
  result: T;
  provider: VoiceProviderName;
  latencyMs: number;
}

/**
 * Tries providers in order. Errors that another provider could fix (failure,
 * timeout, unsupported language) move on to the next one. If nothing could
 * serve, throws a VoiceError: `key_not_set` when no provider is configured,
 * otherwise the last provider's error. The browser then falls back to its own
 * speech recognition / speechSynthesis.
 */
export class VoiceRouter {
  private readonly sttTimeoutMs: number;
  private readonly ttsTimeoutMs: number;

  constructor(private readonly opts: VoiceRouterOptions) {
    this.sttTimeoutMs = opts.sttTimeoutMs ?? 30_000;
    this.ttsTimeoutMs = opts.ttsTimeoutMs ?? 20_000;
  }

  get configured(): boolean {
    return this.opts.providers.some((p) => p.configured);
  }

  get providerNames(): VoiceProviderName[] {
    return this.opts.providers.filter((p) => p.configured).map((p) => p.name);
  }

  canSpeak(lang: LanguageCode): boolean {
    return this.opts.providers.some((p) => p.configured && p.supportsTts(lang));
  }

  async transcribe(audio: Buffer, mimeType: string): Promise<Served<Transcript>> {
    return this.run("stt", this.sttTimeoutMs, () => true, (p, signal) => p.transcribe(audio, mimeType, signal));
  }

  async speak(text: string, lang: LanguageCode, opts: SpeakOptions = {}): Promise<Served<SpeechAudio>> {
    return this.run("tts", this.ttsTimeoutMs, (p) => p.supportsTts(lang), (p, signal) => p.speak(text, lang, opts, signal));
  }

  private async run<T>(
    kind: ProviderEvent["kind"],
    timeoutMs: number,
    supports: (p: VoiceProvider) => boolean,
    call: (p: VoiceProvider, signal: AbortSignal) => Promise<T>,
  ): Promise<Served<T>> {
    const usable = this.opts.providers.filter((p) => p.configured);
    if (usable.length === 0) throw new VoiceError("key_not_set", "No voice provider key set");

    let lastError: VoiceError | null = null;
    for (const p of usable) {
      const started = performance.now();
      const elapsed = () => Math.round(performance.now() - started);
      if (!supports(p)) {
        this.emit({ kind, provider: p.name, outcome: "unsupported", latencyMs: 0 });
        lastError = new VoiceError("unsupported_language", `${p.name} does not support this language`);
        continue;
      }
      // TTS only times out on the initial response; the audio stream itself may take longer.
      const signal = AbortSignal.timeout(timeoutMs);
      try {
        const result = await call(p, signal);
        this.emit({ kind, provider: p.name, outcome: "ok", latencyMs: elapsed() });
        return { result, provider: p.name, latencyMs: elapsed() };
      } catch (err) {
        const timedOut = signal.aborted || (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError"));
        const ve =
          err instanceof VoiceError
            ? err
            : new VoiceError(timedOut ? "timeout" : "provider_failed", err instanceof Error ? err.message : String(err));
        this.emit({ kind, provider: p.name, outcome: ve.code === "timeout" ? "timeout" : "error", detail: `${ve.code}: ${ve.message}`.slice(0, 300), latencyMs: elapsed() });
        lastError = ve;
      }
    }
    throw lastError ?? new VoiceError("provider_failed", "No voice provider could serve the request");
  }

  private emit(e: ProviderEvent) {
    try {
      this.opts.onEvent?.(e);
    } catch {
      /* logging must never break a request */
    }
  }
}
