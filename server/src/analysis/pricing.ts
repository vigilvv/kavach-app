/**
 * Prices for the ₹-per-check figure in the decision trace. Estimates for the
 * judges' panel; check provider pricing pages before quoting in the deck.
 * Sources: claude-api skill model table (2026-11-03; Sonnet 5.5 added 2026-11-30), Cloudflare/OpenAI docs (2026-11-28).
 */
export const USD_TO_INR = 88; // approximate; display only

export interface TokenPrice {
  inputPerM: number;
  outputPerM: number;
  cacheReadPerM: number;
  cacheWritePerM: number;
}

export const CLAUDE_PRICES: Record<string, TokenPrice> = {
  "claude-haiku-5-5": { inputPerM: 0.1, outputPerM: 0.5, cacheReadPerM: 0.01, cacheWritePerM: 0.125 },
  "claude-opus-5-5": { inputPerM: 4, outputPerM: 20, cacheReadPerM: 0.2, cacheWritePerM: 5 },
  "claude-sonnet-5-5": { inputPerM: 2, outputPerM: 10, cacheReadPerM: 0.1, cacheWritePerM: 2.5 },
};

/** Web search server tool: assumed $10 per 1,000 searches (verify on the pricing page). */
export const WEB_SEARCH_USD_EACH = 0.01;

export interface LlmUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  webSearches: number;
  costUsd: number;
}

export function claudeCost(model: string, u: Omit<LlmUsage, "model" | "costUsd">): number {
  const p = CLAUDE_PRICES[model] ?? CLAUDE_PRICES["claude-opus-5-5"]!;
  return (
    (u.inputTokens * p.inputPerM + u.outputTokens * p.outputPerM + u.cacheReadTokens * p.cacheReadPerM + u.cacheWriteTokens * p.cacheWritePerM) / 1_000_000 +
    u.webSearches * WEB_SEARCH_USD_EACH
  );
}

export const toInr = (usd: number) => Math.round(usd * USD_TO_INR * 10_000) / 10_000;
