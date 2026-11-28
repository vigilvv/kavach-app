import { LANGUAGES } from "@shared/languages";
import { describe, expect, it } from "vitest";
import { format } from "./index";
import en from "./locales/en.json";

const locales = import.meta.glob<Record<string, string>>("./locales/*.json", { eager: true, import: "default" });
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enKeys = Object.keys(en).sort();

describe("UI translations", () => {
  it("has a locale file for every supported language and nothing else", () => {
    const files = Object.keys(locales).map((p) => p.replace("./locales/", "").replace(".json", "")).sort();
    expect(files).toEqual(LANGUAGES.map((l) => l.code).sort());
  });

  for (const l of LANGUAGES) {
    describe(`${l.code} (${l.name})`, () => {
      const msgs = locales[`./locales/${l.code}.json`]!;

      it("has exactly the English keys", () => {
        expect(Object.keys(msgs).sort()).toEqual(enKeys);
      });

      it("keeps every {placeholder} and has no empty strings", () => {
        for (const k of enKeys) {
          const v = msgs[k]!;
          expect(v.trim(), k).not.toBe("");
          expect(placeholders(v), k).toEqual(placeholders(en[k as keyof typeof en]));
        }
      });

      if (l.code !== "en") {
        it("has no strings left untranslated in English", () => {
          const same = enKeys.filter((k) => msgs[k] === en[k as keyof typeof en]);
          expect(same).toEqual([]);
        });
      }
    });
  }
});

describe("format", () => {
  it("fills placeholders and leaves unknown ones intact", () => {
    expect(format("Captured {seconds} s", { seconds: 2.5 })).toBe("Captured 2.5 s");
    expect(format("Call {phone}", {})).toBe("Call {phone}");
  });
});
