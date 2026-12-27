/**
 * Measures how smoothly the map pans and zooms, in every theme.
 * Build first with "npx vite build --mode test --outDir tests/build", then run
 * "npm run measure-frames". Add theme ids to measure only those.
 *
 * The gestures run inside the page, one step per frame, with the browser's frame
 * limit off. "Frame" is therefore what each one really costs from start to
 * finish, graphics chip included: 16.7 ms or less is a steady 60 fps, and 41.7
 * is 24 fps. (With the limit on, Chrome drops to 30 fps on a low battery, which
 * hides the answer.) "Work" is the page's own share of it.
 */
import { chromium } from "@playwright/test";
import { preview } from "vite";

const DEVICES = [
  { name: "laptop", width: 1440, height: 900, density: 2, slowdown: 1 },
  { name: "laptop, 4x slower", width: 1440, height: 900, density: 2, slowdown: 4 },
  { name: "phone, 4x slower", width: 390, height: 844, density: 3, slowdown: 4 },
  { name: "phone, 6x slower", width: 390, height: 844, density: 3, slowdown: 6 },
];
const FRAMES = 120;

/** Runs in the page: pans or zooms for some frames and gives their lengths. */
function gesture([kind, frames]) {
  const map = document.querySelector(".map-overlay");
  const [x, y] = [innerWidth / 2, innerHeight / 2];
  const send = (target, Type, type, more) =>
    target.dispatchEvent(
      new Type(type, {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: x,
        clientY: y,
        ...more,
      })
    );
  return new Promise((done) => {
    const times = [];
    const work = [];
    const painted = new MessageChannel(); // arrives just after the paint
    let startedAt = 0;
    painted.port1.onmessage = () => work.push(performance.now() - startedAt);
    let last = null;
    let left = 0;
    if (kind === "pan") send(map, MouseEvent, "mousedown", { buttons: 1 });
    const step = (time) => {
      startedAt = performance.now();
      painted.port2.postMessage(null);
      if (last !== null) times.push(time - last);
      last = time;
      const i = times.length;
      if (i >= frames) {
        if (kind === "pan") send(window, MouseEvent, "mouseup", {});
        done({ times, work });
        return;
      }
      if (kind === "pan") {
        left += i % 90 < 45 ? 14 : -14;
        send(window, MouseEvent, "mousemove", {
          buttons: 1,
          clientX: x + left,
          clientY: y + left * 0.6,
        });
      } else {
        send(map, WheelEvent, "wheel", { deltaY: i % 120 < 60 ? -14 : 14 });
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

function summarise(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (share) => sorted[Math.floor((sorted.length - 1) * share)];
  return [at(0.5), at(0.95), at(1)].map((ms) => ms.toFixed(1)).join(" / ");
}

const { themes } = await import("../src/theme/themes.js");
const asked = process.argv.slice(2);
const themeIds = asked.length > 0 ? asked : Object.keys(themes);
const server = await preview({
  build: { outDir: "tests/build" },
  preview: { port: 4188 },
  logLevel: "error",
});
const browser = await chromium.launch({
  channel: "chromium",
  args: ["--disable-gpu-vsync", "--disable-frame-rate-limit"],
});

for (const device of DEVICES) {
  console.log(`\n${device.name}: ms per frame, median / 95% / worst`);
  for (const themeId of themeIds) {
    const context = await browser.newContext({
      viewport: { width: device.width, height: device.height },
      deviceScaleFactor: device.density,
    });
    const page = await context.newPage();
    await page.addInitScript(
      (id) => localStorage.setItem("west-end-theme", id),
      themeId
    );
    // Without waiting for the web fonts, which can be slow and don't matter here.
    await page.goto("http://localhost:4188", { waitUntil: "commit" });
    await page.locator(".map-base.is-ready").waitFor();
    await page.waitForTimeout(1200);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: device.slowdown });
    const results = [];
    for (const kind of ["pan", "zoom"]) {
      const { times, work } = await page.evaluate(gesture, [kind, FRAMES]);
      results.push(`${kind}: frame ${summarise(times)}, work ${summarise(work)}`);
      await page.waitForTimeout(400);
    }
    console.log(`  ${themeId.padEnd(16)} ${results.join(" | ")}`);
    await context.close();
  }
}
await browser.close();
await server.close();
