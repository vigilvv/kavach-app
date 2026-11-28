import { lookup } from "node:dns/promises";
import net from "node:net";

/**
 * Best-effort thumbnail: the og:image of the publisher's page, else of the
 * Google News page (Google serves its own thumbnail there). Pages come from
 * search results, so every hop is checked to be a public http(s) host
 * (no localhost / private ranges), with a timeout and a size cap.
 */

const MAX_BYTES = 600_000;
const MAX_REDIRECTS = 3;

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
}

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("not http(s)");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("private host");
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) throw new Error("private address");
}

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(chunks).toString("utf8");
}

/** Fetch an HTML page safely (manual redirects, each hop checked). */
export async function fetchPage(rawUrl: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  let url = new URL(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url);
    const res = await fetchImpl(url, {
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; KavachNews/0.1)", Accept: "text/html" },
      signal: AbortSignal.timeout(8_000),
    });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) return null;
      url = new URL(next, url);
      continue;
    }
    if (!res.ok || !(res.headers.get("content-type") ?? "text/html").includes("html")) return null;
    return readCapped(res);
  }
  return null;
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** Pure: first og:image / twitter:image in the HTML, as an absolute https URL. */
export function ogImageFrom(html: string, pageUrl: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (!/(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image)["']/i.test(tag)) continue;
    const content = tag.match(/content\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!content) continue;
    try {
      const u = new URL(decode(content.trim()), pageUrl);
      if (u.protocol === "http:") u.protocol = "https:";
      if (u.protocol === "https:") return u.toString();
    } catch {
      /* try the next tag */
    }
  }
  return null;
}

export async function findThumbnail(pages: Array<string | null | undefined>, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  for (const page of pages) {
    if (!page) continue;
    try {
      const html = await fetchPage(page, fetchImpl);
      const img = html && ogImageFrom(html, page);
      if (img) return img;
    } catch {
      /* best effort: fall through to the next page / placeholder */
    }
  }
  return null;
}
