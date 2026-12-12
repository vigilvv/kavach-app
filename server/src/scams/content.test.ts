import { describe, expect, it } from "vitest";
import { LANGUAGES } from "../config/languages.js";
import { CONTENT, WHATSAPP_KEYS } from "./content.js";
import { SCAM_TYPE_IDS, SCAM_TYPES, TOPIC_IDS, VERDICTS } from "./taxonomy.js";

const sorted = (o: object) => Object.keys(o).sort();

describe("scam taxonomy", () => {
  it("has 14 scam types plus other, each with a known topic", () => {
    expect(SCAM_TYPES.map((t) => t.id)).toEqual([...SCAM_TYPE_IDS]);
    expect(SCAM_TYPE_IDS).toHaveLength(15);
    for (const t of SCAM_TYPES) expect(TOPIC_IDS).toContain(t.topic);
  });

  it("marks exactly digital arrest and investment as high-stakes (always escalate)", () => {
    expect(SCAM_TYPES.filter((t) => t.highStakes).map((t) => t.id).sort()).toEqual(["digital_arrest", "investment_trading"]);
  });

  it("uses every topic at least once", () => {
    const used = new Set(SCAM_TYPES.map((t) => t.topic));
    for (const topic of TOPIC_IDS) expect(used.has(topic), topic).toBe(true);
  });
});

describe("scam content in every language", () => {
  it("covers all 13 site languages", () => {
    expect(Object.keys(CONTENT).sort()).toEqual(LANGUAGES.map((l) => l.code).sort());
  });

  for (const lang of LANGUAGES) {
    describe(`${lang.code} (${lang.name})`, () => {
      const c = CONTENT[lang.code];

      it("has every topic, verdict and scam type", () => {
        expect(sorted(c.topics)).toEqual([...TOPIC_IDS].sort());
        expect(sorted(c.verdicts)).toEqual([...VERDICTS].sort());
        expect(sorted(c.types)).toEqual([...SCAM_TYPE_IDS].sort());
        expect(sorted(c.steps)).toEqual(["call1930", "chakshu", "report"]);
        expect(sorted(c.whatsapp)).toEqual([...WHATSAPP_KEYS].sort());
        for (const v of Object.values(c.whatsapp)) expect(v.trim()).not.toBe("");
      });

      it("gives each type a title, summary, 3 red flags and 2 steps, none empty", () => {
        for (const id of SCAM_TYPE_IDS) {
          const t = c.types[id];
          expect(t.title.trim(), id).not.toBe("");
          expect(t.short.trim(), id).not.toBe("");
          expect(t.redFlags, id).toHaveLength(3);
          expect(t.steps, id).toHaveLength(2);
          for (const s of [...t.redFlags, ...t.steps]) expect(s.trim(), id).not.toBe("");
        }
        for (const v of [...Object.values(c.topics), ...Object.values(c.verdicts)]) expect(v.trim()).not.toBe("");
      });

      it("keeps the helpline number and official sites exactly", () => {
        expect(c.steps.call1930).toContain("1930");
        expect(c.steps.report).toContain("cybercrime.gov.in");
        expect(c.steps.chakshu).toContain("sancharsaathi.gov.in");
      });

      if (lang.code !== "en") {
        it("is actually translated (no English sentences left)", () => {
          const en = CONTENT.en;
          for (const id of SCAM_TYPE_IDS) {
            expect(c.types[id].short, id).not.toBe(en.types[id].short);
            expect(c.types[id].title, id).not.toBe(en.types[id].title);
          }
          for (const v of VERDICTS) expect(c.verdicts[v]).not.toBe(en.verdicts[v]);
        });
      }
    });
  }
});
