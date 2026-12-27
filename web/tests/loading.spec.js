/** The map must always appear, or say that it couldn't and offer to try again. */
import fs from "node:fs";
import http from "node:http";
import { expect, test } from "@playwright/test";
import { themes } from "../src/theme/themes.js";
import {
  expectCovered,
  openCard,
  openDrawer,
  openMap,
  setTheme,
  useSampleListings,
  waitForMap,
} from "./helpers";

const assets = new URL("./build/assets/", import.meta.url);

test("nothing imports the worker's own file, which Safari 18 would run twice", () => {
  const files = fs.readdirSync(assets).filter((name) => name.endsWith(".js"));
  const [worker] = files.filter((name) => name.startsWith("worker-"));
  expect(worker).toBeTruthy();
  const importers = files.filter((name) => {
    const code = fs.readFileSync(new URL(name, assets), "utf-8");
    return new RegExp(`(from|import\\(?)\\s*["'\`]\\./${worker}`).test(code);
  });
  expect(importers).toEqual([]);
});

const LIMIT = 20000;
const tryAgain = (page) => page.getByRole("button", { name: "Try again" });
const mapReady = (page) => page.locator(".map-base.is-ready");
const getStyleId = (page) =>
  page.evaluate(() => window.__mapPainter.getState().styleId);

/** Every file the page needs before the map appears, in the default theme. */
const FILES = {
  "main script": /\/assets\/map-[^/]+\.js/,
  "shared script": /\/assets\/startApp-[^/]+\.js/,
  "main styles": /\/assets\/map-[^/]+\.css/,
  "shared styles": /\/assets\/startApp-[^/]+\.css/,
  "theme script": /\/assets\/opening-night-[^/]+\.js/,
  "theme colours": /\/assets\/theme-[^/]+\.js/,
  "theme styles": /\/assets\/opening-night-[^/]+\.css/,
  worker: /\/assets\/worker-[^/]+\.js/,
  "drawing tools": /\/assets\/tileRenderer-[^/]+\.js/,
  "map style": /\/assets\/mapStyle-[^/]+\.js/,
  "line drawing": /\/assets\/lines-[^/]+\.js/,
  "street data": /\/assets\/mapData-[^/]+\.json/,
  "tube data": /\/assets\/tubeData-[^/]+\.json/,
};
const FAULTS = {
  missing: (route) => route.fulfill({ status: 404, body: "NOT_FOUND" }),
  hanging: () => {}, // never answered
};

/** Returns a function that lets new requests through. Hung ones stay hung. */
async function block(page, file, fault = FAULTS.missing) {
  let isBlocked = true;
  await page
    .context()
    .route(file, (route) => (isBlocked ? fault(route) : route.fallback()));
  return () => (isBlocked = false);
}

/** Counts how often the page itself is opened. */
function countOpenings(page) {
  const seen = { count: 0 };
  page.on("request", (request) => {
    if (request.isNavigationRequest()) seen.count++;
  });
  return seen;
}

async function expectDrawn(page) {
  await expect(mapReady(page)).toBeAttached({ timeout: LIMIT });
  await waitForMap(page);
  await expectCovered(page, "the map");
}

test("the list of files above is complete", async ({ page }) => {
  const asked = [];
  page.on("request", (request) => asked.push(request.url()));
  await openMap(page);
  await waitForMap(page);
  const needed = asked.filter((url) => /\/assets\/.*\.(js|css|json)$/.test(url));
  expect(needed.length).toBeGreaterThanOrEqual(Object.keys(FILES).length);
  const known = Object.values(FILES);
  expect(needed.filter((url) => !known.some((file) => file.test(url)))).toEqual([]);
});

