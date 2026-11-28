import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pingDb } from "./client.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// Same relative location from src/db (dev) and dist/db (build).
export const MIGRATIONS_DIR = path.resolve(here, "../../drizzle");

/** Wait for Postgres to accept connections (compose healthcheck covers most of this). */
export async function waitForDb(attempts = 30, delayMs = 1_000): Promise<void> {
  for (let i = 1; i <= attempts; i++) {
    if (await pingDb()) return;
    console.log(`[db] waiting for database (${i}/${attempts})…`);
    await new Promise((r) => setTimeout(r, delayMs));
  }
  throw new Error("Database not reachable; check DATABASE_URL");
}

export async function runMigrations(): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  console.log("[db] migrations applied");
}
