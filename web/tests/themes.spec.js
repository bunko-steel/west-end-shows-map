/** What every theme must do, whichever it is. Adding one tests it as well. */
import { expect, test } from "@playwright/test";
import { themes } from "../src/theme/themes.js";
import {
  expectCovered,
  getCentre,
  openCard,
  openDrawer,
  openMap,
  project,
  readData,
  saveScreenshot,
  setTheme,
  showPlace,
  theatres,
  useSampleListings,
  waitForDrawer,
  waitForMap,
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
const MAX_SCALE = 5;
const CORNERS = {
  "north-west": { x: 0, y: 0 },
  "north-east": { x: world.width, y: 0 },
  "south-west": { x: 0, y: world.height },
  "south-east": { x: world.width, y: world.height },
};

for (const [id, { label }] of Object.entries(themes)) {
  for (const [width, height] of SIZES) {
    test(`${label}, ${width}x${height}: covers the window at every zoom and edge`, async ({
      page,
    }) => {
      test.setTimeout(60000);
      await setTheme(page, id);
      await page.setViewportSize({ width, height });
      await openMap(page);
      await waitForMap(page);
      await expectCovered(page, "opening view");
      await saveScreenshot(page, `theme-${id}-${width}x${height}`);
      const { k: opening } = await getCentre(page);
      const smallest = Math.max(width / world.width, height / world.height);
      for (const [zoom, k] of Object.entries({
        opening,
        smallest,
        largest: Math.max(MAX_SCALE, smallest),
      })) {
        for (const [corner, point] of Object.entries(CORNERS)) {
          await showPlace(page, point, k);
          await expectCovered(page, `${zoom} zoom, ${corner}, on arrival`);
          await waitForMap(page);
          await expectCovered(page, `${zoom} zoom, ${corner}, at rest`);
        }
      }
    });
  }

  test(`${label}: nothing swims, flickers or shows a seam in a pan`, async ({
    page,
  }) => {
    await setTheme(page, id);
    await page.setViewportSize({ width: 900, height: 700 });
    await openMap(page);
    // Parks, trees, the river and its waves are all in view here.
    await showPlace(page, { x: 3500, y: 4000 }, 0.7);
    await waitForMap(page);
    await page.evaluate(() => {
      const canvas = document.querySelector(".map-base canvas");
      const read = () =>
        canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      const start = read();
      const from = window.__mapCamera.getState().view;
      window.__compare = () => {
        const now = read();
        const { view } = window.__mapCamera.getState();
        const [dx, dy] = [
          Math.round(view.x) - Math.round(from.x),
          Math.round(view.y) - Math.round(from.y),
        ];
        const { width, height } = now;
        let compared = 0;
        let different = 0;
        for (let y = Math.max(0, dy); y < Math.min(height, height + dy); y++) {
          for (let x = Math.max(0, dx); x < Math.min(width, width + dx); x++) {
            const a = (y * width + x) * 4;
            const b = ((y - dy) * width + x - dx) * 4;
            compared++;
            if (
              now.data[a] !== start.data[b] ||
              now.data[a + 1] !== start.data[b + 1] ||
              now.data[a + 2] !== start.data[b + 2]
            ) {
              different++;
            }
          }
        }
        return { dx, dy, share: different / compared };
      };
    });
    await page.mouse.move(420, 560);
    await page.mouse.down();
    for (const [x, y] of [[400, 540], [350, 470], [260, 420], [470, 610]]) {
      await page.mouse.move(x, y, { steps: 3 });
      const { dx, dy, share } = await page.evaluate(() => window.__compare());
      expect(Math.abs(dx) + Math.abs(dy)).toBeGreaterThan(10);
      expect(share, `moved by ${dx}, ${dy}`).toBe(0);
    }
    await page.mouse.up();

    // Coming back later draws the same details again, in the same places.
    const before = await page.evaluate(() => window.__compare().share);
    expect(before).toBe(0);
    const { x, y, k } = await getCentre(page);
    await showPlace(page, { x: 800, y: 900 }, 3);
    await waitForMap(page);
    await showPlace(page, { x, y }, k);
    await waitForMap(page);
    expect(await page.evaluate(() => window.__compare().share)).toBe(0);
  });

  test(`${label}: theatres can be told apart when hovered, focused and chosen`, async ({
    page,
  }) => {
    await setTheme(page, id);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await openMap(page);
    await waitForMap(page);
    const cambridge = page.getByRole("button", { name: /^Cambridge Theatre/ });
    const { x, y } = await cambridge.locator(".theatre-tap").evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    const look = async () =>
      (
        await page.screenshot({
          clip: { x: x - 40, y: y - 70, width: 80, height: 100 },
        })
      ).toString("base64");
    const looks = [await look()];
    await page.mouse.move(x, y);
    looks.push(await look());
    await page.mouse.move(640, 790);
    await page.keyboard.press("Tab");
    await cambridge.focus();
    looks.push(await look());
    await page.keyboard.press("Enter");
    await page.evaluate(() => document.activeElement.blur());
    looks.push(await look());
    expect(new Set(looks).size).toBe(4);
  });
}

test("changing theme keeps the place, ticket, filter and open drawer", async ({
  page,
}) => {
  await useSampleListings(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await openDrawer(page);
  await waitForDrawer(page);
  await page.getByRole("radio", { name: /^Musicals/ }).check();
  await page.getByRole("switch", { name: "Tube lines" }).click();
  await page.mouse.move(500, 300);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -150);
  await openCard(page);
  await page.waitForTimeout(700); // the glide that keeps the theatre in view
  const start = await getCentre(page);

  for (const [id, { label }] of [...Object.entries(themes)].reverse()) {
    await page.getByRole("radio", { name: label }).check();
    await expect(page.locator(`html[data-theme="${id}"]`)).toBeAttached();
    await waitForMap(page);
    const { styleId } = await page.evaluate(() => window.__mapPainter.getState());
    expect(styleId).toBe(id);
    expect(await getCentre(page), label).toEqual(start);
    await expect(page.locator(".has-open-card h2")).toHaveText("The Lion King");
    await expect(
      page.getByRole("button", { name: /^Lyceum Theatre/, pressed: true })
    ).toBeAttached();
    await expect(page.getByRole("radio", { name: /^Musicals/ })).toBeChecked();
    await expect(page.getByRole("switch", { name: "Tube lines" })).toBeChecked();
    await expect(
      page.getByRole("button", { name: "Explore", expanded: true })
    ).toBeVisible();
  }
});

test("choosing themes faster than they load ends on the last one", async ({
  page,
}) => {
  await openMap(page);
  await openDrawer(page);
  for (const label of ["Royal Blue", "Paper Theatre", "Red and Ink"]) {
    await page.getByRole("radio", { name: label }).check();
  }
  await expect(page.locator('html[data-theme="ink"]')).toBeAttached();
  await waitForMap(page);
  const { styleId } = await page.evaluate(() => window.__mapPainter.getState());
  expect(styleId).toBe("ink");
});

for (const saved of ["classic", "mosaic", "constructor", ""]) {
  test(`a saved theme that isn't there ("${saved}") opens the default`, async ({
    page,
  }) => {
    await setTheme(page, saved);
    await openMap(page);
    await expect(page.locator('html[data-theme="opening-night"]')).toBeAttached();
    await openDrawer(page);
    await expect(page.getByRole("radio", { name: "Opening Night" })).toBeChecked();
  });
}

test("only the chosen theme is downloaded, with its own title font", async ({
  page,
}) => {
  const requested = [];
  page.on("request", (request) => requested.push(request.url()));
  await setTheme(page, "royal");
  await openMap(page);
  await waitForMap(page);
  const styles = requested.filter((url) => /\.css$/.test(url)).join(" ");
  expect(styles).toContain("royal");
  for (const id of ["opening-night", "ink-and-wash", "paper-theatre", "burgundy"]) {
    expect(styles, id).not.toContain(id);
  }
  await expect(page.locator(".map-title")).toHaveCSS("font-family", /Rye/);
});

const lit = (page) =>
  page.locator(".theatre").evaluateAll((all) =>
    all
      .filter((el) => {
        const beam = el.querySelector(".stage-beam");
        return getComputedStyle(beam).display !== "none";
      })
      .map((el) => el.getAttribute("aria-label").split(",")[0])
  );
const tapPoint = (page, name) =>
  page
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .locator(".theatre-tap")
    .evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });

