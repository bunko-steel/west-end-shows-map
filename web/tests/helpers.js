import fs from "node:fs";
import { expect } from "@playwright/test";

export const readData = (name) =>
  JSON.parse(
    fs.readFileSync(new URL(`../../data/${name}.json`, import.meta.url), "utf-8")
  );
export const theatres = readData("theatres");
export const { stations } = readData("tubeData");
const { bounds } = readData("mapData");

// Worked out from the data file here, not taken from the app being tested.
const METRES_PER_DEGREE = (6371000 * Math.PI) / 180;
const middleLat = ((bounds.minLat + bounds.maxLat) / 2) * (Math.PI / 180);
export const world = {
  width:
    (bounds.maxLng - bounds.minLng) * METRES_PER_DEGREE * Math.cos(middleLat),
  height: (bounds.maxLat - bounds.minLat) * METRES_PER_DEGREE,
};

export const project = ({ lat, lng }) => ({
  x: ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * world.width,
  y: (bounds.maxLat - lat) * METRES_PER_DEGREE,
});

/**
 * Today's shows change every week, so tests that name one use these instead:
 * a copy of the listings from December 2026. Real ones: listings.spec.js.
 */
const SAMPLE = JSON.parse(
  fs.readFileSync(new URL("./sampleListings.json", import.meta.url), "utf-8")
).shows;
export const sampleListings = theatres.map(
  ({ id }) =>
    SAMPLE.find((show) => show.theatreId === id) ??
    { theatreId: id, showName: null, type: null, status: null }
);

/**
 * Swaps the listings in the built site for the sample ones, before the page
 * opens. `names` gives some theatres another show: { lyceum: "Cats" }.
 */
export async function useSampleListings(page, names = {}) {
  const listings = sampleListings.map((show) => ({
    ...show,
    showName: names[show.theatreId] ?? show.showName,
  }));
  const assets = new URL("./build/assets/", import.meta.url);
  const real = /shows:\[\{theatreId:.*?\}\]/s;
  for (const name of fs.readdirSync(assets).filter((n) => n.endsWith(".js"))) {
    const code = fs.readFileSync(new URL(name, assets), "utf-8");
    if (!real.test(code)) continue;
    const body = code.replace(real, () => `shows:${JSON.stringify(listings)}`);
    await page.route(`**/assets/${name}`, (route) =>
      route.fulfill({ contentType: "text/javascript", body })
    );
    return;
  }
  throw new Error("Couldn't find the listings in the built site");
}

/** Chooses a theme before the page opens, as if it had been saved earlier. */
export const setTheme = (page, id) =>
  page.addInitScript((theme) => {
    localStorage.setItem("west-end-theme", theme);
  }, id);

/** Waits until the map is as sharp as it gets, with nothing left to draw. */
export async function waitForMap(page) {
  await nextFrame(page); // a move only reaches the map on the next frame
  await page.waitForFunction(() => window.__mapPainter.getState().isResting);
}

/** Moves the map straight to a world point, at a scale in pixels per metre. */
export const showPlace = (page, { x, y }, k) =>
  page.evaluate(([point, k]) => window.__mapCamera.show(point, k), [{ x, y }, k]);

export async function openMap(page) {
  await page.goto("/");
  await expect(page.locator(".map-base.is-ready")).toBeAttached();
  // Fonts arrive after the page does (see index.html).
  await page.waitForFunction(() => document.fonts.size > 0);
  await page.evaluate(() => document.fonts.ready);
}

export const getCamera = (page) =>
  page.evaluate(() => window.__mapCamera.getState());

export async function getCentre(page) {
  const { view, size } = await getCamera(page);
  return {
    x: (size.width / 2 - view.x) / view.k,
    y: (size.height / 2 - view.y) / view.k,
    k: view.k,
  };
}

/** Waits for the next painted frame, when the canvas is up to date. */
export const nextFrame = (page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done))
      )
  );

/**
 * Checks every resize just before the browser paints it, which is when a blank
 * or stretched map would show. Returns a function giving the faults found.
 */
export async function watchResizes(page) {
  await page.evaluate(() => {
    window.__resizes = { count: 0, faults: [] };
    const map = document.querySelector(".map-overlay");
    // Added after the app's own observer, so it runs straight after it.
    new ResizeObserver(() => {
      const { count, faults } = window.__resizes;
      window.__resizes.count = count + 1;
      const { clientWidth: width, clientHeight: height } = map;
      const canvas = document.querySelector(".map-base canvas");
      const { ratio } = window.__mapPainter.getState();
      const fits =
        canvas.width === Math.round(width * ratio) &&
        canvas.height === Math.round(height * ratio);
      const { data } = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height);
      if (!fits) faults.push(`${width}x${height}: canvas has the wrong size`);
      // An empty map is one flat colour. A drawn one has streets and grain.
      const isFlat = data.every((v, i) => v === data[i % 4]);
      if (isFlat) faults.push(`${width}x${height}: blank`);
    }).observe(map);
  });
  return () => page.evaluate(() => window.__resizes);
}

