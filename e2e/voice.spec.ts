import { expect, test } from "@playwright/test";
import { quietPage } from "./helpers";

test.beforeEach(({ page }) => quietPage(page));

test("@smoke speak with the fake mic: red → green → checking → verdict with decision panel", async ({ page }, info) => {
  await page.goto("/");
  const button = page.getByTestId("kavach-button");
  await expect(button).toHaveAttribute("data-state", "idle");
  await page.getByRole("button", { name: /start speaking/i }).click();
  await expect(button).toHaveAttribute("data-state", "listening");
  // The fixture goes quiet after ~4 s, so recording stops itself after ~2 s of silence.
  const sheet = page.getByTestId("result-sheet");
  await expect(sheet).toBeVisible({ timeout: 25_000 });
  await expect(sheet.getByRole("heading").first()).toBeVisible();
  await expect(sheet).toContainText("You said");
  await expect(sheet).toContainText("CBI");
  await expect(sheet.getByRole("button", { name: /not what I said/i })).toBeVisible();
  await expect(sheet.getByRole("link", { name: /1930/ }).first()).toHaveAttribute("href", "tel:1930");
  await expect(sheet.getByTestId("decision-panel")).toHaveAttribute("open", "");
  await expect(sheet.getByRole("button", { name: /slower/i })).toHaveCount(0);
  await expect(sheet.getByRole("link", { name: /whatsapp/i })).toHaveCount(0);
  await expect(sheet.getByTestId("related-news")).toHaveCount(0);

  if (info.project.name !== "desktop") {
    // Bottom sheet on phones: anchored to the bottom edge.
    const box = (await sheet.boundingBox())!;
    const vh = page.viewportSize()!.height;
    expect(Math.abs(box.y + box.height - vh)).toBeLessThan(4);
  }

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: /Scam|Result/i }).first()).toBeVisible();
});

test("while checking, only the progress text shows (not the rotating 'Ask' words)", async ({ page }) => {
  // Hold the check response so the processing state lasts long enough to look at.
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/check", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/");
  const button = page.getByTestId("kavach-button");
  await expect(page.getByTestId("progress-caption")).toHaveCount(0);
  await page.getByRole("button", { name: /start speaking/i }).click();
  await expect(button).toHaveAttribute("data-state", "processing", { timeout: 25_000 });
  const caption = page.getByTestId("progress-caption");
  await expect(caption).toBeVisible();
  await expect(caption).toHaveText(/Understanding|Checking/);
  await expect(page.locator('[lang="hi"]', { hasText: "पूछिए" })).toHaveCount(0);
  release();
  await expect(page.getByTestId("result-sheet")).toBeVisible({ timeout: 25_000 });
});

test("the card follows the site language: switch to Hindi and back to English", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /start speaking/i }).click();
  const sheet = page.getByTestId("result-sheet");
  await expect(sheet).toBeVisible({ timeout: 25_000 });
  const verdict = page.locator("#result-verdict");
  await expect(verdict).toHaveAttribute("lang", "en");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  await page.getByRole("button", { name: /\(English\)/ }).click();
  await page.getByRole("option", { name: /हिन्दी/ }).click();
  const reopen = page.getByRole("button", { name: /यह स्कैम है/ });
  await expect(reopen).toBeVisible(); // translated while the card was closed
  await reopen.click();
  await expect(verdict).toHaveAttribute("lang", "hi");
  await expect(verdict).toContainText("यह स्कैम है");
  await expect(page.getByTestId("card-translating")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /\(Hindi\)/ }).click();
  await page.getByRole("option", { name: /English/ }).click();
  await page.getByRole("button", { name: /This is a scam/ }).click();
  await expect(verdict).toHaveAttribute("lang", "en");
  await expect(verdict).toContainText("This is a scam");
});

test("tapping again stops the recording early", async ({ page }) => {
  await page.goto("/");
  const button = page.getByTestId("kavach-button");
  await page.getByRole("button", { name: /start speaking/i }).click();
  await expect(button).toHaveAttribute("data-state", "listening");
  await page.waitForTimeout(2_500);
  await page.getByRole("button", { name: /stop recording/i }).click();
  await expect(page.getByTestId("result-sheet")).toBeVisible({ timeout: 20_000 });
});

test("screenshot upload: preview, then speak, then verdict shows the screenshot", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles("e2e/fixtures/whatsapp-chat.png");
  await expect(page.getByTestId("screenshot-preview")).toBeVisible();
  await page.getByRole("button", { name: /start speaking/i }).click();
  const sheet = page.getByTestId("result-sheet");
  await expect(sheet).toBeVisible({ timeout: 25_000 });
  await expect(sheet.getByRole("img", { name: /screenshot/i })).toBeVisible();
});

test("a wrong file type is refused", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByText("Please choose a PNG, JPEG or WebP image.")).toBeVisible();
});

test("live site, not the full-access login: the mic asks to log in and records nothing (D-84)", async ({ page }) => {
  await page.route("**/api/status", async (route) => {
    const res = await route.fetch();
    const s = await res.json();
    await route.fulfill({ response: res, json: { ...s, locked: true, demoMode: true, voice: { ...s.voice, ready: false } } });
  });
  let checks = 0;
  await page.route("**/api/check", (route) => (checks++, route.abort()));
  await page.goto("/");
  const button = page.getByTestId("kavach-button");
  await expect(button).toHaveAttribute("data-state", "idle");
  await page.getByRole("button", { name: /start speaking/i }).click();
  const alert = page.getByRole("alert").filter({ hasText: "log in with the details you were given" });
  await expect(alert).toBeVisible();
  await expect(alert.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  await expect(button).toHaveAttribute("data-state", "idle");
  expect(checks).toBe(0);
});
