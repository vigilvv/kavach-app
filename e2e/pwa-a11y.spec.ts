import { expect, test } from "@playwright/test";
import { expectAccessible, expectNoHorizontalScroll, quietPage } from "./helpers";

test.beforeEach(({ page }) => quietPage(page));

test("@mobile manifest, icons and service worker", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({ short_name: "Kavach", display: "standalone", start_url: "/" });
  expect(manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}/${i.purpose}`)).toEqual(["192x192/any", "512x512/any", "512x512/maskable"]);
  for (const i of manifest.icons) expect((await request.get(i.src)).headers()["content-type"]).toBe("image/png");
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(new URL(scope).pathname).toBe("/");
});

test("@mobile offline: page still opens from the service worker with saved trends", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.locator("#trending").getByTestId("scam-card")).toHaveCount(5);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("offline-banner")).toBeVisible();
  await expect(page.locator("#trending").getByTestId("scam-card")).toHaveCount(5);
  await page.getByRole("button", { name: /start speaking/i }).click();
  await expect(page.getByText(/You're offline\. Connect/)).toBeVisible();
  await context.setOffline(false);
});

for (const path of ["/", "/scams", "/insights", "/login", "/register"]) {
  test(`@smoke accessibility and layout: ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);
  });
}

test("accessibility with the result sheet open", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /start speaking/i }).click();
  await expect(page.getByTestId("result-sheet")).toBeVisible({ timeout: 25_000 });
  await page.waitForTimeout(500);
  await expectAccessible(page);
});

test("@mobile Tamil and Urdu pages fit a 320 px phone", async ({ browser }) => {
  for (const lang of ["ta", "ur"]) {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true });
    await ctx.addInitScript((l) => localStorage.setItem("kavach.lang", l), lang);
    const page = await ctx.newPage();
    for (const path of ["/", "/scams", "/insights"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expectNoHorizontalScroll(page);
    }
    await ctx.close();
  }
});
