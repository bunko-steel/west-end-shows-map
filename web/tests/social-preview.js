/**
 * Remakes public/social-preview.png from the real site.
 * Start the site with "npm run dev" first, then run "npm run social-preview".
 */
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:5173";
const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(url);
await page.locator('[data-theme="opening-night"] .map-base.is-ready').waitFor();
await page.waitForFunction(() => document.fonts.size > 0);
await page.evaluate(() => document.fonts.ready);
await page.getByRole("button", { name: /^Lyceum Theatre/ }).focus();
await page.keyboard.press("Enter");
// Drop the focus ring, so the marker shows as simply selected.
await page.evaluate(() => document.activeElement.blur());
await page.waitForTimeout(1500); // fades, and the rope coming to rest
await page.screenshot({ path: "public/social-preview.png" });
await browser.close();
