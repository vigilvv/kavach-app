/**
 * Supported conversation languages. Shared by server (voice routing) and web
 * (rotating "Ask" caption), so keep this file free of Node-only imports.
 *
 * Provider support verified against live docs on 2026-11-28:
 * - ElevenLabs STT `scribe_v3`: all 13 below (elevenlabs.io/docs/capabilities/speech-to-text).
 * - ElevenLabs TTS depends on the model (elevenlabs.io/docs/models): `eleven_v3`,
 *   `eleven_v3_conversational`, `eleven_v4`, `eleven_v4_turbo` cover all 13;
 *   `eleven_multilingual_v2` / `eleven_flash_v2_5` only en, hi, ta here.
 * - Sarvam STT `saaras:v4`: all 13, `language_code: "unknown"` auto-detects, `mode: "codemix"`.
 * - Sarvam TTS `bulbul:v3` / `bulbul:v4-flash`: 11 languages; no Urdu or Assamese.
 *   Sarvam uses `od-IN` for Odia (not `or-IN`).
 *
 * `ask` strings marked `nativeCheck: false` still need a native-speaker review.
 */

export type LanguageCode =
  | "en" | "hi" | "bn" | "ta" | "te" | "mr" | "gu" | "kn" | "ml" | "pa" | "or" | "ur" | "as";

export type Script = "latin" | "devanagari" | "bengali" | "tamil" | "telugu" | "gujarati" | "kannada" | "malayalam" | "gurmukhi" | "oriya" | "arabic";

export interface Language {
  /** ISO 639-1 code; our canonical id. */
  code: LanguageCode;
  /** ISO 639-3 code as returned by ElevenLabs Scribe (`language_code`). */
  iso3: string;
  name: string;
  nativeName: string;
  /** Polite "Ask" for the rotating caption under the Kavach button. */
  ask: string;
  script: Script;
  dir: "ltr" | "rtl";
  /** Has a native speaker confirmed `ask` / `nativeName`? */
  nativeCheck: boolean;
  elevenlabs: { stt: boolean; tts: boolean };
  sarvam: { stt: boolean; tts: boolean; locale: string };
}

export const LANGUAGES: readonly Language[] = [
  { code: "en", iso3: "eng", name: "English", nativeName: "English", ask: "Ask", script: "latin", dir: "ltr", nativeCheck: true,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "en-IN" } },
  { code: "hi", iso3: "hin", name: "Hindi", nativeName: "हिन्दी", ask: "पूछिए", script: "devanagari", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "hi-IN" } },
  { code: "bn", iso3: "ben", name: "Bengali", nativeName: "বাংলা", ask: "জিজ্ঞাসা করুন", script: "bengali", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "bn-IN" } },
  { code: "ta", iso3: "tam", name: "Tamil", nativeName: "தமிழ்", ask: "கேளுங்கள்", script: "tamil", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "ta-IN" } },
  { code: "te", iso3: "tel", name: "Telugu", nativeName: "తెలుగు", ask: "అడగండి", script: "telugu", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "te-IN" } },
  { code: "mr", iso3: "mar", name: "Marathi", nativeName: "मराठी", ask: "विचारा", script: "devanagari", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "mr-IN" } },
  { code: "gu", iso3: "guj", name: "Gujarati", nativeName: "ગુજરાતી", ask: "પૂછો", script: "gujarati", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "gu-IN" } },
  { code: "kn", iso3: "kan", name: "Kannada", nativeName: "ಕನ್ನಡ", ask: "ಕೇಳಿ", script: "kannada", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "kn-IN" } },
  { code: "ml", iso3: "mal", name: "Malayalam", nativeName: "മലയാളം", ask: "ചോദിക്കൂ", script: "malayalam", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "ml-IN" } },
  { code: "pa", iso3: "pan", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", ask: "ਪੁੱਛੋ", script: "gurmukhi", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "pa-IN" } },
  { code: "or", iso3: "ori", name: "Odia", nativeName: "ଓଡ଼ିଆ", ask: "ପଚାରନ୍ତୁ", script: "oriya", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: true, locale: "od-IN" } },
  { code: "ur", iso3: "urd", name: "Urdu", nativeName: "اردو", ask: "پوچھیے", script: "arabic", dir: "rtl", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: false, locale: "ur-IN" } },
  { code: "as", iso3: "asm", name: "Assamese", nativeName: "অসমীয়া", ask: "সোধক", script: "bengali", dir: "ltr", nativeCheck: false,
    elevenlabs: { stt: true, tts: true }, sarvam: { stt: true, tts: false, locale: "as-IN" } },
];

/**
 * Languages each ElevenLabs TTS model can speak (from our set). The `tts` flag
 * above assumes a v3/v4 model; the voice router intersects with this map so
 * choosing an older model via ELEVENLABS_TTS_MODEL routes the rest to Sarvam.
 */
const ALL = LANGUAGES.map((l) => l.code);
export const ELEVENLABS_TTS_MODEL_LANGUAGES: Record<string, readonly LanguageCode[]> = {
  eleven_v4: ALL,
  eleven_v4_turbo: ALL,
  eleven_v3: ALL,
  eleven_v3_conversational: ALL,
  eleven_multilingual_v2: ["en", "hi", "ta"],
  eleven_flash_v2_5: ["en", "hi", "ta"],
  eleven_flash_v2: ["en"],
};

const byCode = new Map<string, Language>();
for (const l of LANGUAGES) {
  byCode.set(l.code, l);
  byCode.set(l.iso3, l);
  byCode.set(l.sarvam.locale.toLowerCase(), l);
}
// Common aliases providers may return.
byCode.set("ori", byCode.get("or")!);
byCode.set("or-in", byCode.get("or")!);
byCode.set("pan", byCode.get("pa")!);

/** Resolve any provider language code (ISO 639-1/3, BCP-47 like `hi-IN`, `od-IN`) to our Language. */
export function findLanguage(code: string | null | undefined): Language | undefined {
  if (!code) return undefined;
  const c = code.trim().toLowerCase().replace("_", "-");
  return byCode.get(c) ?? byCode.get(c.split("-")[0] ?? "");
}

export const DEFAULT_LANGUAGE: Language = LANGUAGES[0]!;
