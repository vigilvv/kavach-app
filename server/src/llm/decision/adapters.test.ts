import { describe, expect, it } from "vitest";
import { JUDGE_QUESTIONS } from "../../analysis/decide.js";
import { CloudflareDecisionProvider } from "./cloudflare.js";
import { OpenAIDecisionProvider } from "./openai.js";

function fakeFetch(body: unknown, status = 200) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { impl, calls };
}
const signal = () => AbortSignal.timeout(2000);

describe("Cloudflare Clef-flash judge", () => {
  const answer = {
    answers: {
      verdict: { type: "choice", choice: "scam", probabilities: { scam: 0.9, likely_scam: 0.06, unclear: 0.03, likely_safe: 0.01 }, confidence: 0.86 },
      scam_type: { type: "choice", choice: "otp_kyc", probabilities: { otp_kyc: 0.8, upi_refund: 0.2 }, confidence: 0.7 },
    },
    usage: { input_tokens: 1200, output_tokens: 0 },
  };

  it("sends both questions as choice criteria and reads the answer", async () => {
    const f = fakeFetch(answer);
    const p = new CloudflareDecisionProvider("@cf/cloudflare/clef-flash", { accountId: "acc", apiToken: "tok", fetchImpl: f.impl });
    const r = await p.judge("story", JUDGE_QUESTIONS, signal());
    expect(f.calls[0]!.url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/cloudflare/clef-flash");
    expect((f.calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const body = JSON.parse(String(f.calls[0]!.init.body));
    expect(body.model).toBe("clef-flash");
    expect(body.state).toBe("story");
    expect(body.questions.verdict.type).toBe("choice");
    expect(Object.keys(body.questions.verdict.criteria)).toEqual(["scam", "likely_scam", "unclear", "likely_safe"]);
    expect(Object.keys(body.questions.scam_type.criteria)).toHaveLength(15);
    expect(r.verdictProbs.scam).toBeCloseTo(0.9);
    expect(r.scamTypeProbs.otp_kyc).toBeCloseTo(0.8);
    expect(r.scamTypeProbs.other).toBe(0); // missing options filled with 0
    expect(r.inputTokens).toBe(1200);
  });

  it("sends model \"clef\" for the 27B model and prices each model separately", () => {
    expect(new CloudflareDecisionProvider("@cf/cloudflare/clef", {}).usdPerMInput).toBe(0.24);
    expect(new CloudflareDecisionProvider("@cf/cloudflare/clef-flash", {}).usdPerMInput).toBe(0.038);
  });

  it("names the 27B model in the request body", async () => {
    const f = fakeFetch(answer);
    await new CloudflareDecisionProvider("@cf/cloudflare/clef", { accountId: "a", apiToken: "t", fetchImpl: f.impl }).judge("x", JUDGE_QUESTIONS, signal());
    expect(f.calls[0]!.url).toMatch(/\/ai\/run\/@cf\/cloudflare\/clef$/);
    expect(JSON.parse(String(f.calls[0]!.init.body)).model).toBe("clef");
  });

  it("accepts the REST { result } envelope too", async () => {
    const f = fakeFetch({ success: true, result: answer });
    const r = await new CloudflareDecisionProvider("@cf/cloudflare/clef-flash", { accountId: "a", apiToken: "t", fetchImpl: f.impl }).judge("x", JUDGE_QUESTIONS, signal());
    expect(r.verdictProbs.scam).toBeCloseTo(0.9);
  });

  it("maps auth failures and missing keys", async () => {
    await expect(new CloudflareDecisionProvider("m", { fetchImpl: fakeFetch({}).impl }).judge("x", JUDGE_QUESTIONS, signal())).rejects.toMatchObject({ code: "key_not_set" });
    await expect(new CloudflareDecisionProvider("m", { accountId: "a", apiToken: "t", fetchImpl: fakeFetch({}, 401).impl }).judge("x", JUDGE_QUESTIONS, signal())).rejects.toMatchObject({ code: "key_not_set" });
    await expect(new CloudflareDecisionProvider("m", { accountId: "a", apiToken: "t", fetchImpl: fakeFetch({ answers: {} }).impl }).judge("x", JUDGE_QUESTIONS, signal())).rejects.toMatchObject({ code: "bad_response" });
  });
});

describe("OpenAI Decisions judge", () => {
  const answer = {
    answers: [
      { type: "choice", name: "verdict", choice: "likely_scam", probabilities: [{ value: "scam", probability: 0.3 }, { value: "likely_scam", probability: 0.6 }, { value: "unclear", probability: 0.1 }], confidence: 0.4 },
      { type: "choice", name: "scam_type", choice: "job_task", probabilities: [{ value: "job_task", probability: 0.9 }, { value: "other", probability: 0.1 }], confidence: 0.8 },
    ],
    usage: { input_tokens: 1500 },
  };

  it("sends choice questions with value/description and reads probabilities arrays", async () => {
    const f = fakeFetch(answer);
    const r = await new OpenAIDecisionProvider("gpt-6-luna", { apiKey: "k", fetchImpl: f.impl }).judge("story", JUDGE_QUESTIONS, signal());
    expect(f.calls[0]!.url).toBe("https://api.openai.com/v1/decisions");
    const body = JSON.parse(String(f.calls[0]!.init.body));
    expect(body).toMatchObject({ model: "gpt-6-luna", input: "story" });
    expect(body.questions.map((q: { name: string }) => q.name)).toEqual(["verdict", "scam_type"]);
    expect(body.questions[0].choices[0]).toEqual({ value: "scam", description: expect.any(String) });
    expect(r.verdictProbs.likely_scam).toBeCloseTo(0.6);
    expect(r.scamTypeProbs.job_task).toBeCloseTo(0.9);
  });

  it("treats a refusal answer as an error", async () => {
    const f = fakeFetch({ answers: [{ type: "refusal", name: "verdict" }, answer.answers[1]] });
    await expect(new OpenAIDecisionProvider("gpt-6-luna", { apiKey: "k", fetchImpl: f.impl }).judge("x", JUDGE_QUESTIONS, signal())).rejects.toMatchObject({ code: "refused" });
  });
});
