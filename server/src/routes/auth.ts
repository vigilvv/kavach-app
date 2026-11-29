import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { DUMMY_HASH, hashPassword, requireUser, type Sessions, verifyPassword } from "../auth/session.js";
import type { UserStore } from "../auth/users.js";
import type { CheckLog } from "../lib/checks.js";

const Credentials = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9._-]+$/),
  password: z.string().min(8).max(128),
});

/** POST /api/auth/register|login|logout, GET /api/auth/me, GET|DELETE /api/checks (history). */
export function authRouter(users: UserStore, sessions: Sessions, checkLog: CheckLog, authLimit: RequestHandler) {
  const r = Router();

  r.post("/auth/register", authLimit, async (req, res) => {
    const p = Credentials.safeParse(req.body ?? {});
    if (!p.success) {
      res.status(400).json({ error: "invalid", fields: [...new Set(p.error.issues.map((i) => String(i.path[0])))] });
      return;
    }
    const row = await users.create(p.data.username, await hashPassword(p.data.password));
    if (!row) {
      res.status(409).json({ error: "username_taken" });
      return;
    }
    const user = { id: row.id, username: row.username, isDemo: row.isDemo };
    sessions.setCookie(req, res, user);
    res.status(201).json({ user });
  });

  r.post("/auth/login", authLimit, async (req, res) => {
    const p = Credentials.safeParse(req.body ?? {});
    const row = p.success ? await users.find(p.data.username) : null;
    // Unknown user: compare against a dummy hash anyway, so timing doesn't reveal which usernames exist.
    const ok = await verifyPassword(p.success ? p.data.password : "x", row?.passwordHash ?? DUMMY_HASH);
    if (!row || !ok) {
      res.status(401).json({ error: "wrong_credentials" });
      return;
    }
    const user = { id: row.id, username: row.username, isDemo: row.isDemo };
    sessions.setCookie(req, res, user);
    res.json({ user });
  });

  r.post("/auth/logout", (req, res) => {
    sessions.clearCookie(req, res);
    res.json({ ok: true });
  });

  r.get("/auth/me", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ user: req.user ?? null });
  });

  r.get("/checks", requireUser, async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ items: await checkLog.list(req.user!.id, 100) });
  });

  r.delete("/checks/:id", requireUser, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "invalid id" });
      return;
    }
    const ok = await checkLog.remove(req.user!.id, id);
    res.status(ok ? 200 : 404).json(ok ? { ok: true } : { error: "not found" });
  });

  return r;
}
