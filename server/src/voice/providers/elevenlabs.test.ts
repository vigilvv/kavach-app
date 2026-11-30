import { describe, expect, it } from "vitest";
import { hasFfmpeg } from "../audio.js";
import { VoiceError } from "../types.js";
import { ElevenLabsProvider, parseVoiceIds } from "./elevenlabs.js";
import { silentWav } from "./mock.js";

type Call = { url: string; init: RequestInit };

function fakeFetch(responses: Array<() => Response>) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new Error("unexpected fetch");
    return next();
  }) as typeof fetch;
  return { impl, calls };
}

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const signal = () => AbortSignal.timeout(5_000);

function provider(fetchImpl: typeof fetch, over: Partial<ConstructorParameters<typeof ElevenLabsProvider>[0]> = {}) {
  return new ElevenLabsProvider({
    apiKey: "test-key",
    sttModel: "scribe_v3",
    ttsModel: "eleven_v3",
    defaultVoiceId: "default-voice",
    voiceIds: { ta: "tamil-voice" },
    fetchImpl,
    ...over,
  });
}

describe("ElevenLabs STT", () => {
  it("sends scribe_v3 multipart with the key header and maps the language", async () => {
    const f = fakeFetch([json({ text: " नमस्ते ", language_code: "hin", language_probability: 0.93, audio_duration_secs: 3.2 })]);
    const t = await provider(f.impl).transcribe(Buffer.from("abc"), "audio/webm;codecs=opus", signal());
    expect(t).toMatchObject({ text: "नमस्ते", language: "hi", rawLanguage: "hin", languageProbability: 0.93, durationSec: 3.2 });

    const { url, init } = f.calls[0]!;
    expect(url).toBe("https://api.elevenlabs.io/v1/speech-to-text"); // no ZRM by default
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("test-key");
    const form = init.body as FormData;
    expect(form.get("model_id")).toBe("scribe_v3");
    expect(form.get("file")).toBeInstanceOf(Blob);
    expect(form.get("language_code")).toBeNull(); // auto-detect
  });

  it("accepts ISO 639-1 codes too and leaves unknown languages unmapped", async () => {
    const f = fakeFetch([json({ text: "hi", language_code: "ta" }), json({ text: "hola", language_code: "spa" })]);
    const p = provider(f.impl);
    expect((await p.transcribe(Buffer.from("a"), "audio/webm", signal())).language).toBe("ta");
    const es = await p.transcribe(Buffer.from("a"), "audio/webm", signal());
    expect(es.language).toBeNull();
    expect(es.rawLanguage).toBe("spa");
  });

  it("maps 401 to key_not_set and other errors to provider_failed", async () => {
    const f = fakeFetch([json({ detail: "bad key" }, 401), json({ detail: "boom" }, 500)]);
    const p = provider(f.impl);
    await expect(p.transcribe(Buffer.from("a"), "audio/wav", signal())).rejects.toMatchObject({ code: "key_not_set" });
    await expect(p.transcribe(Buffer.from("a"), "audio/wav", signal())).rejects.toMatchObject({ code: "provider_failed", status: 500 });
  });

  it("sends enable_logging=false only in Zero Retention Mode", async () => {
    const f = fakeFetch([json({ text: "x", language_code: "hi" })]);
    await provider(f.impl, { zeroRetention: true }).transcribe(Buffer.from("a"), "audio/wav", signal());
    expect(f.calls[0]!.url).toBe("https://api.elevenlabs.io/v1/speech-to-text?enable_logging=false");
  });

  it("reports a plan/permission refusal as provider_failed with ElevenLabs' message, not as a bad key", async () => {
    const zrm = { detail: { type: "authorization_error", code: "forbidden", status: "not_allowed", message: "Only users from the enterprise or trial tier can use ZRM mode." } };
    const perm = { detail: { type: "authentication_error", code: "unauthorized", status: "missing_permissions", message: "The API key you used is missing the permission speech_to_text to execute this operation." } };
    const bad = { detail: { status: "invalid_api_key", message: "Invalid API key" } };
    const f = fakeFetch([json(zrm, 403), json(perm, 401), json(bad, 401)]);
    const p = provider(f.impl);
    await expect(p.transcribe(Buffer.from("a"), "audio/wav", signal())).rejects.toMatchObject({ code: "provider_failed", status: 403, message: expect.stringContaining("ZRM mode") });
    await expect(p.transcribe(Buffer.from("a"), "audio/wav", signal())).rejects.toMatchObject({ code: "provider_failed", status: 401, message: expect.stringContaining("missing the permission") });
    await expect(p.transcribe(Buffer.from("a"), "audio/wav", signal())).rejects.toMatchObject({ code: "key_not_set" });
  });

  it("throws key_not_set without calling the API when no key", async () => {
    const f = fakeFetch([]);
    await expect(provider(f.impl, { apiKey: undefined }).transcribe(Buffer.from("a"), "audio/webm", signal())).rejects.toBeInstanceOf(VoiceError);
    expect(f.calls).toHaveLength(0);
  });

  it("retries once as 16 kHz WAV when the format is rejected (needs ffmpeg)", async (ctx) => {
    if (!(await hasFfmpeg())) ctx.skip();
    const f = fakeFetch([json({ detail: "unsupported format" }, 422), json({ text: "ok", language_code: "eng" })]);
    const t = await provider(f.impl).transcribe(Buffer.from(silentWav(0.5, 44_100)), "audio/webm", signal());
    expect(t.text).toBe("ok");
    expect(f.calls).toHaveLength(2);
    const file = (f.calls[1]!.init.body as FormData).get("file") as Blob;
    expect(file.type).toBe("audio/wav");
  });
});

