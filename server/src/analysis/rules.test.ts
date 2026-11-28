import { describe, expect, it } from "vitest";
import { basicCheck } from "./rules.js";

describe("basicCheck (offline fallback)", () => {
  it("flags common patterns in several languages", () => {
    expect(basicCheck("Caller said he is from CBI and I will be arrested on video call")).toMatchObject({ verdict: "likely_scam", scamType: "digital_arrest" });
    expect(basicCheck("उसने ओटीपी माँगा और कहा खाता बंद हो जाएगा")).toMatchObject({ verdict: "likely_scam", scamType: "otp_kyc" });
    expect(basicCheck("அவர் ஓடிபி கேட்டார்")).toMatchObject({ scamType: "otp_kyc" });
    expect(basicCheck("install AnyDesk so we can fix it")).toMatchObject({ scamType: "remote_access" });
  });

  it("reports what matched, including pressure cues", () => {
    expect(basicCheck("send OTP turant, kisi ko mat batana").matched).toEqual(expect.arrayContaining(["otp", "turant", "kisi ko mat"]));
  });

  it("never says safe: an innocent story is only 'unclear'", () => {
    const r = basicCheck("My friend called to ask about dinner plans tomorrow.");
    expect(r).toEqual({ verdict: "unclear", scamType: "other", matched: [] });
  });
});
