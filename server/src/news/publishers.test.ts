import { describe, expect, it } from "vitest";
import { isTrustedName, publisherFromUrl } from "./publishers.js";

describe("publishers", () => {
  it("names trusted outlets from the link, longest domain first", () => {
    expect(publisherFromUrl("https://timesofindia.indiatimes.com/city/delhi/x.cms")).toEqual({ name: "The Times of India", trusted: true });
    expect(publisherFromUrl("https://mumbaimirror.indiatimes.com/news/y")).toEqual({ name: "Mumbai Mirror", trusted: true });
    expect(publisherFromUrl("https://www.thehindu.com/news/z")).toEqual({ name: "The Hindu", trusted: true });
  });
  it("falls back to the bare domain for other sites, and null for non-links", () => {
    expect(publisherFromUrl("https://the420.in/a")).toEqual({ name: "the420.in", trusted: false });
    expect(publisherFromUrl("https://english.varthabharati.in/b")).toEqual({ name: "english.varthabharati.in", trusted: false });
    expect(publisherFromUrl("javascript:alert(1)")).toBeNull();
    expect(publisherFromUrl("")).toBeNull();
  });
  it("does not match look-alike domains", () => {
    expect(publisherFromUrl("https://fakethehindu.com/x")?.trusted).toBe(false);
    expect(publisherFromUrl("https://thehindu.com.evil.in/x")?.trusted).toBe(false);
  });
  it("recognises Google News source names", () => {
    expect(isTrustedName("The Hindu")).toBe(true);
    expect(isTrustedName(" ndtv ")).toBe(true);
    expect(isTrustedName("U.S. Embassy in Singapore (.gov)")).toBe(false);
    expect(isTrustedName(null)).toBe(false);
  });
});
