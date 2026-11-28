import { describe, expect, it } from "vitest";
import type { LanguageCode } from "../config/languages.js";
import { MockVoiceProvider } from "./providers/mock.js";
import { VoiceRouter } from "./router.js";
import { type ProviderEvent, type Transcript, VoiceError, type VoiceProvider } from "./types.js";

function stub(name: "elevenlabs" | "mock", behaviour: Partial<VoiceProvider> & { configured?: boolean }): VoiceProvider {
  return {
    name,
    configured: true,
    supportsTts: () => true,
    transcribe: async () => ({ text: name, language: "en", rawLanguage: "eng", languageProbability: 1, durationSec: 1 }) as Transcript,
    speak: async () => ({ stream: new ReadableStream(), contentType: "audio/mpeg" }),
    ...behaviour,
  } as VoiceProvider;
}

describe("VoiceRouter", () => {
  it("throws key_not_set when no provider is configured", async () => {
    const r = new VoiceRouter({ providers: [stub("elevenlabs", { configured: false })] });
    expect(r.configured).toBe(false);
    await expect(r.transcribe(Buffer.from("x"), "audio/webm")).rejects.toMatchObject({ code: "key_not_set" });
    await expect(r.speak("x", "hi")).rejects.toMatchObject({ code: "key_not_set" });
  });

  it("falls over to the next provider and records events", async () => {
    const events: ProviderEvent[] = [];
    const r = new VoiceRouter({
      providers: [stub("elevenlabs", { transcribe: async () => { throw new VoiceError("provider_failed", "500"); } }), stub("mock", {})],
      onEvent: (e) => events.push(e),
    });
    const out = await r.transcribe(Buffer.from("x"), "audio/webm");
    expect(out.provider).toBe("mock");
    expect(events.map((e) => `${e.provider}:${e.outcome}`)).toEqual(["elevenlabs:error", "mock:ok"]);
  });

  it("reports timeouts as timeout", async () => {
    const events: ProviderEvent[] = [];
    const slow = stub("elevenlabs", {
      transcribe: (_a: Buffer, _m: string, signal: AbortSignal) =>
        new Promise<Transcript>((_res, rej) => signal.addEventListener("abort", () => rej(signal.reason))),
    });
    const r = new VoiceRouter({ providers: [slow], sttTimeoutMs: 30, onEvent: (e) => events.push(e) });
    await expect(r.transcribe(Buffer.from("x"), "audio/webm")).rejects.toMatchObject({ code: "timeout" });
    expect(events[0]?.outcome).toBe("timeout");
  });

  it("skips providers that cannot speak the language", async () => {
    const events: ProviderEvent[] = [];
    const r = new VoiceRouter({
      providers: [stub("elevenlabs", { supportsTts: (l: LanguageCode) => l !== "ur" }), stub("mock", {})],
      onEvent: (e) => events.push(e),
    });
    expect((await r.speak("x", "ur")).provider).toBe("mock");
    expect(events[0]).toMatchObject({ provider: "elevenlabs", outcome: "unsupported" });
    expect(r.canSpeak("ur")).toBe(true);
  });

  it("returns unsupported_language when nobody can speak it", async () => {
    const r = new VoiceRouter({ providers: [stub("elevenlabs", { supportsTts: () => false })] });
    expect(r.canSpeak("as")).toBe(false);
    await expect(r.speak("x", "as")).rejects.toMatchObject({ code: "unsupported_language" });
  });

  it("never lets a broken event logger break a request", async () => {
    const r = new VoiceRouter({ providers: [new MockVoiceProvider()], onEvent: () => { throw new Error("db down"); } });
    await expect(r.transcribe(Buffer.alloc(5_000), "audio/webm")).resolves.toMatchObject({ provider: "mock" });
  });
});
