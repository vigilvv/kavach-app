import type { LanguageCode } from "../config/languages.js";
import { CONTENT } from "../scams/content.js";
import type { WriterOutput } from "../scams/replies.js";
import { MOCK_TRANSCRIPT } from "../voice/providers/mock.js";
import type { CardText, EscalateInput, OpusResult, ScreenshotInput, Thinker, Understanding, WriterInput } from "./claude.js";
import type { LlmUsage } from "./pricing.js";
import { basicCheck } from "./rules.js";

const usage = (model: string): LlmUsage => ({ model, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0, costUsd: 0 });

/** English for the default mock transcript (Hindi digital-arrest story). */
export const MOCK_ENGLISH =
  "I got a call. They said they are from the CBI, a parcel with drugs was caught in my name, stay on the video call or they will arrest me, and they asked me to transfer money.";
export const MOCK_SCREENSHOT_TEXT = "Dear customer, your KYC is pending. Share the OTP sent to you to avoid your account being blocked today.";

/** Deterministic stand-in for Haiku and Opus (MOCK_PROVIDERS=true and tests). Not a real classifier. */
export class MockThinker implements Thinker {
  readonly configured = true;
  calls = { understand: 0, write: 0, escalate: 0, translateCard: 0 };

  constructor(private readonly opts: { writer?: Partial<WriterOutput>; escalate?: Partial<OpusResult> | Error } = {}) {}

  async understand(transcript: string, _lang: LanguageCode | null, screenshot?: ScreenshotInput): Promise<Understanding> {
    this.calls.understand++;
    const english = transcript === MOCK_TRANSCRIPT.text ? MOCK_ENGLISH : transcript;
    return {
      english: screenshot ? `${english}\nScreenshot: ${MOCK_SCREENSHOT_TEXT}` : english,
      screenshotText: screenshot ? MOCK_SCREENSHOT_TEXT : "",
      moneyAlreadySent: /\b(already (paid|sent|transferred)|i paid|i sent|i transferred|shared the otp)\b|भेज दिए|दे दिया/i.test(transcript),
      hasStory: !!screenshot || transcript.replace(/[\s\p{P}]/gu, "").length > 3, // Unicode-aware: Hindi etc. count
      usage: usage("mock-haiku"),
    };
  }

  async translateCard(card: CardText, _from: LanguageCode, to: LanguageCode): Promise<{ card: CardText; usage: LlmUsage }> {
    this.calls.translateCard++;
    const tag = (x: string) => `[${to}] ${x}`;
    return { card: { summary: tag(card.summary), redFlags: card.redFlags.map(tag), steps: card.steps.map(tag) }, usage: usage("mock-haiku") };
  }

  async write(input: WriterInput): Promise<{ output: WriterOutput; usage: LlmUsage }> {
    this.calls.write++;
    const t = CONTENT[input.cardLang].types[input.scamType];
    const s = CONTENT[input.spokenLang];
    return {
      output: {
        verdict: input.verdict,
        spokenReply: `${s.verdicts[input.verdict]} ${s.types[input.scamType].steps[0]} ${s.steps.call1930}`,
        card: { summary: t.short, redFlags: t.redFlags.slice(0, 2), steps: [...t.steps, CONTENT[input.cardLang].steps.call1930, CONTENT[input.cardLang].steps.report] },
        verdictConcern: false,
        ...this.opts.writer,
      },
      usage: usage("mock-haiku"),
    };
  }

  async escalate(input: EscalateInput): Promise<OpusResult> {
    this.calls.escalate++;
    if (this.opts.escalate instanceof Error) throw this.opts.escalate;
    const guess = basicCheck(`${input.english} ${input.native}`);
    const vague = input.english.split(/\s+/).length < 6;
    const verdict = vague ? "unclear" : guess.verdict === "likely_scam" ? "scam" : "unclear";
    const t = CONTENT[input.cardLang].types[guess.scamType];
    const s = CONTENT[input.spokenLang];
    return {
      verdict,
      scamType: guess.scamType,
      confidence: verdict === "scam" ? 0.9 : 0.5,
      summary: t.short,
      redFlags: t.redFlags,
      steps: [...t.steps, CONTENT[input.cardLang].steps.call1930, CONTENT[input.cardLang].steps.report],
      spokenReply: `${s.verdicts[verdict]} ${s.types[guess.scamType].short} ${s.steps.call1930}`,
      followUpQuestion: vague ? "Did they ask you to pay money or share a code?" : "",
      usage: usage("mock-opus"),
      ...this.opts.escalate,
    };
  }
}
