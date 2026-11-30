import { ELEVENLABS_TTS_MODEL_LANGUAGES, findLanguage, type LanguageCode, LANGUAGES } from "../../config/languages.js";
import { hasFfmpeg, toWav16kMono } from "../audio.js";
import { type SpeakOptions, type SpeechAudio, type Transcript, VoiceError, type VoiceProvider } from "../types.js";

/**
 * ElevenLabs STT (Scribe) + TTS.
 * Docs checked 2026-11-28:
 *  - STT: POST /v1/speech-to-text, multipart (model_id, file), header xi-api-key;
 *    response { text, language_code, language_probability, words, ... }.
 *    language_code format is ambiguous in the docs ("eng" vs "en"); findLanguage() accepts both.
 *  - TTS: POST /v1/text-to-speech/{voice_id}/stream?output_format=…, JSON { text, model_id,
 *    language_code (ISO 639-1; ignored by multilingual_v2), voice_settings { speed } }.
 *    eleven_v3 is documented for this endpoint (5,000 chars). eleven_v4_turbo also works here
 *    with language_code "hi" (checked live 2026-11-30).
 *  - enable_logging=false (Zero Retention Mode) is enterprise/trial only: STT answers 403
 *    "Only users from the enterprise or trial tier can use ZRM mode." (live, 2026-11-30), so it is
 *    sent only when `zeroRetention` is on (ELEVENLABS_ZERO_RETENTION, D-66).
 */
export interface ElevenLabsConfig {
  apiKey?: string;
  sttModel: string;
  ttsModel: string;
  defaultVoiceId: string;
  /** Per-language voice overrides, e.g. { hi: "abc", ta: "def" }. */
  voiceIds: Partial<Record<LanguageCode, string>>;
  /** Send enable_logging=false (Zero Retention Mode). Enterprise/trial plans only. */
  zeroRetention?: boolean;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

const BASE_URL = "https://api.elevenlabs.io";
const OUTPUT_FORMAT = "mp3_44100_128";
export const MAX_TTS_CHARS = 5_000; // eleven_v3 limit

/** Parse "hi:voiceA,ta:voiceB" from env. */
export function parseVoiceIds(raw: string | undefined): Partial<Record<LanguageCode, string>> {
  const out: Partial<Record<LanguageCode, string>> = {};
  for (const pair of (raw ?? "").split(",")) {
    const [code, id] = pair.split(":").map((s) => s.trim());
    const lang = findLanguage(code);
    if (lang && id) out[lang.code] = id;
  }
  return out;
}

async function errorDetail(res: Response): Promise<string> {
  try {
    const body = await res.text();
    // Never echo request content; provider error bodies are short validation messages.
    return body.slice(0, 300);
  } catch {
    return "";
  }
}

/**
 * 401/403 → VoiceError. Only a genuinely bad key is "key_not_set"; a valid key that lacks a
 * permission or plan feature (e.g. ZRM on a non-enterprise plan) is "provider_failed" with
 * ElevenLabs' own message, so the real reason shows in logs and provider events.
 */
async function authError(res: Response, what: "STT" | "TTS"): Promise<VoiceError> {
  const raw = await errorDetail(res);
  let detail: { status?: string; message?: string } = {};
  try {
    const d = (JSON.parse(raw) as { detail?: unknown }).detail;
    if (d && typeof d === "object") detail = d as typeof detail;
  } catch {
    /* not JSON */
  }
  const badKey = res.status === 401 && (!detail.status || detail.status === "invalid_api_key");
  if (badKey) return new VoiceError("key_not_set", "ElevenLabs rejected the API key", res.status);
  return new VoiceError("provider_failed", `ElevenLabs ${what} ${res.status}: ${detail.message ?? raw}`, res.status);
}

export class ElevenLabsProvider implements VoiceProvider {
  readonly name = "elevenlabs" as const;
  private readonly fetch: typeof fetch;
  private readonly baseUrl: string;

  constructor(private readonly cfg: ElevenLabsConfig) {
    this.fetch = cfg.fetchImpl ?? fetch;
    this.baseUrl = cfg.baseUrl ?? BASE_URL;
  }

  /** "?enable_logging=false" only in Zero Retention Mode. */
  private zrm(sep: "?" | "&"): string {
    return this.cfg.zeroRetention ? `${sep}enable_logging=false` : "";
  }

