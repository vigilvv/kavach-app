import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

/**
 * End-to-end tests against a running app (normally `docker compose up`).
 * - Mock pass (default): MOCK_PROVIDERS=true, rate limits off (docker-compose.ci.yml).
 * - No-keys pass: plain `docker compose up` with no .env; run with `--grep @nokeys`.
 * The fake microphone plays e2e/fixtures/hindi-digital-arrest.wav (a speech-like
 * tone then silence); mock speech-to-text returns the Hindi digital-arrest story.
 */
const fakeMic = [
  "--use-fake-ui-for-media-stream",
  "--use-fake-device-for-media-stream",
  `--use-file-for-fake-audio-capture=${path.resolve("e2e/fixtures/hindi-digital-arrest.wav")}`,
  "--autoplay-policy=no-user-gesture-required",
];

const nokeys = process.env.E2E_MODE === "nokeys";

export default defineConfig({
  testDir: "e2e",
  grep: nokeys ? /@nokeys/ : undefined,
  grepInvert: nokeys ? undefined : /@nokeys/,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    permissions: ["microphone"],
    launchOptions: { args: fakeMic },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } },
    { name: "pixel", use: { ...devices["Pixel 7"] }, grep: nokeys ? /$^/ : /@mobile|@smoke/ },
    // iPhone layout in Chromium (WebKit has no fake microphone); Safari-only bits are covered by UA checks.
    { name: "iphone", use: { ...devices["iPhone 15"], browserName: "chromium", defaultBrowserType: "chromium" }, grep: nokeys ? /$^/ : /@mobile|@smoke/ },
  ],
});
