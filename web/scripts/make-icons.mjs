// Renders the PWA icons (PNG) from the Kavach shield SVG with Playwright's Chromium.
// Run from the repo root: node web/scripts/make-icons.mjs  (output is committed).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../public/icons");
const svg = fs.readFileSync(path.resolve(here, "../src/assets/kavach-icon.svg"), "utf8");
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

// pad = share of the canvas left around the shield. Maskable icons keep the
// mark inside the central 80% safe zone and fill the whole square.
const icons = [
  { file: "icon-192.png", size: 192, pad: 0.14, radius: 0.22 },
  { file: "icon-512.png", size: 512, pad: 0.14, radius: 0.22 },
  { file: "maskable-512.png", size: 512, pad: 0.26, radius: 0 },
  { file: "apple-touch-icon.png", size: 180, pad: 0.16, radius: 0 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const i of icons) {
  await page.setViewportSize({ width: i.size, height: i.size });
  const inner = Math.round(i.size * (1 - 2 * i.pad));
  await page.setContent(`<html><body style="margin:0;background:transparent">
    <div style="width:${i.size}px;height:${i.size}px;display:grid;place-items:center;border-radius:${i.radius * 100}%/${i.radius * 100}%;
      background:radial-gradient(circle at 50% 35%,#1b2140 0%,#070b16 70%)">
      <img src="${dataUrl}" width="${inner}" height="${inner}"/>
    </div></body></html>`);
  await page.screenshot({ path: path.join(out, i.file), omitBackground: true });
  console.log("wrote", i.file);
}
await browser.close();
