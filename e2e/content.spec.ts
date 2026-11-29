import { expect, test } from "@playwright/test";
import { apiCheck, quietPage } from "./helpers";

test.beforeEach(({ page }) => quietPage(page));

const counts = async (page: import("@playwright/test").Page) =>
  (await page.getByTestId("scam-count").allTextContents()).map((t) => Number(t.replace(/[^\d]/g, "")));

test("@smoke trending: 5 cards with counts, expandable, 'See all' opens /scams", async ({ page }) => {
  await page.goto("/");
  const cards = page.locator("#trending").getByTestId("scam-card");
  await expect(cards).toHaveCount(5);
  const c = await counts(page);
  expect(c.every((n) => n >= 0)).toBe(true);
  expect([...c].sort((a, b) => b - a)).toEqual(c);
  await page.getByRole("link", { name: /See all scams/ }).click();
  await expect(page).toHaveURL(/\/scams$/);
});

test("/scams: time range and topic filters change counts and list", async ({ page }) => {
  await page.goto("/scams");
  const list = page.getByTestId("scam-list").getByTestId("scam-card");
  await expect(list).toHaveCount(14);
  const today = (await counts(page)).reduce((a, b) => a + b, 0);
  await page.getByRole("tab", { name: "This year" }).click();
  await expect.poll(async () => (await counts(page)).reduce((a, b) => a + b, 0)).toBeGreaterThan(today);
  const first = page.getByTestId("topic-chips").getByRole("button").nth(1);
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => list.count()).toBeLessThan(14);
});

test("@smoke news: cards show an image or placeholder; AI summary drawer opens", async ({ page }) => {
  await page.goto("/");
  const cards = page.locator("#news").getByTestId("news-card");
  await expect(cards.first()).toBeVisible();
  const n = await cards.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    await expect(cards.nth(i).locator('[data-testid="news-thumb"], [data-testid="news-placeholder"]')).toHaveCount(1);
  }
  await cards.first().getByTestId("news-summary-button").click();
  const drawer = page.getByTestId("news-drawer");
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
});

test("/insights shows real checks and service health", async ({ page }) => {
  await page.goto("/");
  await apiCheck(page, "Caller says he is from CBI and I am under digital arrest, must transfer money");
  // /api/insights caches totals for 15 s, so reload until the new check shows.
  await expect(async () => {
    await page.goto("/insights");
    await expect(page.getByTestId("tile-checks")).not.toHaveText(/^\D*0$/, { timeout: 2_000 });
  }).toPass({ timeout: 25_000 });
  await expect(page.getByTestId("provider-table")).toBeVisible();
  await page.getByRole("tab", { name: "Last 7 days" }).click();
  await expect(page.getByRole("heading", { name: "Checks over time" })).toBeVisible();
});

test("language selector switches the site to Hindi and Urdu goes right-to-left", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /\(English\)/ }).click();
  await page.getByRole("option", { name: /हिन्दी/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Kavach");
  await page.getByRole("button", { name: /\(Hindi\)/ }).click();
  await page.getByRole("option", { name: /اردو/ }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});
