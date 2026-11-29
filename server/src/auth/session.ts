import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { CookieOptions, Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";

export const SESSION_COOKIE = "kavach_session";
export const SESSION_DAYS = 7;
const BCRYPT_ROUNDS = 10;

export interface SessionUser {
  id: number;
  username: string;
  isDemo: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

/**
 * JWT secret: JWT_SECRET, or a random one per boot (sessions then end on
 * restart; fine for a demo, set JWT_SECRET in production).
 */
export function resolveSecret(configured: string | undefined, warn = true): string {
  if (configured && configured.length >= 16) return configured;
  if (warn) console.warn("[auth] JWT_SECRET not set (or shorter than 16 chars): using a random secret, sessions end when the server restarts");
  return crypto.randomBytes(32).toString("hex");
}

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_ROUNDS);
/** A real hash to compare against when the username doesn't exist (same timing as a wrong password). */
export const DUMMY_HASH = bcrypt.hashSync("kavach-no-such-user", BCRYPT_ROUNDS);
export const verifyPassword = (password: string, hash: string) => bcrypt.compare(password, hash);

export class Sessions {
  constructor(private readonly secret: string) {}

  sign(user: SessionUser): string {
    return jwt.sign({ name: user.username, demo: user.isDemo }, this.secret, { algorithm: "HS256", subject: String(user.id), expiresIn: `${SESSION_DAYS}d` });
  }

  verify(token: string): SessionUser | null {
    try {
      const p = jwt.verify(token, this.secret, { algorithms: ["HS256"] }) as jwt.JwtPayload & { name?: unknown; demo?: unknown };
      const id = Number(p.sub);
      if (!Number.isInteger(id) || typeof p.name !== "string") return null;
      return { id, username: p.name, isDemo: p.demo === true };
    } catch {
      return null;
    }
  }

  /** httpOnly, SameSite=Lax, Secure when the request came over HTTPS (trust proxy is on). */
  cookieOptions(req: Request): CookieOptions {
    return { httpOnly: true, sameSite: "lax", secure: req.secure, path: "/", maxAge: SESSION_DAYS * 86_400_000 };
  }

  setCookie(req: Request, res: Response, user: SessionUser) {
    res.cookie(SESSION_COOKIE, this.sign(user), this.cookieOptions(req));
  }

  clearCookie(req: Request, res: Response) {
    const { maxAge: _maxAge, ...opts } = this.cookieOptions(req);
    res.clearCookie(SESSION_COOKIE, opts);
  }

  /** Sets req.user from the session cookie when it is valid; never rejects. */
  attach(): RequestHandler {
    return (req, _res, next) => {
      const token = req.cookies?.[SESSION_COOKIE];
      if (typeof token === "string" && token) req.user = this.verify(token) ?? undefined;
      next();
    };
  }
}

export const requireUser: RequestHandler = (req, res, next) => {
  if (!req.user) {
    res.status(401).json({ error: "login required" });
    return;
  }
  next();
};

/**
 * Speech tokens (D-35): /api/speak only speaks text Kavach itself wrote. Each
 * check result carries a token bound to its exact reply text + language,
 * valid for an hour, so the endpoint can't be used as a free TTS service.
 */
export class SpeechTokens {
  private readonly key: Buffer;

  constructor(secret: string, private readonly ttlMs = 3_600_000) {
    this.key = crypto.createHash("sha256").update(`speak:${secret}`).digest();
  }

  private mac(exp: number, lang: string, text: string) {
    return crypto.createHmac("sha256", this.key).update(`${exp}\n${lang}\n${text}`).digest("base64url");
  }

  sign(text: string, lang: string, now = Date.now()): string {
    const exp = now + this.ttlMs;
    return `${exp}.${this.mac(exp, lang, text)}`;
  }

  verify(token: string | undefined, text: string, lang: string, now = Date.now()): boolean {
    const [expRaw, mac] = (token ?? "").split(".");
    const exp = Number(expRaw);
    if (!mac || !Number.isFinite(exp) || exp < now) return false;
    const want = Buffer.from(this.mac(exp, lang, text));
    const got = Buffer.from(mac);
    return want.length === got.length && crypto.timingSafeEqual(want, got);
  }
}
