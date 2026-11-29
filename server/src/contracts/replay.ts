import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURE_DIR = path.join(here, "fixtures");

/**
 * A pinned provider contract: what our adapter must send, and a response the
 * provider gives back. "docs-sample" fixtures are written from the provider
 * docs; `npm run test:live -- --record` replaces them with real (redacted)
 * responses ("live-recorded").
 */
export interface Contract {
  provider: string;
  source: "docs-sample" | "live-recorded";
  note?: string;
  recordedAt: string | null;
  request: { method: string; urlPattern: string; authHeader: string; bodyKeys?: string[]; formKeys?: string[] };
  response: { status: number; body: unknown };
  expect: Record<string, unknown>;
}

export const loadContract = (name: string): Contract => JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, `${name}.json`), "utf8")) as Contract;

export function saveContract(name: string, c: Contract) {
  fs.writeFileSync(path.join(FIXTURE_DIR, `${name}.json`), `${JSON.stringify(c, null, 2)}\n`);
}

export interface SeenRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function headersOf(init?: RequestInit, req?: Request): Record<string, string> {
  const h = new Headers(req?.headers);
  new Headers(init?.headers).forEach((v, k) => h.set(k, v));
  const out: Record<string, string> = {};
  h.forEach((v, k) => (out[k.toLowerCase()] = v));
  return out;
}

async function bodyOf(init?: RequestInit, req?: Request): Promise<unknown> {
  const b = init?.body ?? (req ? await req.clone().text() : undefined);
  if (b instanceof FormData) return Object.fromEntries([...b.keys()].map((k) => [k, true]));
  if (typeof b === "string") {
    try {
      return JSON.parse(b);
    } catch {
      return b;
    }
  }
  return b ?? null;
}

async function capture(input: string | URL | Request, init?: RequestInit): Promise<SeenRequest> {
  const req = input instanceof Request ? input : undefined;
  return { url: req ? req.url : String(input), method: (init?.method ?? req?.method ?? "GET").toUpperCase(), headers: headersOf(init, req), body: await bodyOf(init, req) };
}

/** fetch that answers every call with the contract's recorded response. */
export function replayFetch(c: Contract) {
  const seen: SeenRequest[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    seen.push(await capture(input, init));
    return new Response(JSON.stringify(c.response.body), { status: c.response.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { impl, seen };
}

/** fetch that passes through to the network and keeps the last JSON response (for --record). */
export function recordingFetch() {
  const log: Array<{ req: SeenRequest; status: number; body: unknown }> = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const req = await capture(input, init);
    const res = await fetch(input, init);
    const type = res.headers.get("content-type") ?? "";
    const body = type.includes("json") ? await res.clone().json().catch(() => null) : null;
    log.push({ req, status: res.status, body });
    return res;
  }) as typeof fetch;
  return { impl, log };
}

/** Problems with a request our adapter sent, compared with the pinned contract (empty = matches). */
export function requestProblems(c: Contract, r: SeenRequest): string[] {
  const p: string[] = [];
  if (r.method !== c.request.method) p.push(`method ${r.method} ≠ ${c.request.method}`);
  if (!new RegExp(c.request.urlPattern).test(r.url)) p.push(`url ${r.url} doesn't match ${c.request.urlPattern}`);
  if (!r.headers[c.request.authHeader]) p.push(`missing ${c.request.authHeader} header`);
  const keys = r.body && typeof r.body === "object" ? Object.keys(r.body as object) : [];
  for (const k of c.request.bodyKeys ?? []) if (!keys.includes(k)) p.push(`body missing "${k}"`);
  for (const k of c.request.formKeys ?? []) if (!keys.includes(k)) p.push(`form missing "${k}"`);
  return p;
}

/** Strip anything personal from a recorded body before it is committed (keys never appear in bodies). */
export function redactRecorded(body: unknown): unknown {
  return JSON.parse(JSON.stringify(body ?? null), (k, v) => (["id", "request_id", "account_id"].includes(k) && typeof v === "string" ? `${k}_redacted` : v));
}
