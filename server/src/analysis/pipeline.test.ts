import { describe, expect, it } from "vitest";
import { MockDecisionProvider } from "../llm/decision/mock.js";
import type { DecisionProvider, JudgeQuestions, RawJudgement } from "../llm/decision/types.js";
import { CONTENT } from "../scams/content.js";
import { MOCK_TRANSCRIPT } from "../voice/providers/mock.js";
import { MockThinker } from "./mockThinker.js";
import { type CheckInput, runCheck } from "./pipeline.js";

const OTP_STORY = "Someone called saying my KYC is pending and asked for the OTP or my account will be blocked today.";
const input = (text: string, over: Partial<CheckInput> = {}): CheckInput => ({
  transcript: { text, language: "en", provider: "mock", latencyMs: 300 },
  uiLang: "en",
  ...over,
});
const judges = () => [new MockDecisionProvider("judge-a"), new MockDecisionProvider("judge-b")];
const deps = (over: Partial<Parameters<typeof runCheck>[1]> = {}) => ({ thinker: new MockThinker(), judges: judges(), threshold: 0.85, ...over });

class SpyJudge extends MockDecisionProvider {
  seen: string[] = [];
  override async judge(text: string, q: JudgeQuestions): Promise<RawJudgement> {
    this.seen.push(text);
    return super.judge(text, q);
  }
}

describe("runCheck routes", () => {
  it("fast path: agreed OTP scam → Haiku writes the reply, Opus is not called", async () => {
    const thinker = new MockThinker();
    const r = await runCheck(input(OTP_STORY), deps({ thinker }));
    expect(r).toMatchObject({ status: "ok", verdict: "scam", scamType: "otp_kyc", caution: null });
    expect(r.trace).toMatchObject({ route: "fast", agreement: true, reasons: [], writer: { action: "use" } });
    expect(thinker.calls).toEqual({ understand: 1, write: 1, escalate: 0, translateCard: 0 });
    expect(r.reply.card.steps.join(" ")).toContain("1930");
    expect(r.trace.stages.map((s) => s.stage)).toEqual(["transcribe", "understand", "judges", "writer"]);
  });

  it("high-stakes digital arrest (mock Hindi story) → Opus", async () => {
    const thinker = new MockThinker();
    const r = await runCheck(input(MOCK_TRANSCRIPT.text, { transcript: { text: MOCK_TRANSCRIPT.text, language: "hi", provider: "mock" } }), deps({ thinker }));
    expect(r.trace.route).toBe("opus");
    expect(r.trace.reasons).toContain("high_stakes_type");
    expect(thinker.calls.escalate).toBe(1);
    expect(r.reply.spoken.lang).toBe("hi");
    expect(r.reply.card.lang).toBe("en");
  });

  it("judges disagree → straight to Opus, writer never called (D-24)", async () => {
    const thinker = new MockThinker();
    const r = await runCheck(input(OTP_STORY), deps({ thinker, judges: [new MockDecisionProvider("a"), new MockDecisionProvider("b", { verdict: "likely_safe", scamType: "other" })] }));
    expect(r.trace.route).toBe("opus");
    expect(r.trace.reasons).toContain("verdict_disagreement");
    expect(thinker.calls.write).toBe(0);
  });

  it("writer raises a verdict concern → Opus decides", async () => {
    const thinker = new MockThinker({ writer: { verdictConcern: true, concernReason: "genuine bank alert" } });
    const r = await runCheck(input(OTP_STORY), deps({ thinker }));
    expect(r.trace.route).toBe("opus");
    expect(r.trace.reasons).toContain("writer_concern");
    expect(thinker.calls.escalate).toBe(1);
  });

  it("writer changes the locked verdict → pre-written reply, verdict stays SCAM", async () => {
    const r = await runCheck(input(OTP_STORY), deps({ thinker: new MockThinker({ writer: { verdict: "likely_safe" } }) }));
    expect(r.verdict).toBe("scam");
    expect(r.reply.source).toBe("fallback");
    expect(r.trace.writer).toMatchObject({ action: "fallback", problems: ["verdict_changed"] });
  });

  it("money already sent → Opus even for an agreed ordinary scam", async () => {
    const r = await runCheck(input(`${OTP_STORY} I already paid 5000 rupees.`), deps());
    expect(r.trace.reasons).toContain("money_already_sent");
    expect(r.trace.route).toBe("opus");
  });

  it("vague story → Opus asks a follow-up question", async () => {
    const r = await runCheck(input("someone called me today"), deps());
    expect(r.verdict).toBe("unclear");
    expect(r.followUpQuestion).toBeTruthy();
  });
});

