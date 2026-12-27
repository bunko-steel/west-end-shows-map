import { expect, test } from "@playwright/test";
import {
  expectCovered,
  expectNoSidewaysScroll,
  expectTidyLayout,
  getCamera,
  getCentre,
  nextFrame,
  openCard,
  openDrawer,
  openMap,
  project,
  saveScreenshot,
  showPlace,
  stations,
  theatres,
  useSampleListings,
  waitForMap,
  watchResizes,
  world,
} from "./helpers";

const SIZES = [
  [360, 800],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1080],
  [3440, 1440],
  [5120, 1440],
  [1920, 500],
];

/** Drags the map until it stops moving, then checks which edge it reached. */
async function dragToLimit(page, [dirX, dirY]) {
  const { width, height } = page.viewportSize();
  for (let i = 0; i < 30; i++) {
    const before = (await getCamera(page)).view;
    // Start on the opposite side, clear of the title, drawer and markers.
    await page.mouse.move(width * (0.5 + dirX * 0.2), height * (0.5 + dirY * 0.2));
    await page.mouse.down();
    await page.mouse.move(width * (0.5 - dirX * 0.45), height * (0.5 - dirY * 0.45), {
      steps: 3,
    });
    await page.mouse.up();
    await nextFrame(page);
    const after = (await getCamera(page)).view;
    if (before.x === after.x && before.y === after.y) return;
  }
  throw new Error("The map never reached its pan limit");
}

for (const [width, height] of SIZES) {
  test(`${width}x${height}: map fills the window`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await expectCovered(page, "initial view");
    await expectNoSidewaysScroll(page);
    await expectTidyLayout(page, "initial view");
    await expect(page.locator(".theatre-marker")).toHaveCount(theatres.length);
    await saveScreenshot(page, `${width}x${height}-1-initial`);

    // Limits at a zoomed-in scale first, then at the smallest scale.
    const directions = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
    for (const [edge, direction] of Object.entries(directions)) {
      await dragToLimit(page, direction);
      await expectCovered(page, `pan limit ${edge}`);
      const { view, size } = await getCamera(page);
      const reached = {
        left: view.x,
        top: view.y,
        right: size.width - world.width * view.k - view.x,
        bottom: size.height - world.height * view.k - view.y,
      };
      expect(Math.abs(reached[edge]), `${edge} edge reached`).toBeLessThan(0.01);
    }

    await page.mouse.move(width / 2, height / 2);
    for (let i = 0; i < 25; i++) await page.mouse.wheel(0, 500);
    await expectCovered(page, "minimum zoom");
    const { view } = await getCamera(page);
    expect(view.k).toBeCloseTo(
      Math.max(width / world.width, height / world.height),
      5
    );
    await saveScreenshot(page, `${width}x${height}-2-minimum-zoom`);
    for (const [edge, direction] of Object.entries(directions)) {
      await dragToLimit(page, direction);
      await expectCovered(page, `minimum zoom, pan limit ${edge}`);
    }
    await expectNoSidewaysScroll(page);
  });

  test(`${width}x${height}: card and drawer open`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await openDrawer(page);
    await openCard(page);
    await expectTidyLayout(page, "both open");
    await expectNoSidewaysScroll(page);
    await saveScreenshot(page, `${width}x${height}-3-both-open`);

    // The longest text any card has to hold
    await openCard(page, "Arts Theatre");
    await expectTidyLayout(page, "longest card");
  });
}

// Runs in Safari's engine too. With slow fonts, it once measured the page
// before any styles applied and opened at the wrong zoom.
for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
  test(`${width}x${height}: opens framed on the theatres @safari`, async ({
    page,
  }) => {
    await page.route("https://fonts.googleapis.com/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.continue();
    });
    await page.setViewportSize({ width, height });
    await openMap(page);
    await expectCovered(page, `${width}x${height}`);
    const markers = await page
      .locator(".theatre-marker")
      .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()));
    const visible = markers.filter(
      (m) => m.left > 0 && m.right < width && m.top > 0 && m.bottom < height
    );
    // All but the two at Victoria, spread over most of the width or height. A
    // phone opens closer in instead, so that theatres are big enough to read.
    const isPhone = Math.min(width, height) < 500;
    const least = isPhone ? theatres.length * 0.65 : theatres.length - 2;
    expect(visible.length).toBeGreaterThanOrEqual(least);
    const { view } = await getCamera(page);
    if (isPhone) expect(view.k).toBeCloseTo(0.36, 5);
    const core = visible.filter((m) => m.top < height * 0.9);
    const span = (key) =>
      Math.max(...core.map((m) => m[key])) - Math.min(...core.map((m) => m[key]));
    expect(
      Math.max(span("left") / width, span("top") / height)
    ).toBeGreaterThan(0.6);
  });
}

