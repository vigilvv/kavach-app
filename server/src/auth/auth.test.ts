import request from "supertest";
import { describe, expect, it } from "vitest";
import { MockThinker } from "../analysis/mockThinker.js";
import { createApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { istDayWindow } from "../limits/rateLimit.js";
import { MockDecisionProvider } from "../llm/decision/mock.js";
import { memoryStores } from "../testing/memory.js";
import { MockVoiceProvider } from "../voice/providers/mock.js";
import { VoiceRouter } from "../voice/router.js";
import { hashPassword, Sessions, verifyPassword } from "./session.js";
import { MemoryUserStore, seedFullAccessUser } from "./users.js";

function setup(envOver: Record<string, string> = {}) {
  const env = loadEnv({ MOCK_PROVIDERS: "true", ...envOver });
  const stores = memoryStores();
  const app = createApp(env, {
    ...stores,
    voice: new VoiceRouter({ providers: [new MockVoiceProvider()] }),
    pipeline: { thinker: new MockThinker(), judges: [new MockDecisionProvider("a"), new MockDecisionProvider("b")], threshold: 0.85 },
  });
  return { app, stores, agent: request.agent(app) };
}

const audio = Buffer.alloc(8000, 1);
const check = (a: ReturnType<typeof request.agent> | ReturnType<typeof request>) =>
  a.post("/api/check").field("uiLang", "en").attach("audio", audio, { filename: "a.webm", contentType: "audio/webm" });
const cookieOf = (res: request.Response) => ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("kavach_session=")) ?? "";

describe("passwords and sessions", () => {
  it("bcrypt hashes verify, and wrong passwords don't", async () => {
    const h = await hashPassword("some-pass-1");
    expect(h).toMatch(/^\$2[aby]\$10\$/);
    expect(await verifyPassword("some-pass-1", h)).toBe(true);
    expect(await verifyPassword("kavach@2026", h)).toBe(false);
  });

  it("rejects tokens signed with another secret or tampered with", () => {
    const a = new Sessions("secret-a-0123456789");
    const t = a.sign({ id: 1, username: "asha", isDemo: false });
    expect(a.verify(t)).toEqual({ id: 1, username: "asha", isDemo: false });
    expect(new Sessions("secret-b-0123456789").verify(t)).toBeNull();
    expect(a.verify(`${t.slice(0, -2)}xx`)).toBeNull();
  });

  it("seeds the full-access account and keeps its password in sync with env", async () => {
    const users = new MemoryUserStore();
    await seedFullAccessUser(users, "Owner", "first-pass-1");
    const row = (await users.find("owner"))!;
    expect(row).toMatchObject({ username: "owner", isDemo: true });
    await seedFullAccessUser(users, "owner", "NewPass@2027");
    expect(await verifyPassword("NewPass@2027", (await users.find("owner"))!.passwordHash)).toBe(true);
    expect(users.rows).toHaveLength(1);
  });
});

describe("auth routes", () => {
  it("register sets an httpOnly SameSite=Lax 7-day cookie and logs the user in", async () => {
    const { agent } = setup();
    const res = await agent.post("/api/auth/register").send({ username: "Asha_K", password: "safe-pass-1" });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ username: "asha_k", isDemo: false });
    const c = cookieOf(res);
    expect(c).toMatch(/HttpOnly/);
    expect(c).toMatch(/SameSite=Lax/);
    expect(c).toMatch(/Path=\//);
    expect(c).toMatch(/Max-Age=604800/);
    expect(c).not.toMatch(/Secure/); // plain http in tests
    expect((await agent.get("/api/auth/me")).body.user).toMatchObject({ username: "asha_k" });
  });

  it("marks the cookie Secure behind HTTPS (X-Forwarded-Proto)", async () => {
    const { app } = setup();
    const res = await request(app).post("/api/auth/register").set("X-Forwarded-Proto", "https").send({ username: "ravi", password: "safe-pass-1" });
    expect(cookieOf(res)).toMatch(/Secure/);
  });

  it("validates input and refuses taken usernames (case-insensitive)", async () => {
    const { app } = setup();
    await request(app).post("/api/auth/register").send({ username: "meena", password: "safe-pass-1" });
    expect((await request(app).post("/api/auth/register").send({ username: "MEENA", password: "other-pass-1" })).status).toBe(409);
    const bad = await request(app).post("/api/auth/register").send({ username: "a b", password: "short" });
    expect(bad.status).toBe(400);
    expect(bad.body.fields.sort()).toEqual(["password", "username"]);
  });

  it("login: wrong password and unknown user get the same 401; right password logs in; logout clears the cookie", async () => {
    const { app, stores, agent } = setup();
    await seedFullAccessUser(stores.users, "owner", "right-pass-1");
    const wrong = await request(app).post("/api/auth/login").send({ username: "owner", password: "wrong-pass" });
    const unknown = await request(app).post("/api/auth/login").send({ username: "nobody", password: "wrong-pass" });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
    expect(cookieOf(wrong)).toBe("");

    const ok = await agent.post("/api/auth/login").send({ username: "OWNER", password: "right-pass-1" });
    expect(ok.status).toBe(200);
    expect(ok.body.user).toMatchObject({ username: "owner", isDemo: true });
    const out = await agent.post("/api/auth/logout");
    expect(cookieOf(out)).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await agent.get("/api/auth/me")).body.user).toBeNull();
  });

  it("ignores a forged session cookie", async () => {
    const { app } = setup();
    const forged = new Sessions("attacker-secret-123456").sign({ id: 1, username: "owner", isDemo: true });
    expect((await request(app).get("/api/auth/me").set("Cookie", `kavach_session=${forged}`)).body.user).toBeNull();
  });
});

