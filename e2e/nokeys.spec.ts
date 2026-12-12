import { expect, test } from "@playwright/test";
import { quietPage } from "./helpers";

// Run against `docker compose up` with no .env and MOCK_PROVIDERS unset (E2E_MODE=nokeys).
test.describe("@nokeys boot without any keys", () => {
  test.beforeEach(({ page }) => quietPage(page));

  test("main screen loads with the demo-mode banner", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Ask Kavach");
    await expect(page.getByText("Demo mode: API key not set")).toBeVisible();
    await expect(page.getByTestId("kavach-button")).toHaveAttribute("data-state", "idle");
    await expect(page.locator("#trending").getByTestId("scam-card")).toHaveCount(5);
  });

  test("status reports every key as not set", async ({ request }) => {
    const s = await (await request.get("/api/status")).json();
    expect(s.mock).toBe(false);
    expect(s.demoMode).toBe(true);
    expect(s.voice.elevenlabs).toBe("key not set");
    expect(s.llm.writer.state).toBe("key not set");
    expect(s.llm.judges.map((j: { state: string }) => j.state)).toEqual(["key not set", "key not set"]);
  });

  test("a check without keys gives a basic check, never 'safe'", async ({ page }) => {
    await page.goto("/");
    const res = await page.request.post("/api/check", { multipart: { text: "Caller said he is from CBI, I am under digital arrest and must transfer money now", uiLang: "en" }, headers: { Origin: new URL(page.url()).origin } });
    const body = await res.json();
    expect(body.trace.route).toBe("basic");
    expect(["scam", "likely_scam", "unclear"]).toContain(body.verdict);
  });

  test("the demo banner says Kavach is still in development; no credentials on the login page", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("status").filter({ hasText: "still in development" })).toBeVisible();
    await page.goto("/login");
    await expect(page.getByTestId("auth-form")).toBeVisible();
    await expect(page.getByText(/judge/i)).toHaveCount(0);
  });
});