/** The map coverage rule, plus a look at the actual pixels along each edge. */
export async function expectCovered(page, where) {
  await nextFrame(page);
  const { view, size } = await getCamera(page);
  const viewport = page.viewportSize();
  expect(size.width, `${where}: map width`).toBe(viewport.width);
  expect(size.height, `${where}: map height`).toBe(viewport.height);

  const slack = 0.01; // metres, for rounding
  const left = -view.x / view.k;
  const top = -view.y / view.k;
  expect(left, `${where}: left`).toBeGreaterThanOrEqual(-slack);
  expect(top, `${where}: top`).toBeGreaterThanOrEqual(-slack);
  expect(left + size.width / view.k, `${where}: right`).toBeLessThanOrEqual(
    world.width + slack
  );
  expect(top + size.height / view.k, `${where}: bottom`).toBeLessThanOrEqual(
    world.height + slack
  );

  // The map must be drawn along every edge. Undrawn, it is black or the plain
  // land colour. Another flat colour is only the soft overview, much enlarged.
  const isDrawn = await page.evaluate(() => {
    const canvas = document.querySelector(".map-base canvas");
    const { width: w, height: h } = canvas;
    const ctx = canvas.getContext("2d");
    const band = 24;
    const { background } = window.__mapPainter.getState();
    const land = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
    const isUndrawn = (piece) =>
      [land, [0, 0, 0]].some((colour) =>
        piece.every((v, i) => i % 4 === 3 || v === colour[i % 4])
      );
    const check = (...area) => {
      const { data } = ctx.getImageData(...area);
      // In pieces, so a gap can't hide behind the rest of the edge.
      const length = Math.ceil(data.length / 4 / 12) * 4;
      return Array.from({ length: 12 }, (_, i) =>
        data.slice(i * length, (i + 1) * length)
      ).every((piece) => !isUndrawn(piece));
    };
    return {
      top: check(0, 0, w, band),
      bottom: check(0, h - band, w, band),
      left: check(0, 0, band, h),
      right: check(w - band, 0, band, h),
    };
  });
  expect(isDrawn, `${where}: map drawn at every edge`).toEqual({
    top: true,
    bottom: true,
    left: true,
    right: true,
  });
}

export async function expectNoSidewaysScroll(page) {
  const overflow = await page.evaluate(() => {
    window.scrollTo(200, 200);
    const root = document.documentElement;
    return {
      extraWidth: root.scrollWidth - root.clientWidth,
      scrolled: [window.scrollX, window.scrollY],
      mapScrolled: document.querySelector(".map-view").scrollLeft,
    };
  });
  expect(overflow).toEqual({ extraWidth: 0, scrolled: [0, 0], mapScrolled: 0 });
}

/** A point halfway down the rope, wherever it has swung to. */
export const ropePoint = (page) =>
  page.locator(".tassel-grab").evaluate((path) => {
    const middle = path.getPointAtLength(path.getTotalLength() / 2);
    const { x, y } = middle.matrixTransform(path.getScreenCTM());
    return { x, y };
  });

/** Takes hold of the rope with the mouse, trying again if it swung away. */
export async function grabRope(page) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const point = await ropePoint(page);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await nextFrame(page);
    if (await page.locator(".drawer.is-dragging").count()) return point;
    await page.mouse.up();
  }
  throw new Error("Couldn't take hold of the rope");
}

/** Waits until the drawer has been the same height for several frames. */
export const waitForDrawer = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const reveal = document.querySelector(".drawer-reveal");
        let last = null;
        let same = 0;
        const check = () => {
          same = reveal.style.height === last ? same + 1 : 0;
          last = reveal.style.height;
          if (same === 6) done();
          else requestAnimationFrame(check);
        };
        check();
      })
  );

/** Everything visible stays on screen, and none of it overlaps. */
export async function expectTidyLayout(page, where) {
  // Wait for the drawer and card to finish moving.
  await waitForDrawer(page);
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((animation) => animation.playState === "finished")
  );
  const boxes = await page.evaluate(() => {
    const found = {};
    const selectors = {
      title: ".map-title",
      drawer: ".drawer",
      tassel: ".tassel",
      card: ".map-card",
      credit: ".map-credit",
      note: ".filter-note:not(:has(p:empty))",
    };
    for (const [name, selector] of Object.entries(selectors)) {
      const element = document.querySelector(selector);
      if (!element || getComputedStyle(element).opacity === "0") continue;
      if (getComputedStyle(element).visibility === "hidden") continue;
      const { left, top, right, bottom } = element.getBoundingClientRect();
      found[name] = { left, top, right, bottom };
    }
    return found;
  });
  const { width, height } = page.viewportSize();
  for (const [name, box] of Object.entries(boxes)) {
    const isInside =
      box.left >= 0 &&
      box.top >= 0 &&
      box.right <= width &&
      box.bottom <= height;
    expect(isInside, `${where}: ${name} on screen ${JSON.stringify(box)}`).toBe(
      true
    );
  }
  const names = Object.keys(boxes);
  for (const [i, a] of names.entries()) {
    for (const b of names.slice(i + 1)) {
      if (a === "drawer" && b === "tassel") continue; // it hangs from there
      const [p, q] = [boxes[a], boxes[b]];
      const overlap =
        p.left < q.right &&
        q.left < p.right &&
        p.top < q.bottom &&
        q.top < p.bottom;
      expect(overlap, `${where}: ${a} overlaps ${b}`).toBe(false);
    }
  }
}

