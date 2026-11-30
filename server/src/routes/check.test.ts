import { memoryStores } from "../testing/memory.js";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { MockThinker } from "../analysis/mockThinker.js";
import type { CheckResult } from "../analysis/pipeline.js";
import { createApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { MockDecisionProvider } from "../llm/decision/mock.js";
import { MockVoiceProvider } from "../voice/providers/mock.js";
import { VoiceRouter } from "../voice/router.js";

const env = loadEnv({ MOCK_PROVIDERS: "true", RATE_LIMIT_ANON_PER_DAY: "0" }) // limits are tested in auth.test.ts;
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

function app() {
  const logged: CheckResult[] = [];
  const a = createApp(env, { ...memoryStores(),
    voice: new VoiceRouter({ providers: [new MockVoiceProvider()] }),
    pipeline: { thinker: new MockThinker(), judges: [new MockDecisionProvider("a"), new MockDecisionProvider("b")], threshold: 0.85 },
    onCheck: (r) => logged.push(r),
  });
  return { a, logged };
}

describe("POST /api/check", () => {
  it("one request: audio → transcript → verdict, reply and trace (Hindi story → Opus)", async () => {
    const { a, logged } = app();
    const res = await request(a).post("/api/check").field("uiLang", "en").attach("audio", Buffer.alloc(8000, 1), { filename: "a.webm", contentType: "audio/webm" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok", scamType: "digital_arrest", transcript: { language: "hi" } });
    expect(res.body.trace.route).toBe("opus");
    expect(res.body.reply.spoken.lang).toBe("hi");
    expect(logged).toHaveLength(1);
  });

  it("accepts browser-fallback text and a screenshot with it", async () => {
    const { a } = app();
    const res = await request(a)
      .post("/api/check")
      .field("uiLang", "ta")
      .field("text", "They asked for the OTP or my account will be blocked")
      .attach("image", png, { filename: "s.png", contentType: "image/png" });
    expect(res.status).toBe(200);
    expect(res.body.reply.card.lang).toBe("ta");
    expect(res.body.transcript.screenshotText).toContain("KYC");
  });

  it("adds the earlier story when answering a follow-up question", async () => {
    const { a } = app();
    const res = await request(a).post("/api/check").field("context", "someone called me today").field("text", "they asked me to share the OTP from my bank");
    expect(res.status).toBe(200);
    expect(res.body.transcript.native).toBe("someone called me today\nthey asked me to share the OTP from my bank");
  });

  it("silence: 'not heard' and no AI call", async () => {
    const { a, logged } = app();
    const res = await request(a).post("/api/check").attach("audio", Buffer.alloc(500, 1), { filename: "a.webm", contentType: "audio/webm" });
    expect(res.body.status).toBe("not_heard");
    expect(logged).toHaveLength(0);
  });

  it("rejects a screenshot without speech (D-37), no input, bad types and fake images", async () => {
    const { a } = app();
    const shotOnly = await request(a).post("/api/check").attach("image", png, { filename: "s.png", contentType: "image/png" });
    expect(shotOnly.status).toBe(400);
    expect(shotOnly.body.error).toBe("voice_required");
    expect((await request(a).post("/api/check").field("uiLang", "en")).body.error).toBe("no_input");
    const fake = await request(a).post("/api/check").field("text", "they asked for my OTP").attach("image", Buffer.from("not really a png"), { filename: "s.png", contentType: "image/png" });
    expect(fake.status).toBe(415);
    expect((await request(a).post("/api/check").field("text", "hi there friend").field("uiLang", "fr")).status).toBe(400);
  });

  it("tells the browser to fall back when there's no voice key", async () => {
    const a = createApp(env, { ...memoryStores(),
      voice: new VoiceRouter({ providers: [Object.assign(new MockVoiceProvider(), { configured: false })] }),
      onCheck: () => {},
    });
    const res = await request(a).post("/api/check").attach("audio", Buffer.alloc(8000, 1), { filename: "a.webm", contentType: "audio/webm" });
    expect(res.status).toBe(503);
    expect(res.body.fallback).toBe("browser");
  });
});
