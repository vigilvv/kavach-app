import type { Env } from "../config/env.js";
import type { SessionUser } from "./session.js";
import { normaliseUsername } from "./users.js";

/**
 * Live demo guard (D-82). With FULL_ACCESS_REQUIRES_LOGIN on, only the env-seeded
 * FULL_ACCESS_USERNAME account (is_demo row, signed session) reaches the real providers.
 * Everyone else, logged in or not, gets the same app as a no-key install.
 */
export function hasFullAccess(env: Env, user: SessionUser | undefined): boolean {
  if (!env.FULL_ACCESS_REQUIRES_LOGIN) return true;
  if (!user?.isDemo || !env.FULL_ACCESS_USERNAME) return false;
  return user.username === normaliseUsername(env.FULL_ACCESS_USERNAME);
}

/** The same config with every provider key removed: browser speech + the offline basic check. */
export function basicEnv(env: Env): Env {
  return {
    ...env,
    MOCK_PROVIDERS: false,
    ANTHROPIC_API_KEY: undefined,
    OPENAI_API_KEY: undefined,
    CLOUDFLARE_ACCOUNT_ID: undefined,
    CLOUDFLARE_API_TOKEN: undefined,
    ELEVENLABS_API_KEY: undefined,
  };
}
