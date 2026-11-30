import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** WCAG 2.1 AA scan; the rotating "Ask" caption is decorative (aria-hidden) and mid-fade frames fool the contrast check. */
export async function expectAccessible(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude('[aria-hidden="true"]').analyze();
  const summary = r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`);
  expect(summary, "axe violations").toEqual([]);
}

/** No sideways scrolling on the page. */
export async function expectNoHorizontalScroll(page: Page) {
  const { sw, w } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: document.documentElement.clientWidth }));
  expect(sw, "page scroll width").toBeLessThanOrEqual(w);
}

/** Dismiss the judge note / install card so they don't cover buttons on small screens. */
export async function quietPage(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("kavach.install.dismissed", "1");
      localStorage.setItem("kavach.lang", "en");
    } catch {
      /* ignore */
    }
  });
}

/** One anonymous check through the API (browser-text path), e.g. to have something on /insights. */
export async function apiCheck(page: Page, text: string) {
  const base = new URL(page.url() === "about:blank" ? (process.env.E2E_BASE_URL ?? "http://localhost:3000") : page.url()).origin;
  const res = await page.request.post("/api/check", { multipart: { text, uiLang: "en" }, headers: { Origin: base } });
  expect(res.status()).toBe(200);
  return res.json();
}