describe("ElevenLabs TTS", () => {
  const audio = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg" } });

  it("streams eleven_v3 with language_code, per-language voice and speed only when changed", async () => {
    const f = fakeFetch([audio, audio]);
    const p = provider(f.impl);
    const out = await p.speak("வணக்கம்", "ta", {}, signal());
    expect(out.contentType).toBe("audio/mpeg");
    expect(f.calls[0]!.url).toBe("https://api.elevenlabs.io/v1/text-to-speech/tamil-voice/stream?output_format=mp3_44100_128");
    expect(JSON.parse(String(f.calls[0]!.init.body))).toEqual({ text: "வணக்கம்", model_id: "eleven_v3", language_code: "ta" });

    await p.speak("नमस्ते", "hi", { speed: 0.8 }, signal());
    expect(f.calls[1]!.url).toContain("/text-to-speech/default-voice/stream");
    expect(JSON.parse(String(f.calls[1]!.init.body)).voice_settings).toEqual({ speed: 0.8 });
  });

  it("respects the per-model language map (multilingual_v2: no Bengali, no language_code)", async () => {
    const f = fakeFetch([audio]);
    const p = provider(f.impl, { ttsModel: "eleven_multilingual_v2" });
    expect(p.supportsTts("bn")).toBe(false);
    await expect(p.speak("x", "bn", {}, signal())).rejects.toMatchObject({ code: "unsupported_language" });
    await p.speak("hello", "en", {}, signal());
    expect(JSON.parse(String(f.calls[0]!.init.body)).language_code).toBeUndefined();
  });

  it("supports all 13 languages on eleven_v3", () => {
    const p = provider(fakeFetch([]).impl);
    for (const c of ["en", "hi", "bn", "ta", "te", "mr", "gu", "kn", "ml", "pa", "or", "ur", "as"] as const) expect(p.supportsTts(c)).toBe(true);
  });
});

describe("parseVoiceIds", () => {
  it("parses lang:voice pairs and ignores junk", () => {
    expect(parseVoiceIds("hi:abc, ta:def,xx:zzz,bad,")).toEqual({ hi: "abc", ta: "def" });
    expect(parseVoiceIds(undefined)).toEqual({});
  });
});
