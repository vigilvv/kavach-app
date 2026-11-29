import { MemoryUserStore } from "../auth/users.js";
import { MemoryCheckLog } from "../lib/checks.js";
import { MemoryRateLimitStore } from "../limits/rateLimit.js";

/** In-memory stores so route tests never need Postgres. */
export function memoryStores() {
  return { users: new MemoryUserStore(), checkLog: new MemoryCheckLog(), limits: new MemoryRateLimitStore(), secret: "test-secret-0123456789abcdef" };
}