describe("history (My checks)", () => {
  it("requires login", async () => {
    const { app } = setup();
    expect((await request(app).get("/api/checks")).status).toBe(401);
    expect((await request(app).delete("/api/checks/1")).status).toBe(401);
  });

  it("keeps the redacted story and card only for logged-in users; delete removes it; others can't delete", async () => {
    const { app, stores, agent } = setup();
    await check(request(app)); // anonymous
    expect(stores.checkLog.logged).toHaveLength(1);
    expect(stores.checkLog.rows).toHaveLength(0);

    await agent.post("/api/auth/register").send({ username: "asha", password: "safe-pass-1" });
    expect((await check(agent)).status).toBe(200);
    const list = (await agent.get("/api/checks")).body.items;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ verdict: "scam", scamType: "digital_arrest", saidLang: "hi" });
    expect(list[0].card.steps.join(" ")).toContain("1930");

    const other = request.agent(app);
    await other.post("/api/auth/register").send({ username: "ravi", password: "safe-pass-1" });
    expect((await other.delete(`/api/checks/${list[0].id}`)).status).toBe(404);
    expect((await agent.delete(`/api/checks/${list[0].id}`)).status).toBe(200);
    expect((await agent.get("/api/checks")).body.items).toHaveLength(0);
  });
});

describe("rate limits", () => {
  it("anonymous checks stop at the per-IP daily limit with a 429 and reset time", async () => {
    const { app } = setup({ RATE_LIMIT_ANON_PER_DAY: "2" });
    expect((await check(request(app))).status).toBe(200);
    expect((await check(request(app))).status).toBe(200);
    const third = await check(request(app));
    expect(third.status).toBe(429);
    expect(third.body).toMatchObject({ error: "rate_limited", bucket: "check", limit: 2, loggedIn: false, resetAt: istDayWindow().end.toISOString() });
    expect(Number(third.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("logged-in users get their own, larger allowance", async () => {
    const { app, agent } = setup({ RATE_LIMIT_ANON_PER_DAY: "1", RATE_LIMIT_USER_PER_DAY: "3" });
    await check(request(app));
    expect((await check(request(app))).status).toBe(429);
    await agent.post("/api/auth/register").send({ username: "asha", password: "safe-pass-1" });
    for (let i = 0; i < 3; i++) expect((await check(agent)).status).toBe(200);
    expect((await check(agent)).body).toMatchObject({ error: "rate_limited", loggedIn: true });
  });

  it("0 turns a limit off", async () => {
    const { app } = setup({ RATE_LIMIT_ANON_PER_DAY: "0" });
    for (let i = 0; i < 4; i++) expect((await check(request(app))).status).toBe(200);
  });

  it("limits login attempts per IP per hour", async () => {
    const { app } = setup({ RATE_LIMIT_AUTH_PER_HOUR: "3" });
    for (let i = 0; i < 3; i++) expect((await request(app).post("/api/auth/login").send({ username: "nobody", password: "nope-nope" })).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ username: "nobody", password: "nope-nope" })).status).toBe(429);
  });

  it("speech: the check result carries a token that /api/speak accepts; speak has its own daily limit", async () => {
    const { app } = setup({ RATE_LIMIT_SPEAK_PER_DAY: "2" });
    const res = await check(request(app));
    const { text, lang } = res.body.reply.spoken;
    expect(res.body.speakToken).toMatch(/^\d+\./);
    const speak = () => request(app).post("/api/speak").send({ text, lang, token: res.body.speakToken });
    expect((await speak()).status).toBe(200);
    expect((await speak()).status).toBe(200);
    expect((await speak()).status).toBe(429);
  });

  it("TRUST_CF_CONNECTING_IP: visitors behind the tunnel get separate counters; off by default", async () => {
    const on = setup({ RATE_LIMIT_ANON_PER_DAY: "1", TRUST_CF_CONNECTING_IP: "true" }).app;
    const via = (app: typeof on, ip: string) => check(request(app)).set("X-Forwarded-For", "172.18.0.5").set("CF-Connecting-IP", ip);
    expect((await via(on, "198.51.100.1")).status).toBe(200);
    expect((await via(on, "198.51.100.1")).status).toBe(429);
    expect((await via(on, "2001:db8::7")).status).toBe(200); // another visitor, same cloudflared hop
    // Off (judges' local run): the header is ignored, so it can't be used to dodge the limit.
    const off = setup({ RATE_LIMIT_ANON_PER_DAY: "1" }).app;
    expect((await via(off, "198.51.100.1")).status).toBe(200);
    expect((await via(off, "198.51.100.2")).status).toBe(429);
  });

  it("India day window starts at midnight IST", () => {
    const { start, end } = istDayWindow(new Date("2026-11-28T20:00:00Z")); // 01:30 IST on the 29th
    expect(start.toISOString()).toBe("2026-11-28T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-11-29T18:30:00.000Z");
  });
});

describe("cross-site request guard", () => {
  it("blocks POSTs from other sites, allows same-origin, header-less and configured origins", async () => {
    const { app } = setup({ ALLOWED_ORIGINS: "https://kavach.example" });
    const login = () => request(app).post("/api/auth/login").send({ username: "nobody", password: "nope-nope" });
    expect((await login().set("Origin", "https://evil.example")).status).toBe(403);
    expect((await login().set("Sec-Fetch-Site", "cross-site")).status).toBe(403);
    expect((await login().set("Origin", "null")).status).toBe(403);
    expect((await login().set("Origin", "https://kavach.example")).status).toBe(401);
    expect((await login()).status).toBe(401); // curl-style: no Origin header
    const host = "127.0.0.1:5555";
    expect((await login().set("Host", host).set("Origin", `http://${host}`)).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Origin", "https://evil.example")).status).toBe(200); // reads are fine
  });
});
