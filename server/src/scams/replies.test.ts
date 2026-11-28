import { describe, expect, it } from "vitest";
import { CONTENT } from "./content.js";
import { checkWriterOutput, fallbackReply, MAX_SPOKEN_CHARS, type ReplyContext, type WriterOutput } from "./replies.js";

const ctx: ReplyContext = { verdict: "scam", scamType: "digital_arrest", cardLang: "en", spokenLang: "hi" };

const good = (over: Partial<WriterOutput> = {}): WriterOutput => ({
  verdict: "scam",
  spokenReply: "यह स्कैम है। CBI वीडियो कॉल पर गिरफ़्तार नहीं करती। पैसे गए हों तो 1930 पर कॉल करें।",
  card: {
    summary: "The caller pretending to be CBI is a scammer.",
    redFlags: ["They threatened arrest on a video call"],
    steps: ["Hang up now.", "Call 1930 if you paid.", "Report it at cybercrime.gov.in."],
  },
  verdictConcern: false,
  ...over,
});

describe("fallbackReply", () => {
  it("builds the card in the site language and speaks in the spoken language", () => {
    const r = fallbackReply(ctx);
    expect(r.source).toBe("fallback");
    expect(r.card.lang).toBe("en");
    expect(r.card.verdictLine).toBe("This is a scam.");
    expect(r.card.scamTitle).toBe("Digital arrest");
    expect(r.card.redFlags).toHaveLength(3);
    expect(r.card.steps).toHaveLength(5); // 2 type steps + 1930 + report + Chakshu
    expect(r.spoken.lang).toBe("hi");
    expect(r.spoken.text).toContain(CONTENT.hi.verdicts.scam);
    expect(r.spoken.text).toContain("1930");
  });

  it("always includes 1930 and cybercrime.gov.in, in every language", () => {
    for (const lang of Object.keys(CONTENT) as (keyof typeof CONTENT)[]) {
      const r = fallbackReply({ ...ctx, cardLang: lang, spokenLang: lang });
      expect(r.card.steps.join(" "), lang).toContain("1930");
      expect(r.card.steps.join(" "), lang).toContain("cybercrime.gov.in");
      expect(r.spoken.text, lang).toContain("1930");
    }
  });
});

describe("checkWriterOutput", () => {
  it("uses a good personal reply unchanged", () => {
    const out = checkWriterOutput(good(), ctx);
    expect(out.action).toBe("use");
    if (out.action !== "use") return;
    expect(out.repaired).toEqual([]);
    expect(out.reply.source).toBe("writer");
    expect(out.reply.card.summary).toContain("CBI");
    expect(out.reply.card.verdictLine).toBe("This is a scam."); // verdict line always comes from our text
  });

  it("falls back if the writer changed the locked verdict", () => {
    const out = checkWriterOutput(good({ verdict: "likely_safe" }), ctx);
    expect(out.action).toBe("fallback");
    if (out.action === "fallback") expect(out.problems).toContain("verdict_changed");
  });

  it("falls back on empty or overlong text", () => {
    expect(checkWriterOutput(good({ spokenReply: "  " }), ctx).action).toBe("fallback");
    expect(checkWriterOutput(good({ spokenReply: "x".repeat(MAX_SPOKEN_CHARS + 1) }), ctx).action).toBe("fallback");
    expect(checkWriterOutput(good({ card: { summary: "", redFlags: ["a"], steps: ["b"] } }), ctx).action).toBe("fallback");
    expect(checkWriterOutput(good({ card: { summary: "s", redFlags: [], steps: ["b"] } }), ctx).action).toBe("fallback");
  });

  it("adds missing safety steps instead of discarding the reply", () => {
    const out = checkWriterOutput(good({ spokenReply: "यह स्कैम है।", card: { summary: "Scam.", redFlags: ["Arrest threat"], steps: ["Hang up."] } }), ctx);
    expect(out.action).toBe("use");
    if (out.action !== "use") return;
    expect(out.repaired).toEqual(["added_1930_step", "added_report_step", "added_1930_spoken"]);
    expect(out.reply.card.steps).toContain(CONTENT.en.steps.call1930);
    expect(out.reply.card.steps).toContain(CONTENT.en.steps.report);
    expect(out.reply.spoken.text).toContain(CONTENT.hi.steps.call1930);
  });

  it("escalates to Opus when the writer raises a verdict concern", () => {
    const out = checkWriterOutput(good({ verdictConcern: true, concernReason: "Sounds like a real bank alert" }), ctx);
    expect(out).toEqual({ action: "escalate", reason: "Sounds like a real bank alert" });
  });
});