test("live resize keeps the place, zoom, card and drawer", async ({ page }) => {
  await useSampleListings(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await openDrawer(page);
  await openCard(page);
  await page.mouse.move(600, 300);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -150);
  await page.mouse.down();
  await page.mouse.move(400, 380, { steps: 5 });
  await page.mouse.up();
  await nextFrame(page);
  const start = await getCentre(page);
  const getResizes = await watchResizes(page);

  // Ends where it began, after passing through every awkward shape.
  for (const [width, height] of [...SIZES, [681, 700], [680, 700], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    const where = `resized to ${width}x${height}`;
    await expectCovered(page, where);
    await expectNoSidewaysScroll(page);
    await expectTidyLayout(page, where);
    const now = await getCentre(page);
    expect(now.x, `${where}: centre`).toBeCloseTo(start.x, 0);
    expect(now.y, `${where}: centre`).toBeCloseTo(start.y, 0);
    expect(now.k, `${where}: zoom`).toBeCloseTo(start.k, 5);
    await expect(page.locator(".has-open-card h2")).toHaveText("The Lion King");
    await expect(
      page.getByRole("button", { name: /^Lyceum Theatre/, pressed: true })
    ).toBeAttached();
    await expect(
      page.getByRole("button", { name: "Explore", expanded: true })
    ).toBeVisible();
  }

  // Many small steps, as when dragging the corner of a window.
  for (let width = 1420; width >= 400; width -= 60) {
    await page.setViewportSize({ width, height: 500 + (width % 300) });
  }
  const { count, faults } = await getResizes();
  expect(count).toBeGreaterThan(10);
  expect(faults).toEqual([]);
});

test("markers, labels and tube lines stay lined up", async ({ browser }) => {
  const context = await browser.newContext({ deviceScaleFactor: 2 });
  const page = await context.newPage();
  await openMap(page);
  await openDrawer(page);
  const tube = page.getByRole("switch", { name: "Tube lines" });
  const place = project(stations.find((s) => s.name === "Leicester Square"));
  for (const k of [0.6, 1.3, 5]) {
    await showPlace(page, place, k);
    await waitForMap(page);
    const { view } = await getCamera(page);
    const overlay = await page.locator(".map-marks").evaluate((svg) => {
      const { e, f } = new DOMMatrix(getComputedStyle(svg).transform);
      return { x: e, y: f };
    });
    // Both layers sit on whole pixels, so up to half a one from the camera.
    expect(Math.abs(overlay.x - view.x)).toBeLessThan(0.26);
    expect(Math.abs(overlay.y - view.y)).toBeLessThan(0.26);

    // The map's colour under the middle of each station on screen
    const readStations = () =>
      page.evaluate(() => {
        const ctx = document.querySelector(".map-base canvas").getContext("2d");
        return [...document.querySelectorAll(".station-dot")]
          .map((dot) => dot.getBoundingClientRect())
          .map((box) => [box.x + box.width / 2, box.y + box.height / 2])
          .filter(([x, y]) => x > 0 && y > 0 && x < innerWidth && y < innerHeight)
          .map(([x, y]) => [...ctx.getImageData(x * 2, y * 2, 1, 1).data]);
      });
    const without = await readStations();
    await tube.click();
    await waitForMap(page);
    const withLines = await readStations();
    await tube.click();
    expect(without.length).toBeGreaterThan(0);
    // A line runs exactly beneath every station.
    withLines.forEach((colour, i) => {
      const change = Math.hypot(...colour.map((v, c) => v - without[i][c]));
      expect(change, `station ${i} at ${k}`).toBeGreaterThan(15);
    });

    // A theatre's marker, worked out from its address on the globe.
    const theatre = theatres.find((t) => t.name === "Lyceum Theatre");
    const box = await page
      .getByRole("button", { name: /^Lyceum Theatre/ })
      .locator(".theatre-marker")
      .boundingBox();
    const spot = project(theatre);
    const allowed = k < 1 ? 14 : 1; // crowded markers are nudged apart
    const offBy = Math.hypot(
      box.x + box.width / 2 - (spot.x * view.k + view.x),
      box.y + box.height / 2 - (spot.y * view.k + view.y)
    );
    expect(offBy).toBeLessThan(allowed);
  }

  // Pimlico has nothing near it, so its name must fit.
  await showPlace(page, { x: 2900, y: 5500 }, 0.6);
  await nextFrame(page);
  await expect(page.locator(".station:not(.is-unlabelled)", { hasText: "Pimlico" }))
    .toBeAttached();
  await context.close();
});

test("an extreme window only changes the zoom while it lasts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 700 });
  await openMap(page);
  await page.mouse.move(400, 350);
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 300);
  await nextFrame(page);
  const start = await getCentre(page);

  await page.setViewportSize({ width: 5120, height: 700 });
  await expectCovered(page, "very wide");
  expect((await getCentre(page)).k).toBeGreaterThan(start.k);

  await page.setViewportSize({ width: 800, height: 700 });
  await nextFrame(page);
  expect((await getCentre(page)).k).toBeCloseTo(start.k, 5);
});