describe("runCheck degraded modes", () => {
  it("no keys at all → labelled basic check that never says safe", async () => {
    const off: DecisionProvider[] = judges().map((j) => Object.assign(Object.create(Object.getPrototypeOf(j)), j, { configured: false }));
    const r = await runCheck(input("My friend called about dinner plans tomorrow."), { thinker: null, judges: off, threshold: 0.85 });
    expect(r).toMatchObject({ verdict: "unclear", caution: "basic_check" });
    expect(r.trace.route).toBe("basic");
    const scam = await runCheck(input("He said CBI will arrest me, stay on video call"), { thinker: null, judges: off, threshold: 0.85 });
    expect(scam).toMatchObject({ verdict: "likely_scam", scamType: "digital_arrest", caution: "basic_check" });
  });

  it("no Anthropic key but judges agree → pre-written reply, judges read the original text", async () => {
    const spy = new SpyJudge("a");
    const r = await runCheck(input(OTP_STORY), { thinker: null, judges: [spy, new MockDecisionProvider("b")], threshold: 0.85 });
    expect(r).toMatchObject({ verdict: "scam", caution: "no_ai_writer" });
    expect(r.reply.source).toBe("fallback");
    expect(spy.seen[0]).toBe(OTP_STORY);
  });

  it("Opus down: uses the judges' agreed non-safe answer with a caution", async () => {
    const r = await runCheck(
      input(OTP_STORY),
      deps({ thinker: new MockThinker({ escalate: new Error("overloaded") }), judges: [new MockDecisionProvider("a", { verdict: "likely_scam", scamType: "otp_kyc" }), new MockDecisionProvider("b", { verdict: "likely_scam", scamType: "otp_kyc" })] }),
    );
    expect(r).toMatchObject({ verdict: "likely_scam", scamType: "otp_kyc", caution: "opus_unavailable" });
  });

  it("Opus down and judges say safe → basic check, never 'safe'", async () => {
    const safe = { verdict: "likely_safe" as const, scamType: "other" as const };
    const r = await runCheck(input("The bank sent a genuine alert, never share your OTP"), deps({ thinker: new MockThinker({ escalate: new Error("down") }), judges: [new MockDecisionProvider("a", safe), new MockDecisionProvider("b", safe)] }));
    expect(r.verdict).not.toBe("likely_safe");
    expect(r.caution).toBe("opus_unavailable");
  });

  it("no story (noise) → no judges, no Opus", async () => {
    const thinker = new MockThinker();
    const r = await runCheck(input("uh"), deps({ thinker }));
    expect(r.status).toBe("no_story");
    expect(thinker.calls.escalate).toBe(0);
    expect(r.trace.judges).toEqual([]);
  });
});

describe("runCheck privacy and trace", () => {
  it("judges never see phone, OTP, Aadhaar or UPI ID", async () => {
    const spy = new SpyJudge("a");
    await runCheck(input("He called from 98765 43210, asked OTP 482913, my Aadhaar 2345 6789 0123 and to pay ramesh@ybl"), deps({ judges: [spy, new MockDecisionProvider("b")] }));
    expect(spy.seen[0]).not.toMatch(/98765|482913|2345 6789|ramesh@ybl/);
    expect(spy.seen[0]).toContain("[PHONE]");
  });

  it("screenshot text is read by Haiku, then redacted, and added to the story", async () => {
    const r = await runCheck(input(OTP_STORY, { screenshot: { data: Buffer.from("png"), mediaType: "image/png" } }), deps());
    expect(r.transcript.screenshotText).toContain("KYC");
    expect(r.transcript.native).toContain("[Screenshot]");
    expect(r.transcript.english).toContain("Screenshot:");
  });

  it("reports latency, cost and the decision path", async () => {
    const r = await runCheck(input(OTP_STORY), deps());
    expect(r.trace.judges).toHaveLength(2);
    expect(r.trace.judges[0]).toMatchObject({ ok: true, verdict: "scam", scamType: "otp_kyc" });
    expect(r.trace.totalLatencyMs).toBeGreaterThanOrEqual(300);
    expect(r.trace.costInr).toBe(0); // mocks are free
    expect(r.reply.card.verdictLine).toBe(CONTENT.en.verdicts.scam);
  });
});