test("Opening Night's spotlight follows the mouse, then the keyboard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openMap(page);
  expect(await lit(page)).toEqual([]);
  const { x, y } = await tapPoint(page, "Cambridge Theatre");
  await page.mouse.move(x, y);
  expect(await lit(page)).toEqual(["Cambridge Theatre"]);
  await page.mouse.move(640, 780);
  expect(await lit(page)).toEqual([]);

  await page.keyboard.press("Tab");
  expect(await lit(page)).toHaveLength(1);
  await page.keyboard.press("Tab");
  expect(await lit(page)).toHaveLength(1);
  await openCard(page);
  await page.evaluate(() => document.activeElement.blur());
  expect(await lit(page)).toEqual(["Lyceum Theatre"]);
});

test("on a touch screen, the spotlight is on the chosen theatre only", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await openMap(page);
  for (const name of ["Cambridge Theatre", "Trafalgar Theatre"]) {
    await page.waitForTimeout(700); // the map's glide
    const { x, y } = await tapPoint(page, name);
    await page.touchscreen.tap(x, y);
    await expect(page.locator(".has-open-card")).toBeVisible();
    expect(await lit(page)).toEqual([name]);
    await page.locator(".ticket-close").tap();
    await expect.poll(() => lit(page)).toEqual([]);
  }
  await context.close();
});