for (const [name, file] of Object.entries(FILES)) {
  for (const [fault, handler] of Object.entries(FAULTS)) {
    test(`${name} ${fault}: the map or Try again within 20 seconds, then it recovers @safari`, async ({
      page,
    }) => {
      test.setTimeout(75000);
      const openings = countOpenings(page);
      const unblock = await block(page, file, handler);
      const start = Date.now();
      await page.goto("/", { waitUntil: "commit" });
      await expect(mapReady(page).or(tryAgain(page))).toBeAttached({
        timeout: LIMIT,
      });
      // By now it has settled: it isn't "taking longer than usual" for ever.
      const settled = page.getByText("couldn’t load").or(mapReady(page));
      await expect(settled.first()).toBeAttached({
        timeout: LIMIT - (Date.now() - start),
      });
      expect(openings.count).toBe(1); // no new version, so no reload
      if (await mapReady(page).count()) {
        await expectDrawn(page); // it got round the fault alone
        return;
      }

      await expect(tryAgain(page)).toBeVisible();
      unblock();
      await tryAgain(page).click();
      await expectDrawn(page);
      await expect(tryAgain(page)).toHaveCount(0);
    });
  }
}

/** Changes what the page's workers do, before any of them starts. */
const changeWorker = (page, change) =>
  page.addInitScript(`{
    const reply = (worker, data) =>
      worker.dispatchEvent(new MessageEvent("message", { data }));
    window.__workers = 0;
    window.Worker = class extends Worker {
      constructor(...args) { super(...args); window.__workers++; }
      postMessage(message, ...rest) {
        const send = () => super.postMessage(message, ...rest);
        (${change})(this, message, send, reply);
      }
    };
  }`);

test("a worker that crashes is replaced once, then the page draws @safari", async ({
  page,
}) => {
  await block(page, FILES.worker, (route) =>
    route.fulfill({ contentType: "text/javascript", body: "throw new Error('x')" })
  );
  await page.goto("/");
  await expectDrawn(page);
});

test("a worker that dies without a word is replaced once, then the page draws", async ({
  page,
}) => {
  await changeWorker(page, (worker, message, send) => {
    if (message.job === "draw") worker.terminate();
    else send();
  });
  await page.goto("/");
  await expectDrawn(page);
  expect(await page.evaluate(() => window.__workers)).toBe(2);
});

test("a worker that can draw nothing, as in Safari 18, is replaced too", async ({
  page,
}) => {
  await changeWorker(page, (worker, message, send, reply) => {
    if (message.job !== "draw") send();
    else setTimeout(() => reply(worker, { id: message.id, step: "tile", error: "x" }));
  });
  await page.goto("/");
  await expectDrawn(page);
});

test("a browser that blocks workers draws in the page", async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw new Error("blocked");
      }
    };
  });
  await page.goto("/");
  await expectDrawn(page);
});

// The tile in the middle of the window is the first to be drawn.
const BAD_TILES = {
  failing: (worker, message, send, reply) => {
    if (message.job === "draw") {
      window.__bad ??= message.details.column + "," + message.details.row;
    }
    const isBad = message.job === "draw" && message.details.k !== 0.56 &&
      window.__bad === message.details.column + "," + message.details.row;
    if (!isBad) send();
    else setTimeout(() => reply(worker, { id: message.id, step: "tile", error: "x" }));
  },
  "never finishing": (worker, message, send, reply) => {
    if (message.job === "draw") {
      window.__bad ??= message.details.column + "," + message.details.row;
    }
    const isBad = message.job === "draw" && message.details.k !== 0.56 &&
      window.__bad === message.details.column + "," + message.details.row;
    if (!isBad) send();
    else setTimeout(() => reply(worker, { id: message.id, isDrawing: true }));
  },
};
for (const [fault, change] of Object.entries(BAD_TILES)) {
  test(`one tile ${fault} doesn't hide the rest of the map`, async ({ page }) => {
    const said = [];
    page.on("console", (message) => said.push(message.text()));
    await changeWorker(page, change);
    await page.goto("/");
    await expectDrawn(page);
    await expect(tryAgain(page)).toHaveCount(0);
    expect(said.join("\n")).toContain("was left out");
    // The soft overview shows where the tile should be.
    const colours = await page.evaluate(() => {
      const canvas = document.querySelector(".map-base canvas");
      const [x, y] = [canvas.width / 2 - 100, canvas.height / 2 - 100];
      const { data } = canvas.getContext("2d").getImageData(x, y, 200, 200);
      return new Set(new Uint32Array(data.buffer)).size;
    });
    expect(colours).toBeGreaterThan(20);
  });
}

