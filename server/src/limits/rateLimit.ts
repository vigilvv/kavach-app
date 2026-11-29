import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import type { Request, RequestHandler } from "express";
import { db } from "../db/client.js";

/**
 * Fixed-window counters behind an interface (Postgres now; Redis later by
 * swapping this one class). hit() is atomic: one upsert returns the new count.
 */
export interface RateLimitStore {
  hit(key: string, windowStart: Date): Promise<number>;
  /** Drop windows older than `before`. */
  prune(before: Date): Promise<void>;
}

export class PgRateLimitStore implements RateLimitStore {
  async hit(key: string, windowStart: Date) {
    const res = await db.execute<{ count: number }>(sql`
      INSERT INTO rate_limits (key, window_start, count) VALUES (${key}, ${windowStart.toISOString()}, 1)
      ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
      RETURNING count`);
    return Number(res.rows[0]?.count ?? 1);
  }

  async prune(before: Date) {
    await db.execute(sql`DELETE FROM rate_limits WHERE window_start < ${before.toISOString()}`);
  }
}

export class MemoryRateLimitStore implements RateLimitStore {
  counts = new Map<string, number>();
  async hit(key: string, windowStart: Date) {
    const k = `${key}@${windowStart.toISOString()}`;
    const n = (this.counts.get(k) ?? 0) + 1;
    this.counts.set(k, n);
    return n;
  }
  async prune() {}
}

const IST_OFFSET_MS = 330 * 60_000;

/** Start and end of the current India day (limits reset at midnight IST). */
export function istDayWindow(now = new Date()): { start: Date; end: Date } {
  const ist = now.getTime() + IST_OFFSET_MS;
  const start = new Date(Math.floor(ist / 86_400_000) * 86_400_000 - IST_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

export function hourWindow(now = new Date()): { start: Date; end: Date } {
  const start = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
  return { start, end: new Date(start.getTime() + 3_600_000) };
}

export interface LimitRule {
  bucket: string;
  /** Limit for this request (0 = unlimited); can depend on login. */
  limit: (req: Request) => number;
  window: (now: Date) => { start: Date; end: Date };
  /** Count per account when logged in (else per IP). */
  perUser?: boolean;
}

export class RateLimiter {
  private readonly ipKey: Buffer;

  constructor(
    private readonly store: RateLimitStore,
    secret: string,
    private readonly now: () => Date = () => new Date(),
  ) {
    // IPs are never stored in plain text: keyed hash only.
    this.ipKey = crypto.createHash("sha256").update(`ip:${secret}`).digest();
  }

  private who(req: Request, perUser: boolean) {
    if (perUser && req.user) return `user:${req.user.id}`;
    return `ip:${crypto.createHmac("sha256", this.ipKey).update(req.ip ?? "unknown").digest("base64url").slice(0, 22)}`;
  }

  middleware(rule: LimitRule): RequestHandler {
    return async (req, res, next) => {
      const limit = rule.limit(req);
      if (limit <= 0) return next();
      const { start, end } = rule.window(this.now());
      try {
        const count = await this.store.hit(`${rule.bucket}:${this.who(req, rule.perUser ?? false)}`, start);
        res.setHeader("RateLimit-Limit", String(limit));
        res.setHeader("RateLimit-Remaining", String(Math.max(0, limit - count)));
        if (count > limit) {
          res.setHeader("Retry-After", String(Math.ceil((end.getTime() - this.now().getTime()) / 1000)));
          res.status(429).json({ error: "rate_limited", bucket: rule.bucket, limit, resetAt: end.toISOString(), loggedIn: !!req.user });
          return;
        }
      } catch (err) {
        // Store down: let the request through rather than break the app.
        console.warn("[limits] store error:", err instanceof Error ? err.message : err);
      }
      next();
    };
  }
}

/**
 * CSRF guard for mutating API calls: the session cookie is SameSite=Lax, and
 * on top a browser request must come from this site (Origin / Sec-Fetch-Site).
 * Requests without either header (curl, server-to-server) carry no cookie risk.
 */
export function sameOrigin(extraOrigins: string[] = []): RequestHandler {
  const extra = new Set(extraOrigins.map((o) => o.trim().replace(/\/$/, "")).filter(Boolean));
  return (req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
    const origin = req.get("origin");
    const site = req.get("sec-fetch-site");
    let ok = true;
    if (origin && origin !== "null") {
      try {
        ok = new URL(origin).host === (req.host || req.get("host")) || extra.has(origin.replace(/\/$/, ""));
      } catch {
        ok = false;
      }
    } else if (origin === "null" || site === "cross-site") {
      ok = false;
    }
    if (!ok) {
      res.status(403).json({ error: "cross-origin request blocked" });
      return;
    }
    next();
  };
}
