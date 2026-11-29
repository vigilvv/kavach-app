import { defineConfig } from "vitest/config";

/**
 * Integration tests against a real, throwaway PostgreSQL 17 (Testcontainers),
 * or against INTEGRATION_DATABASE_URL if set (e.g. a CI service container).
 * Run: npm run test:integration --workspace server (needs Docker).
 */
export default defineConfig({
  test: {
    include: ["src/**/*.int.test.ts"],
    globalSetup: ["src/testing/pgGlobalSetup.ts"],
    env: { MOCK_PROVIDERS: "true", SEED_DEMO_TRENDS: "false" },
    pool: "forks",
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 180_000,
  },
});
