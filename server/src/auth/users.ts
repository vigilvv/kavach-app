import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { users } from "../db/schema.js";
import { hashPassword } from "./session.js";

export interface UserRow {
  id: number;
  username: string;
  passwordHash: string;
  isDemo: boolean;
}

/** Usernames are stored lower-case so "Judge" and "judge" are the same account. */
export const normaliseUsername = (u: string) => u.trim().toLowerCase();

export interface UserStore {
  find(username: string): Promise<UserRow | null>;
  /** Null if the username is taken. */
  create(username: string, passwordHash: string, isDemo?: boolean): Promise<UserRow | null>;
  setPassword(id: number, passwordHash: string): Promise<void>;
}

export class PgUserStore implements UserStore {
  async find(username: string) {
    const [row] = await db.select().from(users).where(eq(users.username, normaliseUsername(username))).limit(1);
    return row ?? null;
  }

  async create(username: string, passwordHash: string, isDemo = false) {
    const [row] = await db.insert(users).values({ username: normaliseUsername(username), passwordHash, isDemo }).onConflictDoNothing().returning();
    return row ?? null;
  }

  async setPassword(id: number, passwordHash: string) {
    await db.update(users).set({ passwordHash }).where(eq(users.id, id));
  }
}

export class MemoryUserStore implements UserStore {
  rows: UserRow[] = [];

  async find(username: string) {
    return this.rows.find((r) => r.username === normaliseUsername(username)) ?? null;
  }

  async create(username: string, passwordHash: string, isDemo = false) {
    if (await this.find(username)) return null;
    const row = { id: this.rows.length + 1, username: normaliseUsername(username), passwordHash, isDemo };
    this.rows.push(row);
    return row;
  }

  async setPassword(id: number, passwordHash: string) {
    const r = this.rows.find((x) => x.id === id);
    if (r) r.passwordHash = passwordHash;
  }
}

/**
 * The private full-access account from FULL_ACCESS_USERNAME / FULL_ACCESS_PASSWORD (D-82).
 * Stored with is_demo = true ("managed from env"); the env password wins on every boot.
 */
export async function seedFullAccessUser(store: UserStore, username: string, password: string): Promise<void> {
  const hash = await hashPassword(password);
  const existing = await store.find(username);
  if (!existing) await store.create(username, hash, true);
  else if (existing.isDemo) await store.setPassword(existing.id, hash);
  else console.warn(`[auth] "${username}" exists as a normal account; full-access account not seeded`);
}
