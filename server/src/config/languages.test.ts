import { describe, expect, it } from "vitest";
import { ELEVENLABS_TTS_MODEL_LANGUAGES, LANGUAGES, findLanguage } from "./languages.js";

describe("languages config", () => {
  it("has the 13 planned languages with unique codes", () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(["en", "hi", "bn", "ta", "te", "mr", "gu", "kn", "ml", "pa", "or", "ur", "as"]);
    expect(new Set(LANGUAGES.map((l) => l.iso3)).size).toBe(LANGUAGES.length);
  });

  it("every language is complete and served by at least one provider for STT and TTS", () => {
    for (const l of LANGUAGES) {
      expect(l.name, l.code).toBeTruthy();
      expect(l.nativeName, l.code).toBeTruthy();
      expect(l.ask, l.code).toBeTruthy();
      expect(l.sarvam.locale, l.code).toMatch(/^[a-z]{2,3}-IN$/);
      expect(l.elevenlabs.stt || l.sarvam.stt, `${l.code} stt`).toBe(true);
      expect(l.elevenlabs.tts || l.sarvam.tts, `${l.code} tts`).toBe(true);
    }
  });

  it("matches documented Sarvam gaps and locale quirks", () => {
    expect(findLanguage("ur")!.sarvam.tts).toBe(false);
    expect(findLanguage("as")!.sarvam.tts).toBe(false);
    expect(findLanguage("or")!.sarvam.locale).toBe("od-IN");
  });

  it("resolves provider codes in any common form", () => {
    expect(findLanguage("hin")?.code).toBe("hi");
    expect(findLanguage("hi-IN")?.code).toBe("hi");
    expect(findLanguage("od-IN")?.code).toBe("or");
    expect(findLanguage("ori")?.code).toBe("or");
    expect(findLanguage("en_IN")?.code).toBe("en");
    expect(findLanguage("xx")).toBeUndefined();
    expect(findLanguage(undefined)).toBeUndefined();
  });

  it("ElevenLabs model map only references known languages", () => {
    const known = new Set(LANGUAGES.map((l) => l.code));
    for (const langs of Object.values(ELEVENLABS_TTS_MODEL_LANGUAGES)) {
      for (const c of langs) expect(known.has(c)).toBe(true);
    }
  });
});
