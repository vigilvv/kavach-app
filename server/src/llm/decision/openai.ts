import { SCAM_TYPE_IDS, VERDICTS } from "../../scams/taxonomy.js";
import { DecisionError, type DecisionProvider, type JudgeQuestions, normalise, type RawJudgement } from "./types.js";

type Answer =
  | { type: "choice"; name: string | null; choice: string; probabilities: Array<{ value: string; probability: number }> }
  | { type: "refusal"; name: string | null };

/**
 * OpenAI Decisions API.
 * Docs checked 2026-11-28 (developers.openai.com/api/reference/resources/decisions/methods/create):
 *   POST /v1/decisions { model: "gpt-6-luna", input, questions: [{ type: "choice", name, instructions,
 *   choices: [{ value, description }] }] } → { answers: [...in question order], usage: { input_tokens, ... } }.
 *   Any question can come back as { type: "refusal" }.
 * Pricing: $0.10 per M uncached input tokens ($0.01 cached); output not charged (Decisions guide).
 */
export class OpenAIDecisionProvider implements DecisionProvider {
  readonly provider = "openai" as const;
  readonly usdPerMInput = 0.1;
  private readonly fetch: typeof fetch;

  constructor(
    readonly model: string,
    private readonly cfg: { apiKey?: string; fetchImpl?: typeof fetch; baseUrl?: string },
  ) {
    this.fetch = cfg.fetchImpl ?? fetch;
  }

  get configured() {
    return Boolean(this.cfg.apiKey);
  }

  async judge(text: string, q: JudgeQuestions, signal: AbortSignal): Promise<RawJudgement> {
    if (!this.configured) throw new DecisionError("key_not_set", "OPENAI_API_KEY not set");
    const toChoices = (opts: Record<string, string>) => Object.entries(opts).map(([value, description]) => ({ value, description }));
    const res = await this.fetch(`${this.cfg.baseUrl ?? "https://api.openai.com"}/v1/decisions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        input: text,
        questions: [
          { type: "choice", name: "verdict", instructions: q.verdict.instructions, choices: toChoices(q.verdict.options) },
          { type: "choice", name: "scam_type", instructions: q.scamType.instructions, choices: toChoices(q.scamType.options) },
        ],
      }),
      signal,
    });
    if (res.status === 401 || res.status === 403) throw new DecisionError("key_not_set", `OpenAI rejected the key (${res.status})`);
    if (!res.ok) throw new DecisionError("provider_failed", `OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);

    const body = (await res.json()) as { answers?: Answer[]; usage?: { input_tokens?: number } };
    const find = (name: string) => body.answers?.find((a) => a.name === name);
    const v = find("verdict");
    const t = find("scam_type");
    if (v?.type === "refusal" || t?.type === "refusal") throw new DecisionError("refused", "OpenAI Decisions refused to answer");
    if (v?.type !== "choice" || t?.type !== "choice") throw new DecisionError("bad_response", "OpenAI answer missing verdict/scam_type");
    const toMap = (a: { probabilities: Array<{ value: string; probability: number }> }) =>
      Object.fromEntries(a.probabilities.map((p) => [String(p.value), p.probability]));
    return {
      verdictProbs: normalise(VERDICTS, toMap(v)).probs,
      scamTypeProbs: normalise(SCAM_TYPE_IDS, toMap(t)).probs,
      inputTokens: body.usage?.input_tokens ?? 0,
    };
  }
}
