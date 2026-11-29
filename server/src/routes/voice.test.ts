import { SpeechTokens } from "../auth/session.js";
import { memoryStores } from "../testing/memory.js";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { MockVoiceProvider } from "../voice/providers/mock.js";
import { VoiceRouter } from "../voice/router.js";
import type { VoiceProvider } from "../voice/types.js";
import { MAX_AUDIO_BYTES } from "./voice.js";

const env = loadEnv({ MOCK_PROVIDERS: "true" });
const mockApp = () => createApp(env, { ...memoryStores(), voice: new VoiceRouter({ providers: [new MockVoiceProvider()] }) });
const noKeyApp = () =>
  createApp(env, { ...memoryStores(), voice: new VoiceRouter({ providers: [{ ...new MockVoiceProvider(), name: "elevenlabs", configured: false } as unknown as VoiceProvider] }) });

describe("POST /api/transcribe", () => {
  it("returns the transcript, language and provider", async () => {
    const res = await request(mockApp()).post("/api/transcribe").attach("audio", Buffer.alloc(8_000, 1), { filename: "a.webm", contentType: "audio/webm" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ language: "hi", heard: true, provider: "mock" });
    expect(res.body.text).toContain("CBI");
  });

  it("flags near-silent recordings as not heard", async () => {
    const res = await request(mockApp()).post("/api/transcribe").attach("audio", Buffer.alloc(500, 1), { filename: "a.webm", contentType: "audio/webm" });
    expect(res.status).toBe(200);
    expect(res.body.heard).toBe(false);
  });

  it("accepts Safari's audio/mp4", async () => {
    const res = await request(mockApp()).post("/api/transcribe").attach("audio", Buffer.alloc(8_000, 1), { filename: "a.m4a", contentType: "audio/mp4" });
    expect(res.status).toBe(200);
  });

  it("rejects missing files and non-audio types with 415", async () => {
    expect((await request(mockApp()).post("/api/transcribe")).status).toBe(415);
    const res = await request(mockApp()).post("/api/transcribe").attach("audio", Buffer.from("hi"), { filename: "x.txt", contentType: "text/plain" });
    expect(res.status).toBe(415);
  });

  it("rejects oversized audio with 413", async () => {
    const res = await request(mockApp()).post("/api/transcribe").attach("audio", Buffer.alloc(MAX_AUDIO_BYTES + 1), { filename: "a.webm", contentType: "audio/webm" });
    expect(res.status).toBe(413);
  });

  it("tells the browser to fall back when no key is set", async () => {
    const res = await request(noKeyApp()).post("/api/transcribe").attach("audio", Buffer.alloc(8_000, 1), { filename: "a.webm", contentType: "audio/webm" });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "key not set", fallback: "browser" });
  });
});

describe("POST /api/speak", () => {
  const tokens = new SpeechTokens(memoryStores().secret);

  it("streams audio with the provider header", async () => {
    const res = await request(mockApp()).post("/api/speak").send({ text: "नमस्ते", lang: "hi", speed: 0.85, token: tokens.sign("नमस्ते", "hi") }).buffer(true);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("audio/wav");
    expect(res.headers["x-voice-provider"]).toBe("mock");
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("validates text, language and speed", async () => {
    const app = mockApp();
    expect((await request(app).post("/api/speak").send({ text: "", lang: "hi" })).status).toBe(400);
    expect((await request(app).post("/api/speak").send({ text: "x", lang: "fr" })).status).toBe(400);
    expect((await request(app).post("/api/speak").send({ text: "x", lang: "hi", speed: 3 })).status).toBe(400);
    expect((await request(app).post("/api/speak").send({ text: "x".repeat(1201), lang: "hi" })).status).toBe(400);
  });

  it("only speaks text Kavach wrote: missing, wrong-text, wrong-language and expired tokens are refused (D-35)", async () => {
    const app = mockApp();
    for (const body of [
      { text: "free TTS please", lang: "en" },
      { text: "free TTS please", lang: "en", token: tokens.sign("Kavach's reply", "en") },
      { text: "Kavach's reply", lang: "hi", token: tokens.sign("Kavach's reply", "en") },
      { text: "Kavach's reply", lang: "en", token: tokens.sign("Kavach's reply", "en", Date.now() - 2 * 3_600_000) },
      { text: "Kavach's reply", lang: "en", token: "garbage" },
    ]) {
      const res = await request(app).post("/api/speak").send(body);
      expect(res.status, JSON.stringify(body)).toBe(403);
      expect(res.body).toMatchObject({ error: "speak_token_invalid", fallback: "browser" });
    }
  });

  it("tells the browser to fall back when no key is set", async () => {
    const res = await request(noKeyApp()).post("/api/speak").send({ text: "hello", lang: "en", token: tokens.sign("hello", "en") });
    expect(res.status).toBe(503);
    expect(res.body.fallback).toBe("browser");
  });
});
