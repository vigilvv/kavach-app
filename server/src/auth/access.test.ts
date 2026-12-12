import request from "supertest";
import { describe, expect, it } from "vitest";
import { MockThinker } from "../analysis/mockThinker.js";
import { createApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { MockDecisionProvider } from "../llm/decision/mock.js";
import { memoryStores } from "../testing/memory.js";
import { MockVoiceProvider } from "../voice/providers/mock.js";
import { VoiceRouter } from "../voice/router.js";
import { basicEnv, hasFullAccess } from "./access.js";
import { seedFullAccessUser } from "./users.js";

const keys = {
  ANTHROPIC_API_KEY: "sk-ant-secret",
  ELEVENLABS_API_KEY: "el-secret",
  CLOUDFLARE_ACCOUNT_ID: "acct",
  CLOUDFLARE_API_TOKEN: "cf-secret",
  OPENAI_API_KEY: "oa-secret",
};
const guarded = { ...keys, FULL_ACCESS_REQUIRES_LOGIN: "true", FULL_ACCESS_USERNAME: "Owner", FULL_ACCESS_PASSWORD: "owner-pass-1", RATE_LIMIT_ANON_PER_DAY: "0", RATE_LIMIT_USER_PER_DAY: "0" };
const story = "Someone from the CBI says a parcel in my name had drugs and I must pay now or be arrested";

/** The "full" providers are mocks that count calls, standing in for the real paid ones. */
async function setup(envOver: Record<string, string> = guarded) {
  const env = loadEnv(envOver);
  const stores = memoryStores();
  const thinker = new MockThinker();
  const voice = new VoiceRouter({ providers: [new MockVoiceProvider()] });
  const app = createApp(env, { ...stores, voice, pipeline: { thinker, judges: [new MockDecisionProvider("a"), new MockDecisionProvider("b")], threshold: 0.85 } });
  if (env.FULL_ACCESS_USERNAME && env.FULL_ACCESS_PASSWORD) await seedFullAccessUser(stores.users, env.FULL_ACCESS_USERNAME, env.FULL_ACCESS_PASSWORD);
  return { app, stores, thinker };
}
const textCheck = (a: ReturnType<typeof request.agent> | ReturnType<typeof request>) => a.post("/api/check").field("uiLang", "en").field("text", story);
const audioCheck = (a: ReturnType<typeof request>) =>
  a.post("/api/check").field("uiLang", "en").attach("audio", Buffer.alloc(8000, 1), { filename: "a.webm", contentType: "audio/webm" });

describe("hasFullAccess / basicEnv", () => {
  it("lets everyone through when the guard is off (default)", () => {
    expect(hasFullAccess(loadEnv({}), undefined)).toBe(true);
  });

  it("with the guard on, only the env-seeded account counts", () => {
    const env = loadEnv(guarded);
    expect(hasFullAccess(env, undefined)).toBe(false);
    expect(hasFullAccess(env, { id: 1, username: "owner", isDemo: true })).toBe(true);
    expect(hasFullAccess(env, { id: 2, username: "owner", isDemo: false })).toBe(false); // same name, not env-managed
    expect(hasFullAccess(env, { id: 3, username: "judge", isDemo: true })).toBe(false); // the old public judge account
    expect(hasFullAccess(loadEnv({ FULL_ACCESS_REQUIRES_LOGIN: "true" }), { id: 1, username: "owner", isDemo: true })).toBe(false);
  });

  it("strips every provider key and mock mode", () => {
    const b = basicEnv(loadEnv({ ...keys, MOCK_PROVIDERS: "true" }));
    expect([b.ANTHROPIC_API_KEY, b.ELEVENLABS_API_KEY, b.CLOUDFLARE_ACCOUNT_ID, b.CLOUDFLARE_API_TOKEN, b.OPENAI_API_KEY]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(b.MOCK_PROVIDERS).toBe(false);
  });
});

describe("live demo guard (FULL_ACCESS_REQUIRES_LOGIN)", () => {
  it("anonymous visitors see demo mode and get only the basic check, with no provider calls", async () => {
    const { app, thinker } = await setup();
    const s = await request(app).get("/api/status");
    expect(s.body).toMatchObject({ locked: true, demoMode: true, voice: { ready: false, elevenlabs: "key not set" }, llm: { ready: false } });
    expect(JSON.stringify(s.body)).not.toContain("secret");

    const res = await textCheck(request(app));
    expect(res.status).toBe(200);
    expect(res.body.trace.route).toBe("basic");
    expect(res.body.verdict).not.toMatch(/safe/);
    expect(thinker.calls.understand + thinker.calls.write + thinker.calls.escalate).toBe(0);

    // Server-side, not just hidden in the UI: speech and audio checks refuse with the browser fallback.
    expect((await audioCheck(request(app))).body).toMatchObject({ error: "key not set", fallback: "browser" });
    expect((await request(app).post("/api/speak").send({ text: "hello", lang: "en" })).status).toBe(403); // no speech token
    expect((await request(app).post("/api/transcribe").attach("audio", Buffer.alloc(8000, 1), { filename: "a.webm", contentType: "audio/webm" })).body).toMatchObject({ fallback: "browser" });
  });

  it("a normal registered account is treated like an anonymous visitor", async () => {
    const { app, thinker } = await setup();
    const agent = request.agent(app);
    expect((await agent.post("/api/auth/register").send({ username: "stranger", password: "some-pass-1" })).status).toBe(201);
    expect((await agent.get("/api/status")).body).toMatchObject({ locked: true, demoMode: true });
    expect((await textCheck(agent)).body.trace.route).toBe("basic");
    expect(thinker.calls.understand + thinker.calls.write + thinker.calls.escalate).toBe(0);
  });

  it("the full-access login gets the real providers, and loses them on logout", async () => {
    const { app, thinker } = await setup();
    const agent = request.agent(app);
    expect((await agent.post("/api/auth/login").send({ username: "owner", password: "owner-pass-1" })).status).toBe(200);
    expect((await agent.get("/api/status")).body).toMatchObject({ locked: false, demoMode: false, voice: { ready: true }, llm: { ready: true } });
    const res = await textCheck(agent);
    expect(res.status).toBe(200);
    expect(res.body.trace.route).not.toBe("basic");
    expect(thinker.calls.understand + thinker.calls.write + thinker.calls.escalate).toBeGreaterThan(0);

    await agent.post("/api/auth/logout");
    expect((await agent.get("/api/status")).body).toMatchObject({ locked: true, demoMode: true });
  });

  it("is off by default: everyone gets the configured providers", async () => {
    const { app } = await setup({ ...keys, RATE_LIMIT_ANON_PER_DAY: "0" });
    expect((await request(app).get("/api/status")).body).toMatchObject({ locked: false, demoMode: false });
    expect((await textCheck(request(app))).body.trace.route).not.toBe("basic");
  });
});
