import type { ScamTypeId, Verdict } from "../scams/taxonomy.js";

/**
 * Offline "basic check" (D-27): used ONLY when no judge or Opus can be reached
 * (no keys, or every provider down). Keyword matching is easy to fool, so the
 * result is labelled as a basic check and is capped: it can say "likely scam"
 * or "unclear", never "safe".
 */
const KEYWORDS: Record<Exclude<ScamTypeId, "other">, string[]> = {
  digital_arrest: ["digital arrest", "arrest", "giraftaar", "giraftar", "गिरफ्तार", "गिरफ़्तार", "গ্রেফতার", "কைது", "கைது", "అరెస్ట్", "ಬಂಧನ", "അറസ്റ്റ്", "ਗ੍ਰਿਫ਼ਤਾਰ", "ଗିରଫ", "گرفتار", "cbi", "enforcement directorate", "narcotics", "warrant"],
  courier_parcel: ["parcel", "courier", "fedex", "dhl", "पार्सल", "कूरियर", "পার্সেল", "பார்சல்", "పార్సెల్", "ಪಾರ್ಸೆಲ್", "പാഴ്സൽ", "ਪਾਰਸਲ", "ପାର୍ସଲ", "پارسل"],
  upi_refund: ["upi pin", "receive money", "pin dalo", "pin daal", "पैसे पाने", "qr code", "scan karo", "sent by mistake", "galti se"],
  otp_kyc: ["otp", "ओटीपी", "ওটিপি", "ஓடிபி", "ఓటీపీ", "ઓટીપી", "ಒಟಿಪಿ", "ഒടിപി", "ਓਟੀਪੀ", "ଓଟିପି", "kyc", "cvv", "account block", "account band", "खाता बंद", "card block"],
  remote_access: ["anydesk", "teamviewer", "quicksupport", "screen share", "screen sharing", "rustdesk"],
  fake_customer_care: ["customer care", "customer support", "helpline number", "refund process"],
  job_task: ["part time", "part-time", "like videos", "youtube like", "rating task", "work from home", "घर बैठे", "prepaid task"],
  investment_trading: ["trading", "stock tips", "crypto", "guaranteed return", "double money", "पैसा डबल", "ipo allotment", "share market group"],
  loan_app: ["loan app", "instant loan", "लोन", "processing fee for loan", "loan approved"],
  family_emergency: ["accident", "hospital", "in police custody", "beta pakda", "बेटा पकड़", "urgent money", "voice of my son", "voice of my daughter"],
  sextortion: ["nude", "obscene video", "video viral", "blackmail", "अश्लील", "sextortion"],
  lottery_prize: ["lottery", "लॉटरी", "kbc", "prize", "इनाम", "inaam", "lucky draw", "gift voucher"],
  utility_bill: ["electricity", "bijli", "बिजली", "power cut", "light kat", "bill pending"],
  telecom_disconnect: ["trai", "sim block", "number block", "नंबर बंद", "dot department", "press 9"],
};

/** Pressure and secrecy cues common to most scams. */
const PRESSURE = ["urgent", "immediately", "turant", "तुरंत", "abhi", "अभी", "don't tell", "kisi ko mat", "किसी को मत", "within 2 hours", "last warning"];

export interface BasicCheck {
  verdict: Extract<Verdict, "likely_scam" | "unclear">;
  scamType: ScamTypeId;
  matched: string[];
}

export function basicCheck(text: string): BasicCheck {
  const lower = text.toLowerCase();
  const matched: string[] = [];
  let best: ScamTypeId = "other";
  let bestHits = 0;
  for (const [type, words] of Object.entries(KEYWORDS) as [ScamTypeId, string[]][]) {
    const hits = words.filter((w) => lower.includes(w.toLowerCase()));
    matched.push(...hits);
    if (hits.length > bestHits) {
      best = type;
      bestHits = hits.length;
    }
  }
  const pressure = PRESSURE.filter((w) => lower.includes(w.toLowerCase()));
  matched.push(...pressure);
  return {
    verdict: bestHits > 0 ? "likely_scam" : "unclear",
    scamType: best,
    matched: [...new Set(matched)],
  };
}