test("every theatre can be reached and named, and none hides its real place", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMap(page);
  const gaps = await page.locator(".theatre-marker").evaluateAll((all) => {
    const centres = all.map((el) => {
      const box = el.getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2];
    });
    return centres.map((a, i) =>
      Math.min(
        ...centres
          .filter((_, j) => j !== i)
          .map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))
      )
    );
  });
  expect(Math.min(...gaps)).toBeGreaterThan(11);

  const spots = await page
    .locator(".true-spots")
    .evaluate((path) =>
      path
        .getAttribute("d")
        .split("M")
        .slice(1)
        .map((part) => part.split("h")[0].split(" ").map(Number))
    );
  expect(spots.length).toBeGreaterThan(3);
  const { k } = await getCentre(page);
  for (const [x, y] of spots) {
    const nearest = Math.min(
      ...theatres.map((theatre) => {
        const place = project(theatre);
        return Math.hypot(place.x * k - x, place.y * k - y);
      })
    );
    expect(nearest).toBeLessThan(0.1);
  }

  // One with no room for its name is named when pointed at.
  const unnamed = page.locator(".theatre.is-unlabelled").first();
  const name = (await unnamed.getAttribute("aria-label")).split(",")[0];
  await page.keyboard.press("Tab");
  await unnamed.focus();
  const tag = page.locator(".theatre-tag[data-shown]");
  await expect(tag).toBeVisible();
  expect(name).toContain(await tag.textContent());
});

test("overlapping parks and water can't cancel each other out", () => {
  // The map fills them together, which merges shapes that all run the same way
  // round and leaves holes where two run opposite ways.
  const { layers } = readData("mapData");
  for (const name of ["parks", "water"]) {
    const ways = layers[name].map((packed) => {
      let [lat, lng, sum] = [0, 0, 0];
      const points = [];
      for (let i = 0; i < packed.length; i += 2) {
        lat += packed[i];
        lng += packed[i + 1];
        points.push([lng, lat]);
      }
      points.forEach(([x, y], i) => {
        const [nextX, nextY] = points[(i + 1) % points.length];
        sum += x * nextY - nextX * y;
      });
      return Math.sign(sum);
    });
    expect(new Set(ways).size, name).toBe(1);
  }
});

// The middle of each bridge, over the water
const BRIDGES = {
  Westminster: [51.50093, -0.12192],
  Waterloo: [51.50868, -0.11695],
  Lambeth: [51.49433, -0.12328],
  Blackfriars: [51.50966, -0.1044],
  Vauxhall: [51.48762, -0.12683],
};

test("the Thames has its road bridges, in the right places", () => {
  const { layers, bounds } = readData("mapData");
  const lines = layers.bridgesMain.map((packed) => {
    let [lat, lng] = [0, 0];
    const points = [];
    for (let i = 0; i < packed.length; i += 2) {
      lat += packed[i] / 1e6;
      lng += packed[i + 1] / 1e6;
      points.push(project({ lat: bounds.minLat + lat, lng: bounds.minLng + lng }));
    }
    return points;
  });
  const distanceTo = (p) =>
    Math.min(
      ...lines.flatMap((points) =>
        points.slice(1).map((b, i) => {
          const a = points[i];
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
          const t = Math.min(Math.max(along, 0), 1);
          return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
        })
      )
    );
  for (const [name, [lat, lng]] of Object.entries(BRIDGES)) {
    expect(distanceTo(project({ lat, lng })), name).toBeLessThan(35);
  }
});
