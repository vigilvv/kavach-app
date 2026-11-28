import { describe, expect, it } from "vitest";
import { redact } from "./redact.js";

describe("redact", () => {
  it("removes Aadhaar, PAN, card, phone, UPI ID, email and account numbers", () => {
    const r = redact(
      "Aadhaar 2345 6789 0123, PAN ABCDE1234F, card 4111 1111 1111 1111, call 98765 43210 or +91-9123456789, " +
        "pay to ramesh.k@okaxis, mail me a@b.com, account 123456789012345, IFSC SBIN0001234",
    );
    expect(r.text).toBe(
      "Aadhaar [AADHAAR], PAN [PAN], card [CARD], call [PHONE] or [PHONE], pay to [UPI_ID], mail me [EMAIL], account [ACCOUNT_NUMBER], IFSC [IFSC]",
    );
    expect(r.counts).toEqual({ AADHAAR: 1, PAN: 1, CARD: 1, PHONE: 2, UPI_ID: 1, EMAIL: 1, ACCOUNT_NUMBER: 1, IFSC: 1 });
  });

  it("removes OTPs and CVVs introduced by a keyword, in several scripts", () => {
    expect(redact("He asked for the OTP: 482913").text).toBe("He asked for the OTP: [OTP]");
    expect(redact("mera ओटीपी 4 8 2 9 hai").text).toBe("mera ओटीपी [OTP] hai");
    expect(redact("CVV is 123").text).toBe("CVV is [OTP]");
    expect(redact("ஓடிபி 5521 சொன்னேன்").text).toBe("ஓடிபி [OTP] சொன்னேன்");
  });

  it("handles Indian-script digits", () => {
    expect(redact("नंबर ९८७६५४३२१० पर कॉल करो").text).toBe("नंबर [PHONE] पर कॉल करो");
  });

  it("keeps context the checks need: amounts, 1930, short numbers, dates", () => {
    const s = "They asked for ₹50000 and Rs 2,00,000 within 2 hours on 28/11/2026. Call 1930. Press 9.";
    expect(redact(s).text).toBe(s);
    expect(redact(s).counts).toEqual({});
  });

  it("is idempotent", () => {
    const once = redact("call 9876543210 OTP 1234").text;
    expect(redact(once).text).toBe(once);
  });
});
