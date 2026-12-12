import { expect, test } from "@playwright/test";
import { quietPage } from "./helpers";

test.beforeEach(({ page }) => quietPage(page));

test("wrong password is rejected", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Username").fill("nobody_here");
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await page.getByTestId("auth-form").getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Wrong username or password.")).toBeVisible();
});

const newName = () => `e2e_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

test("@smoke register → My checks → log out; cookie is httpOnly", async ({ page, context }) => {
  await page.goto("/register");
  await page.getByLabel("Username").fill(newName());
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-42");
  await page.getByTestId("auth-form").getByRole("button", { name: "Create account" }).click();
  const menu = page.getByTestId("user-menu");
  await expect(menu).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === "kavach_session");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");

  await menu.click();
  await page.getByRole("menuitem", { name: "My checks" }).click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(page.getByRole("heading", { name: "My checks" })).toBeVisible();

  await page.getByTestId("user-menu").click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page.getByTestId("login-link")).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "kavach_session")).toBeUndefined();
});

test("register a new account, check by voice, see it in My checks, delete it", async ({ page }) => {
  const name = newName();
  await page.goto("/register");
  await page.getByLabel("Username").fill(name);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-42");
  await page.getByTestId("auth-form").getByRole("button", { name: "Create account" }).click();
  await expect(page.getByTestId("user-menu")).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: /start speaking/i }).click();
  await expect(page.getByTestId("result-sheet")).toBeVisible({ timeout: 25_000 });

  // The check is logged just after the answer is sent, so reload until it shows.
  const item = page.getByTestId("history-item");
  await expect(async () => {
    await page.goto("/history");
    await expect(item).toHaveCount(1, { timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await expect(item).toContainText("CBI");
  await item.getByTestId("history-delete").click();
  await expect(page.getByTestId("history-item")).toHaveCount(0);
});

test("/history needs login and comes back after it", async ({ page, request, baseURL }) => {
  const name = newName();
  const reg = await request.post("/api/auth/register", { data: { username: name, password: "correct-horse-42" }, headers: { Origin: baseURL! } });
  expect(reg.status()).toBe(201);
  await page.goto("/history");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)history/);
  await page.getByLabel("Username").fill(name);
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-42");
  await page.getByTestId("auth-form").getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/history$/);
});
