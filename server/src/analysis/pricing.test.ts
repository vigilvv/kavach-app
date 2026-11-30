import { describe, expect, it } from "vitest";
import { claudeCost } from "./pricing.js";

const u = { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0 };

describe("claudeCost", () => {
  it("prices Sonnet 5.5 at half of Opus 5.5", () => {
    expect(claudeCost("claude-sonnet-5-5", u)).toBeCloseTo(12);
    expect(claudeCost("claude-opus-5-5", u)).toBeCloseTo(24);
  });
  it("adds web searches at $0.01 each", () => {
    expect(claudeCost("claude-sonnet-5-5", { ...u, inputTokens: 0, outputTokens: 0, webSearches: 3 })).toBeCloseTo(0.03);
  });
});
