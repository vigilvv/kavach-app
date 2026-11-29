import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "eval/**/*.test.ts"],
    // Postgres integration tests run separately: npm run test:integration
    exclude: ["**/node_modules/**", "src/**/*.int.test.ts"],
    env: { MOCK_PROVIDERS: "true" },
  },
});
