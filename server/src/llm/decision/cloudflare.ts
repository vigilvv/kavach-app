import { SCAM_TYPE_IDS, VERDICTS } from "../../scams/taxonomy.js";
import { DecisionError, type DecisionProvider, type JudgeQuestions, normalise, type RawJudgement } from "./types.js";

/**
 * Cloudflare Workers AI decision model (Clef / Clef-flash).
 * Docs checked 2026-11-28 / 2026-11-30 (developers.cloudflare.com/workers-ai/models/clef, …/clef-flash):
 *   POST /client/v4/accounts/{account}/ai/run/@cf/cloudflare/{clef|clef-flash}, Bearer token,
 *   body { model, state, questions: { id: { type: "choice", instructions, criteria: { option: description } } } },
 *   output { model, answers: { id: { type, choice, probabilities: { option: p }, confidence } }, usage }.
 * The REST envelope (`{ result, success }`) isn't shown in the docs; both shapes are accepted.
 * Pricing (no output charge; 10,000 free neurons/day): clef $0.24, clef-flash $0.038 per M input tokens.
 */
const USD_PER_M_INPUT: Record<string, number> = { clef: 0.24, "clef-flash": 0.038 };

export class CloudflareDecisionProvider implements DecisionProvider {
  readonly provider = "cloudflare" as const;
  readonly usdPerMInput: number;
  private readonly fetch: typeof fetch;

  constructor(
    readonly model: string,
    private readonly cfg: { accountId?: string; apiToken?: string; fetchImpl?: typeof fetch; baseUrl?: string },
  ) {
    this.fetch = cfg.fetchImpl ?? fetch;
    this.usdPerMInput = USD_PER_M_INPUT[model.split("/").pop() ?? ""] ?? USD_PER_M_INPUT.clef!;
  }

  get configured() {
    return Boolean(this.cfg.accountId && this.cfg.apiToken);
  }

  async judge(text: string, q: JudgeQuestions, signal: AbortSignal): Promise<RawJudgement> {
    if (!this.configured) throw new DecisionError("key_not_set", "Cloudflare account ID / API token not set");
    const base = this.cfg.baseUrl ?? "https://api.cloudflare.com/client/v4";
    const url = `${base}/accounts/${encodeURIComponent(this.cfg.accountId!)}/ai/run/${this.model}`;
    const res = await this.fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.cfg.apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model.split("/").pop(), // "clef" or "clef-flash"
        state: text,
        questions: {
          verdict: { type: "choice", instructions: q.verdict.instructions, criteria: q.verdict.options },
          scam_type: { type: "choice", instructions: q.scamType.instructions, criteria: q.scamType.options },
        },
      }),
      signal,
    });
    if (res.status === 401 || res.status === 403) throw new DecisionError("key_not_set", `Cloudflare rejected the credentials (${res.status})`);
    if (!res.ok) throw new DecisionError("provider_failed", `Cloudflare ${res.status}: ${(await res.text()).slice(0, 200)}`);

    const body = (await res.json()) as Record<string, unknown>;
    const out = (body.result && typeof body.result === "object" ? body.result : body) as {
      answers?: Record<string, { probabilities?: Record<string, number> }>;
      usage?: { input_tokens?: number };
    };
    const v = out.answers?.verdict?.probabilities;
    const t = out.answers?.scam_type?.probabilities;
    if (!v || !t) throw new DecisionError("bad_response", "Cloudflare answer missing verdict/scam_type probabilities");
    return {
      verdictProbs: normalise(VERDICTS, v).probs,
      scamTypeProbs: normalise(SCAM_TYPE_IDS, t).probs,
      inputTokens: out.usage?.input_tokens ?? 0,
    };
  }
}