export const saveScreenshot = (page, name) =>
  page.screenshot({ path: `tests/screenshots/${name}.png` });

/** Opens the card the way a keyboard user would. Works at any zoom. */
export async function openCard(page, name = "Lyceum Theatre") {
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".has-open-card")).toBeVisible();
}

export async function openDrawer(page) {
  await page.getByRole("button", { name: "Explore" }).click();
  await expect(
    page.getByRole("button", { name: "Explore", expanded: true })
  ).toBeVisible();
}

/**
 * The chosen theatre or station and its label: whether all of it is on screen,
 * and what covers any of it.
 */
export const inspectChosen = (page) =>
  page.evaluate(() => {
    const parts = document.querySelectorAll(
      ".chosen-label, .chosen-building .icon-roof, .chosen-building .icon-step, " +
        ".station[data-highlighted] .station-dot"
    );
    const boxes = [...parts].map((part) => part.getBoundingClientRect());
    const covers = [
      ".drawer",
      ".tassel",
      ".map-title",
      ".map-card",
      ".filter-note:not(:has(p:empty))",
    ].filter((selector) => {
      const element = document.querySelector(selector);
      if (!element || getComputedStyle(element).opacity === "0") return false;
      if (getComputedStyle(element).visibility === "hidden") return false;
      const other = element.getBoundingClientRect();
      return boxes.some(
        (box) =>
          box.left < other.right &&
          other.left < box.right &&
          box.top < other.bottom &&
          other.top < box.bottom
      );
    });
    const isInside =
      boxes.length > 1 &&
      boxes.every(
        (box) =>
          box.left >= 0 &&
          box.top >= 0 &&
          box.right <= innerWidth &&
          box.bottom <= innerHeight
      );
    return { covers, isInside };
  });

/** Nothing cut off, squashed, too small, or hidden behind something else. */
export async function expectSoundTicket(page, where) {
  const faults = await page.evaluate(() => {
    const found = [];
    const ticket = document.querySelector(".ticket");
    const outer = ticket.getBoundingClientRect();
    const parts = ticket.querySelectorAll("*:not(svg *)");
    for (const el of parts) {
      if (el.getClientRects().length === 0) continue; // not shown
      const name = `${el.tagName} .${el.className}`;
      const box = el.getBoundingClientRect();
      const isClose = el.closest(".ticket-close");
      const isInside =
        box.left >= outer.left - 1 &&
        box.right <= outer.right + 1 &&
        box.top >= outer.top - 1 &&
        box.bottom <= outer.bottom + 1;
      if (!isInside && !isClose) found.push(`${name} sticks out`);
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
        found.push(`${name} is cut off sideways`);
      }
      if (parseFloat(getComputedStyle(el).fontSize) < 12) {
        found.push(`${name} is under 12px`);
      }
    }
    // Wrapped tightly, a long word can still run out of the panel.
    const info = ticket.querySelector(".ticket-info").getBoundingClientRect();
    for (const el of ticket.querySelectorAll(".ticket-info > *")) {
      const range = document.createRange();
      range.selectNodeContents(el);
      if (range.getBoundingClientRect().right > info.right) {
        found.push(`"${el.textContent}" runs out of the panel`);
      }
    }
    // The typographic design: inside its frame.
    const poster = ticket.querySelector(".ticket-poster");
    const frame = poster?.getBoundingClientRect();
    for (const el of poster?.children ?? []) {
      const { top, bottom, height } = el.getBoundingClientRect();
      if (height && (top < frame.top + 12 || bottom > frame.bottom - 12)) {
        found.push(`"${el.textContent}" runs over the frame`);
      }
    }
    for (const el of ticket.querySelectorAll(".ticket-poster strong, h2")) {
      for (const word of el.textContent.matchAll(/[^\s-]+/g)) {
        const range = document.createRange();
        range.setStart(el.firstChild, word.index);
        range.setEnd(el.firstChild, word.index + word[0].length);
        if (range.getClientRects().length > 1) {
          found.push(`"${word[0]}" is split in two`);
        }
      }
    }
    const close = ticket.querySelector(".ticket-close");
    const { x, y, width, height } = close.getBoundingClientRect();
    const top = document.elementFromPoint(x + width / 2, y + height / 2);
    if (!close.contains(top)) found.push("the close button is covered");
    if (width < 44 || height < 44) found.push("the close button is small");
    return found;
  });
  expect(faults, where).toEqual([]);

  const { width, height } = page.viewportSize();
  const card = await page.locator(".ticket").boundingBox();
  const share = (card.width * card.height) / (width * height);
  expect(share, `${where}: share of the window`).toBeLessThan(0.45);
}
