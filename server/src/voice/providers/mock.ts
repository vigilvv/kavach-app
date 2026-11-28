import type { LanguageCode } from "../../config/languages.js";
import type { SpeakOptions, SpeechAudio, Transcript, VoiceProvider } from "../types.js";

/** Default transcript: a Hindi "digital arrest" story (used by demos and E2E tests). */
export const MOCK_TRANSCRIPT: Transcript = {
  text: "मुझे एक कॉल आया, वो बोले मैं CBI से हूँ, आपके नाम पर ड्रग्स का पार्सल पकड़ा गया है, वीडियो कॉल पर रहो वरना गिरफ्तार कर लेंगे, और पैसे ट्रांसफर करने को बोला।",
  language: "hi",
  rawLanguage: "hin",
  languageProbability: 0.97,
  durationSec: 9.4,
};

/** Recordings smaller than this are treated as silence ("couldn't hear"). */
export const MOCK_SILENCE_BYTES = 2_000;

/** 0.3 s of 16 kHz mono silence as a valid WAV, so audio players accept it. */
export function silentWav(seconds = 0.3, sampleRate = 16_000): Uint8Array {
  const samples = Math.round(seconds * sampleRate);
  const dataLen = samples * 2;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataLen, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataLen, 40);
  return new Uint8Array(buf);
}

/** Deterministic, offline provider for MOCK_PROVIDERS=true (tests, CI, demos without keys). */
export class MockVoiceProvider implements VoiceProvider {
  readonly name = "mock" as const;
  readonly configured = true;
  readonly calls = { transcribe: 0, speak: 0 };

  constructor(private readonly transcript: Transcript = MOCK_TRANSCRIPT) {}

  supportsTts(_lang: LanguageCode) {
    return true;
  }

  async transcribe(audio: Buffer): Promise<Transcript> {
    this.calls.transcribe++;
    if (audio.length < MOCK_SILENCE_BYTES) {
      return { text: "", language: null, rawLanguage: null, languageProbability: null, durationSec: 0.4 };
    }
    return { ...this.transcript };
  }

  async speak(_text: string, _lang: LanguageCode, _opts: SpeakOptions): Promise<SpeechAudio> {
    this.calls.speak++;
    const bytes = silentWav();
    return {
      stream: new ReadableStream({
        start(c) {
          c.enqueue(bytes);
          c.close();
        },
      }),
      contentType: "audio/wav",
    };
  }
}
