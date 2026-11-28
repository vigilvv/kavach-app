/**
 * Replace personal identifiers with placeholders before text goes to any
 * judge, Opus, or the logs. Order matters: specific formats first (Aadhaar,
 * cards), then phones, then long digit runs (bank accounts).
 *
 * Kept: amounts with ₹/Rs (scam context), short numbers, 1930.
 * Limits: numbers spoken as words ("nine eight seven…") are not caught.
 */

export type PiiKind = "AADHAAR" | "PAN" | "CARD" | "PHONE" | "UPI_ID" | "EMAIL" | "ACCOUNT_NUMBER" | "OTP" | "IFSC";

export interface Redaction {
  text: string;
  counts: Partial<Record<PiiKind, number>>;
}

// Indian digit scripts → ASCII so the patterns below also see "९८७६…".
const DIGIT_BLOCKS = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x06f0, 0x0660];
function asciiDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/g, (ch) => {
    const code = ch.charCodeAt(0);
    const base = DIGIT_BLOCKS.find((b) => code >= b && code <= b + 9)!;
    return String(code - base);
  });
}

// Words that introduce a one-time code, in the scripts people actually use.
const OTP_WORDS = [
  "otp", "one time password", "pin", "mpin", "cvv", "code", "verification code", "passcode",
  "ओटीपी", "पिन", "কোড", "ওটিপি", "ஓடிபி", "குறியீடு", "ఓటీపీ", "కోడ్", "ઓટીપી", "ಒಟಿಪಿ", "ഒടിപി", "ਓਟੀਪੀ", "ଓଟିପି", "او ٹی پی",
];
const OTP_RE = new RegExp(`((?:${OTP_WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})[^\\d\\n]{0,24})(\\d(?:[ -]?\\d){2,7})(?!\\d)`, "giu");

/** Luhn checksum: real card numbers pass it, most other long numbers don't. */
function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const RULES: Array<{ kind: PiiKind; re: RegExp; accept?: (match: string) => boolean }> = [
  // Card numbers: 13-19 digits (optionally grouped) that pass Luhn. Before Aadhaar,
  // so a 16-digit card isn't read as Aadhaar + 4 digits.
  { kind: "CARD", re: /(?<!\d)\d{4}(?:[ -]?\d{4}){2}[ -]?\d{1,7}(?!\d)/g, accept: (m) => luhn(m.replace(/\D/g, "")) },
  // Aadhaar: exactly 12 digits in 4-4-4, first digit 2-9.
  { kind: "AADHAAR", re: /(?<!\d)[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)/g },
  { kind: "PAN", re: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
  { kind: "IFSC", re: /\b[A-Z]{4}0[A-Z0-9]{6}\b/g },
  { kind: "EMAIL", re: /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g },
  // UPI handle: name@bank with no dot in the handle (okaxis, ybl, paytm…).
  { kind: "UPI_ID", re: /\b[\w.-]{2,}@[a-zA-Z][a-zA-Z0-9]{1,20}\b(?!\.)/g },
  // Indian mobile: optional +91 / 0, then 10 digits starting 6-9 (spaces/dashes allowed).
  { kind: "PHONE", re: /(?<![\d₹])(?:\+?91[ -]?|0)?[6-9]\d{4}[ -]?\d{5}(?!\d)/g },
  // Bank account: any remaining 9-18 digit run.
  { kind: "ACCOUNT_NUMBER", re: /(?<![\d₹])\d{9,18}(?!\d)/g },
];

export function redact(input: string): Redaction {
  const counts: Partial<Record<PiiKind, number>> = {};
  const bump = (k: PiiKind) => (counts[k] = (counts[k] ?? 0) + 1);
  let text = asciiDigits(input);

  // OTPs first: they're short and only identifiable by the word before them.
  text = text.replace(OTP_RE, (_m, lead: string) => {
    bump("OTP");
    return `${lead}[OTP]`;
  });
  for (const { kind, re, accept } of RULES) {
    text = text.replace(re, (m) => {
      if (accept && !accept(m)) return m;
      bump(kind);
      return `[${kind}]`;
    });
  }
  return { text, counts };
}

export const redactedCount = (r: Redaction) => Object.values(r.counts).reduce((a, b) => a + (b ?? 0), 0);