  get configured() {
    return Boolean(this.cfg.apiKey);
  }

  supportsTts(lang: LanguageCode): boolean {
    const perModel = ELEVENLABS_TTS_MODEL_LANGUAGES[this.cfg.ttsModel];
    if (perModel) return perModel.includes(lang);
    // Unknown (newer) model: fall back to the language config flag.
    return LANGUAGES.find((l) => l.code === lang)?.elevenlabs.tts ?? false;
  }

  private headers(extra: Record<string, string> = {}) {
    if (!this.cfg.apiKey) throw new VoiceError("key_not_set", "ELEVENLABS_API_KEY not set");
    return { "xi-api-key": this.cfg.apiKey, ...extra };
  }

  private async postStt(audio: Buffer, mimeType: string, filename: string, signal: AbortSignal) {
    const form = new FormData();
    form.set("model_id", this.cfg.sttModel);
    form.set("tag_audio_events", "false");
    form.set("diarize", "false");
    form.set("timestamps_granularity", "none");
    form.set("file", new Blob([new Uint8Array(audio)], { type: mimeType }), filename);
    return this.fetch(`${this.baseUrl}/v1/speech-to-text${this.zrm("?")}`, {
      method: "POST",
      headers: this.headers(),
      body: form,
      signal,
    });
  }

  async transcribe(audio: Buffer, mimeType: string, signal: AbortSignal): Promise<Transcript> {
    const ext = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : mimeType.includes("wav") ? "wav" : "webm";
    let res = await this.postStt(audio, mimeType || "application/octet-stream", `speech.${ext}`, signal);

    // If the provider rejects the browser's container/codec, retry once as 16 kHz mono WAV.
    if ((res.status === 400 || res.status === 422) && !mimeType.includes("wav") && (await hasFfmpeg())) {
      const wav = await toWav16kMono(audio).catch(() => null);
      if (wav) res = await this.postStt(wav, "audio/wav", "speech.wav", signal);
    }

    if (res.status === 401 || res.status === 403) throw await authError(res, "STT");
    if (!res.ok) throw new VoiceError("provider_failed", `ElevenLabs STT ${res.status}: ${await errorDetail(res)}`, res.status);

    const body = (await res.json()) as {
      text?: string;
      language_code?: string | null;
      language_probability?: number | null;
      audio_duration_secs?: number | null;
    };
    const raw = body.language_code ?? null;
    return {
      text: (body.text ?? "").trim(),
      language: findLanguage(raw)?.code ?? null,
      rawLanguage: raw,
      languageProbability: body.language_probability ?? null,
      durationSec: body.audio_duration_secs ?? null,
    };
  }

  async speak(text: string, lang: LanguageCode, opts: SpeakOptions, signal: AbortSignal): Promise<SpeechAudio> {
    if (!this.supportsTts(lang)) throw new VoiceError("unsupported_language", `${this.cfg.ttsModel} cannot speak ${lang}`);
    const voiceId = this.cfg.voiceIds[lang] ?? this.cfg.defaultVoiceId;
    const body: Record<string, unknown> = {
      text: text.slice(0, MAX_TTS_CHARS),
      model_id: this.cfg.ttsModel,
    };
    // language_code is ignored by (and documented as unsupported on) multilingual_v2.
    if (!this.cfg.ttsModel.startsWith("eleven_multilingual_v2")) body.language_code = lang;
    if (opts.speed && opts.speed !== 1) body.voice_settings = { speed: opts.speed };

    const url = `${this.baseUrl}/v1/text-to-speech/${encodeURIComponent(voiceId)}/stream?output_format=${OUTPUT_FORMAT}${this.zrm("&")}`;
    const res = await this.fetch(url, {
      method: "POST",
      headers: this.headers({ "Content-Type": "application/json", Accept: "audio/mpeg" }),
      body: JSON.stringify(body),
      signal,
    });
    if (res.status === 401 || res.status === 403) throw await authError(res, "TTS");
    if (!res.ok || !res.body) throw new VoiceError("provider_failed", `ElevenLabs TTS ${res.status}: ${await errorDetail(res)}`, res.status);
    return { stream: res.body, contentType: res.headers.get("content-type") ?? "audio/mpeg" };
  }
}
