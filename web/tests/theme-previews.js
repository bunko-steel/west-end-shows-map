/**
 * Remakes public/themes/*.webp, the little maps in the theme switcher, from the
 * real site. Run it after adding a theme or changing how one looks:
 * start the site with "npm run dev", then run "npm run theme-previews".
 */
import fs from "node:fs";
import { chromium } from "@playwright/test";
import { themes } from "../src/theme/themes.js";

const url = process.argv[2] ?? "http://localhost:5173";
const folder = new URL("../public/themes/", import.meta.url);

// The Savoy, Waterloo Bridge and the river, in the opening view
const VIEWPORT = { width: 1280, height: 800 };
const CLIP = { x: 936, y: 474, width: 228, height: 96 };
const SCALE = 1.25; // sharp enough for a switcher 95px wide on a phone

const browser = await chromium.launch({ channel: "chromium" });
fs.mkdirSync(folder, { recursive: true });

async function makePreview(id) {
  const page = await browser.newPage({
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
  });
  await page.addInitScript(
    (theme) => localStorage.setItem("west-end-theme", theme),
    id
  );
  await page.goto(url);
  await page.addStyleTag({
    content: `.map-marks text, .station, .map-frame { display: none }`,
  });
  await page.locator(".map-base.is-ready").waitFor();
  await page.waitForTimeout(1500); // the map fades in
  const shot = await page.screenshot({ clip: CLIP });
  // The browser can write WebP, so nothing else needs installing.
  const webp = await page.evaluate(
    async ([png, width, height]) => {
      const blob = await (await fetch(`data:image/png;base64,${png}`)).blob();
      const image = await createImageBitmap(blob, {
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: "high",
      });
      const canvas = Object.assign(document.createElement("canvas"), {
        width,
        height,
      });
      canvas.getContext("2d").drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", 0.86).split(",")[1];
    },
    [shot.toString("base64"), CLIP.width * SCALE, CLIP.height * SCALE]
  );
  fs.writeFileSync(new URL(`${id}.webp`, folder), Buffer.from(webp, "base64"));
  await page.close();
}

await Promise.all(Object.keys(themes).map(makePreview));
await browser.close();