test("theatres, search and tickets work while the streets are stuck", async ({
  page,
}) => {
  await useSampleListings(page);
  const unblock = await block(page, FILES["street data"], FAULTS.hanging);
  await page.goto("/");
  await expect(page.getByText("Drawing the streets…")).toBeVisible();
  await expect(page.getByText("taking longer than usual")).toBeVisible({
    timeout: 10000,
  });
  await expect(tryAgain(page)).toBeVisible();
  await openCard(page);
  await openDrawer(page);
  await page.getByRole("combobox").fill("Hamilton");
  await page.keyboard.press("Enter");
  await expect(page.locator(".has-open-card h2")).toHaveText("Hamilton");
  await expect(page.getByText("The streets couldn’t load.")).toBeVisible({
    timeout: 10000,
  });
  unblock();
  await tryAgain(page).click();
  await expectDrawn(page);
  await expect(page.locator(".has-open-card h2")).toHaveText("Hamilton");
});

test("a slow download that keeps arriving isn't cut off", async ({ page }) => {
  test.setTimeout(60000);
  const name = fs.readdirSync(assets).find((file) => /^mapData-/.test(file));
  const body = fs.readFileSync(new URL(name, assets));
  let asked = 0;
  const server = http.createServer(async (request, response) => {
    asked++;
    response.writeHead(200, { "content-type": "application/json" });
    const size = Math.ceil(body.length / 12);
    for (let at = 0; at < body.length; at += size) {
      response.write(body.subarray(at, at + size));
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    response.end();
  });
  await new Promise((resolve) => server.listen(0, resolve));
  await page.route(FILES["street data"], (route) =>
    route.continue({ url: `http://localhost:${server.address().port}/` })
  );
  await page.goto("/");
  await expect(page.getByText("taking longer than usual")).toBeVisible({
    timeout: 10000,
  });
  await expectDrawn(page);
  expect(asked).toBe(1);
  server.close();
});

test("time spent asleep doesn't count as a stall", async ({ page }) => {
  const said = [];
  page.on("console", (message) => said.push(message.text()));
  await page.clock.install();
  await block(page, FILES["street data"], FAULTS.hanging);
  await page.goto("/");
  await expect(page.locator(".map-status")).toContainText("Drawing the streets");
  await page.clock.fastForward("30:00");
  expect(said.filter((text) => text.startsWith("Map:"))).toEqual([]);
  await page.clock.runFor(7000);
  await expect.poll(() => said.join()).toContain("the street data could not load");
});

for (const [id, { label }] of Object.entries(themes)) {
  test(`${label}: if its map style is missing, the old map stays, and Try again works @safari`, async ({
    page,
  }) => {
    const old = id === "opening-night" ? "royal" : "opening-night";
    await setTheme(page, old);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMap(page);
    await waitForMap(page);
    await openDrawer(page);
    const unblock = await block(page, FILES["map style"]);
    await page.getByRole("radio", { name: label }).check();
    await expect(page.getByText("The streets couldn’t load.")).toBeVisible({
      timeout: LIMIT,
    });
    expect(await getStyleId(page)).toBe(old);
    await page.mouse.move(300, 500);
    await page.mouse.down();
    await page.mouse.move(420, 430, { steps: 4 });
    await page.mouse.up();
    await expectCovered(page, "the old map, after a pan");

    unblock();
    await tryAgain(page).click();
    await expect.poll(() => getStyleId(page), { timeout: LIMIT }).toBe(id);
    await expectDrawn(page);
    await expect(tryAgain(page)).toHaveCount(0);
  });

  test(`${label}: if its colours are missing, the old theme stays`, async ({
    page,
  }) => {
    const old = id === "opening-night" ? "royal" : "opening-night";
    await setTheme(page, old);
    await openMap(page);
    await waitForMap(page);
    await openDrawer(page);
    await block(page, new RegExp(`/assets/${id}-[^/]+\\.js`));
    await page.getByRole("radio", { name: label }).check();
    await expect(page.getByText(`${label} couldn’t load.`)).toBeVisible();
    await expect(page.locator(`html[data-theme="${old}"]`)).toBeAttached();
    await expect(page.locator('input[name="theme"]:checked')).toHaveValue(old);
    expect(await getStyleId(page)).toBe(old);
    expect(await page.evaluate(() => localStorage.getItem("west-end-theme"))).toBe(old);
    await expectCovered(page, "the old map");
  });
}

test("a theme whose styles never arrive doesn't freeze the page @safari", async ({
  page,
}) => {
  await openMap(page);
  await waitForMap(page);
  await openDrawer(page);
  await block(page, /\/assets\/royal-[^/]+\.css/, FAULTS.hanging);
  await page.getByRole("radio", { name: "Royal Blue" }).check();
  await expect(page.getByText("Royal Blue couldn’t load.")).toBeVisible({
    timeout: LIMIT,
  });
  await expectDrawn(page);
  await openCard(page);
});

test("choosing another theme gets away from one that is stuck", async ({ page }) => {
  await openMap(page);
  await waitForMap(page);
  await openDrawer(page);
  let blocked = 0;
  await block(page, FILES["map style"], (route) =>
    blocked++ === 0 ? undefined : route.continue()
  );
  await page.getByRole("radio", { name: "Royal Blue" }).check();
  await expect.poll(() => blocked).toBe(1);
  await page.getByRole("radio", { name: "Paper Theatre" }).check();
  await expect.poll(() => getStyleId(page)).toBe("paper-theatre");
  await expectDrawn(page);
});

/* A new version of the site: the page's own HTML names files that are gone. */

const OLD_SCRIPT = "/assets/map-OLD.js";
async function deploy(page, { isStuck = false } = {}) {
  const html = await (await page.request.get("/")).text();
  const old = html.replace(/\/assets\/map-[^/"]+\.js/, OLD_SCRIPT);
  let opened = 0;
  await page.route(/:\d+\/$/, (route) => {
    const isOpening = route.request().isNavigationRequest();
    const isOld = isOpening && (opened++ === 0 || isStuck);
    route.fulfill({ contentType: "text/html", body: isOld ? old : html });
  });
}

test("missing files after a deployment reload the page once, in the same theme @safari", async ({
  page,
}) => {
  const openings = countOpenings(page);
  await page.addInitScript(() => localStorage.setItem("west-end-theme", "royal"));
  await deploy(page);
  await page.goto("/");
  await expectDrawn(page);
  expect(openings.count).toBe(2);
  await expect(page.locator('html[data-theme="royal"]')).toBeAttached();
});

test("if the reload doesn't help, it stops there and offers Try again @safari", async ({
  page,
}) => {
  const openings = countOpenings(page);
  await deploy(page, { isStuck: true });
  await page.goto("/", { waitUntil: "commit" });
  await expect(tryAgain(page)).toBeVisible({ timeout: LIMIT });
  await expect(page.getByText("The streets couldn’t load.")).toBeVisible();
  await page.waitForTimeout(4000);
  expect(openings.count).toBe(2);
});

test("a page left open during a deployment reloads into the theme just chosen", async ({
  page,
}) => {
  const openings = countOpenings(page);
  await openMap(page);
  await waitForMap(page);
  await openDrawer(page);
  await page.route(/\/assets\/royal-/, (route) =>
    openings.count === 1 ? FAULTS.missing(route) : route.continue()
  );
  const html = await (await page.request.get("/")).text();
  const next = html.replace(/(\/assets\/map-[^/"]+\.js)/, "$1?new");
  await page.route(/:\d+\/$/, (route) =>
    route.fulfill({ contentType: "text/html", body: next })
  );
  await page.getByRole("radio", { name: "Royal Blue" }).check();
  await expect(page.locator('html[data-theme="royal"]')).toBeAttached({
    timeout: LIMIT,
  });
  await expectDrawn(page);
  expect(await getStyleId(page)).toBe("royal");
  expect(openings.count).toBe(2);
});

test("the credits page says so too if it can't load", async ({ page }) => {
  const unblock = await block(page, /\/assets\/credits-[^/]+\.js/);
  await page.goto("/credits.html", { waitUntil: "commit" });
  await expect(page.getByText("This page couldn’t load.")).toBeVisible();
  unblock();
  await tryAgain(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
