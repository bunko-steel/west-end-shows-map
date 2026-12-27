import { expect, test } from "@playwright/test";
import { themes } from "../src/theme/themes.js";
import {
  expectCovered,
  expectNoSidewaysScroll,
  expectTidyLayout,
  getCamera,
  getCentre,
  grabRope,
  inspectChosen,
  openCard,
  openDrawer,
  openMap,
  project,
  ropePoint,
  sampleListings,
  saveScreenshot,
  setTheme,
  stations,
  theatres,
  useSampleListings,
  waitForDrawer,
  waitForMap,
  world,
} from "./helpers";

const SHOWS = sampleListings.filter((show) => show.showName);
test.beforeEach(({ page }) => useSampleListings(page));

const themeIds = Object.keys(themes);

const field = (page) => page.getByRole("combobox");
const rows = (page) => page.getByRole("option");
const titles = (page) => page.locator(".place-title").allTextContents();
const bar = (page, expanded) =>
  page.getByRole("button", { name: "Explore", expanded });

/**
 * Measures the ring, bar and panel on every frame until told to stop. The
 * message arrives straight after the frame is painted, so this is what was seen.
 */
async function watchRing(page) {
  await page.evaluate(() => {
    const find = (selector) => document.querySelector(selector);
    const parts = [".tassel-ring", ".drawer-bar", ".drawer-reveal"].map(find);
    const panel = find(".drawer-panel");
    window.__frames = [];
    const painted = new MessageChannel();
    const nextFrame = () => {
      window.__watching = requestAnimationFrame(() =>
        painted.port2.postMessage(null)
      );
    };
    const cords = ["loopBack", "cord"].map((part) =>
      find(`[data-part="${part}"] .cord`)
    );
    const ringShape = find(".tassel-ring");
    const between = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    // All in the drawing's own units, so the bar's movement doesn't matter.
    const measureJoins = () => {
      const [loop, cord] = cords;
      const { e: x, f: y } = find('[data-part="knot"]').transform.baseVal
        .consolidate().matrix;
      const length = loop.getTotalLength();
      const ends = [0, length].map((at) => loop.getPointAtLength(at));
      const centre = { x: ringShape.cx.baseVal.value, y: ringShape.cy.baseVal.value };
      return {
        // The cord starts in the knot, and both ends of the loop go into it.
        knotGap: Math.max(
          between(cord.getPointAtLength(0), { x, y }),
          ...ends.map((end) => between(end, { x, y }) - 2.4)
        ),
        loopTop: between(loop.getPointAtLength(length / 2), centre),
        ringRadius: ringShape.r.baseVal.value,
      };
    };
    const measure = () => {
      const [ring, bar, reveal] = parts.map((p) => p.getBoundingClientRect());
      window.__frames.push({
        x: bar.right - (ring.left + ring.right) / 2,
        y: (bar.top + bar.bottom) / 2 - (ring.top + ring.bottom) / 2,
        barTop: bar.top,
        gap: Math.abs(bar.top - reveal.bottom),
        blank: reveal.height - panel.offsetHeight, // more than the panel fills
        ...measureJoins(),
      });
      nextFrame();
    };
    painted.port1.onmessage = measure;
    nextFrame();
  });
  return () =>
    page.evaluate(() => {
      cancelAnimationFrame(window.__watching);
      return window.__frames;
    });
}

function expectAttached(frames, what, { minTravel = 100, minFrames = 15 } = {}) {
  const spread = (key) => {
    const values = frames.map((frame) => frame[key]);
    return Math.max(...values) - Math.min(...values);
  };
  expect(frames.length, `${what}: frames measured`).toBeGreaterThan(minFrames);
  expect(spread("barTop"), `${what}: the bar moved`).toBeGreaterThan(minTravel);
  expect(spread("x"), `${what}: ring sideways`).toBeLessThan(1);
  expect(spread("y"), `${what}: ring up or down`).toBeLessThan(1);
  for (const { x, y } of frames) {
    expect(Math.abs(y), `${what}: ring in the middle of the bar`).toBeLessThan(1);
    expect(x, `${what}: ring near the right-hand end`).toBeGreaterThan(14);
    expect(x, `${what}: ring near the right-hand end`).toBeLessThan(40);
  }
  expect(Math.max(...frames.map((f) => f.knotGap)), `${what}: knot and cord`)
    .toBeLessThan(0.5);
  for (const { loopTop, ringRadius } of frames) {
    expect(loopTop, `${what}: loop through the ring`).toBeLessThan(ringRadius - 3);
  }
  expect(Math.max(...frames.map((f) => f.gap)), `${what}: gap`).toBeLessThan(1);
  expect(Math.max(...frames.map((f) => f.blank)), `${what}: blank strip`)
    .toBeLessThan(1);
}

for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
  test(`${width}x${height}: the ring never leaves the bar @safari`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);

    let stop = await watchRing(page);
    await bar(page, false).click();
    await waitForDrawer(page);
    expectAttached(await stop(), "opening");

    stop = await watchRing(page);
    await bar(page, true).click();
    await waitForDrawer(page);
    expectAttached(await stop(), "closing");

    stop = await watchRing(page);
    for (const wait of [110, 90, 130, 60, 0]) {
      await page.locator(".drawer-bar").evaluate((el) => el.click());
      await page.waitForTimeout(wait);
    }
    await waitForDrawer(page);
    expectAttached(await stop(), "interrupted", { minTravel: 40 });
    await expect(bar(page, true)).toBeVisible();

    // Slowly up by the rope, then a flick back down.
    stop = await watchRing(page);
    let rope = await grabRope(page);
    for (let i = 1; i <= 20; i++) {
      await page.mouse.move(rope.x - i, rope.y - i * 6);
      await page.waitForTimeout(10);
    }
    await page.mouse.up();
    await waitForDrawer(page);
    expectAttached(await stop(), "dragging");
    await expect(bar(page, false)).toBeVisible();

    stop = await watchRing(page);
    rope = await grabRope(page);
    await page.mouse.move(rope.x + 10, rope.y + 30, { steps: 2 });
    await page.mouse.up();
    await waitForDrawer(page);
    expectAttached(await stop(), "flicking");
    await expect(bar(page, true)).toBeVisible();
  });
}

test("the ring stays put while the window and panel change size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await openDrawer(page);
  await waitForDrawer(page);
  const stop = await watchRing(page);
  for (const [width, height] of [[1300, 700], [1100, 640], [1000, 800], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(60);
  }
  // Growing and shrinking while it moves
  await page.locator(".drawer-bar").evaluate((el) => el.click());
  await page.setViewportSize({ width: 1440, height: 620 });
  await page.waitForTimeout(60);
  await page.locator(".drawer-bar").evaluate((el) => el.click());
  await page.setViewportSize({ width: 1440, height: 900 });
  await waitForDrawer(page);
  expectAttached(await stop(), "resizing");
});

test("the rope's grab area leaves the map beside it free", async ({ page }) => {
  await openMap(page);
  const at = (x, y) =>
    page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x, y).closest(".tassel"),
      [x, y]
    );
  const { x, y } = await ropePoint(page);
  expect(await at(x, y)).toBe(true);
  expect(await at(x + 12, y)).toBe(true);
  expect(await at(x - 24, y)).toBe(false);
  expect(await at(x + 24, y)).toBe(false);
  // The fitting on the bar still counts as the button.
  const ring = await page.locator(".tassel-ring").boundingBox();
  const middle = ring.x + ring.width / 2;
  expect(await at(middle, ring.y - 6)).toBe(false);
  expect(await at(middle, ring.y + ring.height / 2)).toBe(false);
});

for (const [width, height] of [[360, 640], [390, 844], [681, 700], [844, 390], [1440, 900]]) {
  test(`${width}x${height}: the rope hangs in front of the bar, clear of its label`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    const { label, rope, barBox } = await page.evaluate(() => {
      const range = document.createRange();
      const button = document.querySelector(".drawer-bar");
      range.selectNodeContents(button);
      const box = (el) => el.getBoundingClientRect().toJSON();
      return {
        label: box(range),
        rope: box(document.querySelector(".tassel-grab")),
        barBox: box(button),
      };
    });
    const arrow = await page.locator(".drawer-arrow").boundingBox();
    const labelEnd = Math.max(label.right, arrow.x + arrow.width);
    // 22px is half of what a finger can take hold of.
    expect(rope.left + rope.width / 2 - 22).toBeGreaterThan(labelEnd);

    // A press on the cord where it crosses the bar still works the bar.
    const [x, y] = [rope.left + rope.width / 2, barBox.bottom - 5];
    await page.mouse.click(x, y);
    await expect(bar(page, true)).toBeVisible();
    await waitForDrawer(page);
    const { y: top, height: tall } = await page.locator(".drawer-bar").boundingBox();
    await page.mouse.click(x, top + tall - 5);
    await expect(bar(page, false)).toBeVisible();
  });
}

test("before typing, every current show is listed from A to Z", async ({
  page,
}) => {
  await openMap(page);
  await openDrawer(page);
  await expect(field(page)).not.toBeFocused(); // no surprise phone keyboard
  const shows = await titles(page);
  expect(shows).toHaveLength(SHOWS.length);
  expect(shows.join()).not.toMatch(/closed|interim|repertory|since/i);
  expect(shows).toContain("The Mousetrap");
  const filed = shows.map((show) => show.replace(/^The /, ""));
  expect(filed).toEqual([...filed].sort((a, b) => a.localeCompare(b, "en")));
  await expect(rows(page).filter({ hasText: "Hadestown" })).toContainText(
    "Lyric Theatre"
  );
});

test("search copes with accents, punctuation, typos and old names", async ({
  page,
}) => {
  await openMap(page);
  await openDrawer(page);
  const best = [
    // Shows
    ["les miserables", "Les Misérables", "Sondheim Theatre", "Show"],
    ["LES MIS", "Les Misérables", "Sondheim Theatre", "Show"],
    ["oliver", "Oliver!", "Gielgud Theatre", "Show"],
    ["lion king", "The Lion King", "Lyceum Theatre", "Show"],
    ["mammamia", "Mamma Mia!", "Novello Theatre", "Show"],
    ["hamliton", "Hamilton", "Victoria Palace Theatre", "Show"],
    ["mousetrap", "The Mousetrap", "St Martin's Theatre", "Show"],
    // Theatres
    ["noel coward", "Noël Coward Theatre", "Into the Woods", "Theatre"],
    ["st martins", "St Martin's Theatre", "The Mousetrap", "Theatre"],
    ["saint martin's", "St Martin's Theatre", "The Mousetrap", "Theatre"],
    ["his majestys", "His Majesty's Theatre", "Phantom", "Theatre"],
    ["Her Majesty's Theatre", "His Majesty's Theatre", "Her Majesty's", "Theatre"],
    ["duke of yorks", "Tom Stoppard Theatre", "Duke of York's", "Theatre"],
    ["soho place", "@sohoplace", "Soho Place", "Theatre"],
    ["arts", "Arts Theatre", "Closed for a two-year rebuild", "Theatre"],
    // Stations
    ["st pauls", "St. Paul's", "Central line", "Tube station"],
    ["kings cross", "King's Cross St Pancras", "Northern", "Tube station"],
    ["elephant and castle", "Elephant & Castle", "Bakerloo", "Tube station"],
    ["leister square", "Leicester Square", "Piccadilly", "Tube station"],
    ["angel station", "Angel", "Northern line", "Tube station"],
  ];
  for (const [typed, title, detail, kind] of best) {
    await field(page).fill(typed);
    const top = rows(page).first();
    await expect(top.locator(".place-title"), typed).toHaveText(title);
    await expect(top.locator(".place-detail"), typed).toContainText(detail);
    await expect(top.locator(".place-kind"), typed).toHaveText(kind);
  }

  // Names that start with the search come before names that only contain it.
  await field(page).fill("victoria");
  expect((await titles(page)).slice(0, 2)).toEqual([
    "Victoria",
    "Victoria Palace Theatre",
  ]);

  await field(page).fill("edgware road");
  await expect(rows(page)).toHaveCount(2);
  const lines = await page.locator(".place-detail").allTextContents();
  expect(lines.sort()).toEqual([
    "Bakerloo line",
    "Circle, District and Hammersmith & City lines",
  ]);

  for (const notice of ["closed in jan", "interim", "regeneration"]) {
    await field(page).fill(notice);
    await expect(rows(page), notice).toHaveCount(0);
  }

  await field(page).fill("xylophone");
  await expect(page.locator(".search-summary")).toHaveText("No matches");
  await expect(page.getByText("Nothing here is called “xylophone”")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(field(page)).toBeFocused();
  await expect(rows(page)).toHaveCount(SHOWS.length);
});

test("search works from the keyboard @safari", async ({ page }) => {
  await openMap(page);
  await bar(page, false).focus();
  await page.keyboard.press("Enter");
  await waitForDrawer(page);
  await page.keyboard.press("Tab");
  await expect(field(page)).toBeFocused();

  const active = page.locator('[role="option"][aria-selected="true"]');
  const expectActive = async (title) => {
    await expect(active.locator(".place-title")).toHaveText(title);
    await expect(field(page)).toHaveAttribute(
      "aria-activedescendant",
      await active.getAttribute("id")
    );
    await expect(active).toBeInViewport();
  };
  await page.keyboard.press("ArrowDown");
  await expectActive("Avenue Q");
  await page.keyboard.press("ArrowUp"); // round to the end
  await expectActive("Wicked");

  await page.keyboard.type("piccadilly");
  await expect(page.getByRole("status").filter({ hasText: "2 matches" }))
    .toBeAttached();
  await expectActive("Piccadilly Theatre");
  await page.keyboard.press("ArrowDown");
  await expectActive("Piccadilly Circus");
  await page.keyboard.press("Enter");
  await expect(page.locator(".station[data-highlighted]")).toHaveText(
    "Piccadilly Circus"
  );
  await expect(page.getByText(/now shows Piccadilly Circus tube station/))
    .toBeAttached();

  await page.keyboard.press("Escape");
  await expect(field(page)).toHaveValue("");
  await expect(bar(page, true)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bar(page, false)).toBeFocused();
});

/** Records the camera on every frame, to check the coverage rule on the way. */
const watchCamera = (page) =>
  page.evaluate(() => {
    window.__views = [];
    const record = () => {
      window.__views.push(window.__mapCamera.getState());
      requestAnimationFrame(record);
    };
    record();
  });

async function waitForCamera(page) {
  let last;
  await expect
    .poll(async () => {
      const now = JSON.stringify((await getCamera(page)).view);
      const isStill = now === last;
      last = now;
      return isStill;
    }, { intervals: [150] })
    .toBe(true);
}

// In the middle, and as close to each edge of the map as anything gets.
const PLACES = {
  "shows and west": [
    "The Phantom of the Opera",
    "Lyceum Theatre",
    "Wicked",
    "Lancaster Gate",
    "South Kensington",
  ],
  "north, east and south": [
    "St. John's Wood",
    "Mornington Crescent",
    "London Liverpool Street",
    "Vauxhall",
    "Kennington",
  ],
};

for (const [width, height] of [
  [360, 640],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [3440, 1440],
]) {
  for (const [group, names] of Object.entries(PLACES)) {
    test(`${width}x${height}: chosen places show clearly, ${group}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openMap(page);
      await watchCamera(page);
      const isPhone = width <= 680 || height <= 560;
      for (const name of names) {
        if ((await bar(page, true).count()) === 0) await openDrawer(page);
        await field(page).fill(name);
        await page.keyboard.press("Enter");
        await expect(bar(page, !isPhone)).toBeVisible();
        await waitForDrawer(page);
        await waitForCamera(page);
        const isStation = stations.some((s) => s.name === name);
        await expect(page.locator(".has-open-card")).toHaveCount(
          isStation ? 0 : 1
        );
        // Polled, because the ticket takes a moment to fade.
        await expect
          .poll(() => inspectChosen(page), { message: name })
          .toEqual({ covers: [], isInside: true });
      }
      // The coverage rule, on every frame along the way
      const views = await page.evaluate(() => window.__views);
      expect(views.length).toBeGreaterThan(50);
      const uncovered = views.filter(
        ({ view, size }) =>
          view.x > 0.01 ||
          view.y > 0.01 ||
          view.x + world.width * view.k < size.width - 0.01 ||
          view.y + world.height * view.k < size.height - 0.01
      );
      expect(uncovered).toEqual([]);
    });
  }
}

test("the marker chosen is the right one, with its ticket", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await openDrawer(page);
  await field(page).fill("les miserables");
  await page.keyboard.press("Enter");
  await expect(page.locator(".has-open-card h2")).toHaveText("Les Misérables");
  await expect(
    page.getByRole("button", { name: /^Sondheim Theatre/, pressed: true })
  ).toBeAttached();
  // A station closes the ticket, and marks the right Edgware Road.
  await field(page).fill("edgware road");
  await rows(page).filter({ hasText: "Bakerloo" }).click();
  await expect(page.locator(".has-open-card")).toHaveCount(0);
  await waitForCamera(page);
  const { view } = await getCamera(page);
  const [bakerloo] = stations
    .filter((s) => s.name === "Edgware Road")
    .sort((a, b) => a.lng - b.lng); // the one further west
  const { x, y } = project(bakerloo);
  const box = await page
    .locator(".station[data-highlighted] .station-dot")
    .boundingBox();
  expect(box.x + box.width / 2).toBeCloseTo(x * view.k + view.x, 0);
  expect(box.y + box.height / 2).toBeCloseTo(y * view.k + view.y, 0);
});

test("grabbing the map stops it travelling", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await openDrawer(page);
  await waitForDrawer(page);
  await field(page).fill("vauxhall");
  await page.mouse.move(500, 500);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
  await page.mouse.down();
  const held = await getCentre(page);
  await page.waitForTimeout(400);
  expect(await getCentre(page)).toEqual(held);
  await page.mouse.up();
  // The place it stopped at is now the visitor's own, so a resize keeps it.
  await page.setViewportSize({ width: 1400, height: 900 });
  await expectCovered(page, "after resizing");
  expect((await getCentre(page)).x).toBeCloseTo(held.x, 0);
});

test("tube lines are off until asked for, and stations always show", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await openDrawer(page);
  await waitForDrawer(page);
  const tube = page.getByRole("switch", { name: "Tube lines" });
  await expect(tube).not.toBeChecked();
  await expect(page.locator(".station")).toHaveCount(stations.length);

  // How much of the map is exactly the Central line's red, or near it?
  const countRed = async () => {
    await waitForMap(page);
    return page.evaluate(() => {
      const canvas = document.querySelector(".map-base canvas");
      const { data } = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (r > 190 && g < 80 && b < 80) count++;
      }
      return count;
    });
  };
  expect(await countRed()).toBe(0);
  await tube.click();
  await expect(tube).toBeChecked();
  expect(await countRed()).toBeGreaterThan(300);
  await tube.click();
  expect(await countRed()).toBe(0);

  // A search marks the station clearly, without turning the lines on.
  await field(page).fill("covent garden");
  await rows(page).filter({ hasText: "Tube station" }).click();
  const found = page.locator(".station[data-highlighted]");
  await expect(found).toHaveText("Covent Garden");
  await expect(page.locator(".chosen-label")).toHaveText("Covent Garden");
  await expect(tube).not.toBeChecked();
});

test("Surprise me never repeats, and Reset view goes home", async ({ page }) => {
  await setTheme(page, "royal");
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  const home = await getCentre(page);
  await openDrawer(page);
  const heading = page.locator(".has-open-card h2");
  let last = null;
  const seen = new Set();
  for (let i = 0; i < 25; i++) {
    await page.getByRole("button", { name: "Surprise me" }).click();
    const show = await heading.textContent();
    expect(show).not.toBe(last);
    expect(show).not.toMatch(/closed|interim|repertory/i);
    seen.add(show);
    last = show;
  }
  expect(seen.size).toBeGreaterThan(5);
  await waitForCamera(page);
  expect((await getCentre(page)).k).not.toBeCloseTo(home.k, 2);

  await page.getByRole("button", { name: "Reset view" }).click();
  await waitForCamera(page);
  const now = await getCentre(page);
  expect(now.x).toBeCloseTo(home.x, 1);
  expect(now.y).toBeCloseTo(home.y, 1);
  expect(now.k).toBeCloseTo(home.k, 4);
  await expect(page.getByRole("radio", { name: "Royal Blue" })).toBeChecked();
});

test("Opening Night's bulbs light once as the drawer opens", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await page.evaluate(() => {
    window.__runs = [];
    document.addEventListener("animationstart", (event) => {
      if (event.animationName !== "bar-opening") return;
      const [animation] = event.target.getAnimations();
      window.__runs.push(animation.effect.getComputedTiming().endTime);
    });
  });
  const runs = () => page.evaluate(() => window.__runs);
  const lit = () =>
    page.locator(".drawer-bar").evaluate((el) =>
      getComputedStyle(el).getPropertyValue("--opening")
    );
  expect(await lit()).toBe("100%");
  await openDrawer(page);
  await expect.poll(runs).toHaveLength(1);
  expect((await runs())[0]).toBeLessThan(600);
  await expect.poll(lit).toBe("100%");

  // Choosing the theme with the drawer already open doesn't set them off.
  for (const id of ["royal", "opening-night"]) {
    await page.getByRole("radio", { name: themes[id].label }).check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", id);
  }
  await bar(page, true).click();
  await waitForDrawer(page);
  expect(await runs()).toHaveLength(1);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await openDrawer(page);
  expect(await lit()).toBe("100%");
  expect(await runs()).toHaveLength(1);
});

test("reduced motion moves the drawer and map at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await openDrawer(page);
  const { shown, full } = await page.evaluate(() => ({
    shown: document.querySelector(".drawer-reveal").offsetHeight,
    full: document.querySelector(".drawer-panel").offsetHeight,
  }));
  expect(shown).toBe(full);
  await field(page).fill("angel");
  await page.keyboard.press("Enter");
  await expect(page.locator(".station[data-highlighted]")).toBeAttached();
  const first = await getCentre(page);
  await page.waitForTimeout(200);
  expect(await getCentre(page)).toEqual(first);
  expect(await inspectChosen(page)).toEqual({ covers: [], isInside: true });
});

test("typing and pulling the rope never redraw the map", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openMap(page);
  await openDrawer(page);
  await waitForDrawer(page);
  await page.evaluate(() => {
    window.__changes = 0;
    new MutationObserver((list) => (window.__changes += list.length)).observe(
      document.querySelector(".map-overlay"),
      { attributes: true, childList: true, subtree: true }
    );
  });
  await field(page).pressSequentially("phantom");
  const { x, y } = await grabRope(page);
  await page.mouse.move(x, y - 200, { steps: 10 });
  await page.mouse.up();
  await waitForDrawer(page);
  expect(await page.evaluate(() => window.__changes)).toBe(0);
});

// A real on-screen keyboard shrinks the visual viewport and nothing else.
for (const [width, height, keyboard] of [[390, 844, 400], [844, 390, 200]]) {
  test(`${width}x${height}: usable with the phone keyboard open`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await openDrawer(page);
    await field(page).focus();
    await page.evaluate((visible) => {
      Object.defineProperty(visualViewport, "height", { value: visible });
      visualViewport.dispatchEvent(new Event("resize"));
    }, height - keyboard);
    await field(page).fill("piccadilly");
    await waitForDrawer(page);
    await saveScreenshot(page, `${width}x${height}-5-keyboard`);
    const bottomOf = async (locator) => {
      const box = await locator.boundingBox();
      return box.y + box.height;
    };
    expect(await bottomOf(page.locator(".drawer-bar"))).toBeLessThan(
      height - keyboard
    );
    expect(await bottomOf(page.locator(".tassel"))).toBeLessThanOrEqual(
      height - keyboard + 20
    );
    const fontSize = await field(page).evaluate((el) =>
      parseFloat(getComputedStyle(el).fontSize)
    );
    expect(fontSize).toBeGreaterThanOrEqual(16);
    await rows(page).first().click();
    await expect(bar(page, false)).toBeVisible();
    await expect(field(page)).not.toBeFocused(); // which closes the keyboard
    await expect(page.locator(".has-open-card h2")).toHaveText("Moulin Rouge!");
  });
}

for (const theme of themeIds) {
  for (const [width, height] of [
    [360, 640],
    [390, 844],
    [844, 390],
    [667, 375],
    [768, 1024],
    [1024, 768],
    [1100, 620], // a narrower ticket, beside the drawer
    [1440, 900],
    [3440, 1440],
  ]) {
    test(`${width}x${height}: drawer in the ${theme} theme`, async ({ page }) => {
      await setTheme(page, theme);
      await page.setViewportSize({ width, height });
      await openMap(page);
      await openDrawer(page);
      await expectTidyLayout(page, "drawer open");
      await expectNoSidewaysScroll(page);
      // Everything in the panel can be reached, and none of it is cut off.
      const palette = page.locator(".palette-option").last();
      await palette.scrollIntoViewIfNeeded();
      await expect(palette).toBeInViewport({ ratio: 1 });
      const overflow = await page
        .locator(
          ".drawer-panel, .search-results, .place, .drawer-panel button, " +
            ".filter-choice, .palette-option"
        )
        .evaluateAll((all) =>
          all
            .filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 1)
            .map((el) => el.className)
        );
      expect(overflow).toEqual([]);
      await page.locator(".drawer-panel").evaluate((el) => (el.scrollTop = 0));
      await field(page).fill("theatre royal");
      await saveScreenshot(page, `${width}x${height}-4-search-${theme}`);
      await openCard(page);
      await expectTidyLayout(page, "drawer and card open");
    });
  }
}

const typeOf = (page, name) => page.getByRole("radio", { name });
const shownMarkers = (page) => page.locator(".theatre:not([data-faded])");
const note = (page) => page.locator(".filter-note");
const countOf = (type) => SHOWS.filter((show) => show.type === type).length;

test("the filter offers only the types in the data, with their numbers", async ({
  page,
}) => {
  await openMap(page);
  await openDrawer(page);
  await expect(page.locator(".filter-choice")).toHaveText([
    `All ${SHOWS.length}`,
    `Musicals ${countOf("MUSICAL")}`,
    `Plays ${countOf("PLAY")}`,
    `Other ${countOf("OTHER")}`,
  ]);
  await expect(typeOf(page, "All")).toBeChecked();
  await expect(shownMarkers(page)).toHaveCount(theatres.length);

  for (const [name, type] of [["Musicals", "MUSICAL"], ["Plays", "PLAY"], ["Other", "OTHER"]]) {
    await typeOf(page, name).check();
    await expect(shownMarkers(page)).toHaveCount(countOf(type));
    await expect(rows(page)).toHaveCount(countOf(type));
    await expect(note(page)).toContainText("only");
    const names = await page
      .locator(".theatre[data-faded]:not(.is-unlabelled)")
      .count();
    expect(names, "faded theatres have no names").toBe(0);
  }
  // Faded theatres are out of the way for the mouse and keyboard too.
  const faded = page.locator(".theatre[data-faded]").first();
  await expect(faded).toHaveCSS("pointer-events", "none");
  await expect(faded).toHaveAttribute("tabindex", "-1");

  // From the keyboard, and cleared with "All"
  await typeOf(page, "Other").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(typeOf(page, "Plays")).toBeChecked();
  await typeOf(page, "All").check();
  await expect(shownMarkers(page)).toHaveCount(theatres.length);
  await expect(note(page)).toHaveText("");
});

test("the filter can be cleared on the map, and closes a faded ticket", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await openCard(page); // a musical
  await openDrawer(page);
  await typeOf(page, "Musicals").check();
  await expect(page.locator(".has-open-card")).toHaveCount(1);
  await typeOf(page, "Plays").check();
  await expect(page.locator(".has-open-card")).toHaveCount(0);
  await expect(note(page)).toContainText("Showing plays only");
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(shownMarkers(page)).toHaveCount(theatres.length);
  await expect(typeOf(page, "All")).toBeChecked();
});

for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
  test(`${width}x${height}: a faded theatre can still be searched for`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await openDrawer(page);
    await typeOf(page, "Plays").check();

    // One of the plays keeps the filter.
    await field(page).fill("mousetrap");
    await page.keyboard.press("Enter");
    await expect(page.locator(".has-open-card h2")).toHaveText("The Mousetrap");
    await expect(note(page)).toContainText("Showing plays only");
    await waitForCamera(page);
    await expectTidyLayout(page, "filtered");
    await saveScreenshot(page, `${width}x${height}-6-filtered`);

    // Anything else clears it, and says so.
    if ((await bar(page, true).count()) === 0) await openDrawer(page);
    await field(page).fill("wicked");
    await page.keyboard.press("Enter");
    await expect(page.locator(".has-open-card h2")).toHaveText("Wicked");
    await expect(note(page)).toHaveText("Filter cleared to show Wicked");
    await expect(shownMarkers(page)).toHaveCount(theatres.length);
    await waitForCamera(page);
    await expectTidyLayout(page, "filter cleared");
    await expect
      .poll(() => inspectChosen(page))
      .toEqual({ covers: [], isInside: true });
    await saveScreenshot(page, `${width}x${height}-7-filter-cleared`);
    await expect(note(page)).toHaveText("", { timeout: 10000 });
  });
}

test("Surprise me keeps to the filter", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await openDrawer(page);
  await typeOf(page, "Other").check();
  const others = SHOWS.filter((s) => s.type === "OTHER").map((s) => s.showName);
  let last = null;
  for (let i = 0; i < 12; i++) {
    await page.getByRole("button", { name: "Surprise me" }).click();
    const show = await page.locator(".has-open-card h2").textContent();
    expect(others).toContain(show);
    expect(show).not.toBe(last);
    last = show;
  }
  await expect(typeOf(page, "Other")).toBeChecked();
});

test("choosing a marker after a search still uncovers it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openMap(page);
  await openDrawer(page);
  await field(page).fill("wicked");
  await page.keyboard.press("Enter");
  await expect(page.locator(".has-open-card h2")).toHaveText("Wicked");
  // Put another theatre right under the ticket, then select it directly.
  const { x, y } = project(theatres.find((t) => t.id === "lyceum"));
  await page.evaluate(([x, y]) => window.__mapCamera.show({ x, y: y - 150 }, 2), [x, y]);
  await page
    .getByRole("button", { name: /^Lyceum Theatre/ })
    .locator(".theatre-tap")
    .dispatchEvent("click");
  await expect(page.locator(".has-open-card h2")).toHaveText("The Lion King");
  await expect
    .poll(() => inspectChosen(page))
    .toEqual({ covers: [], isInside: true });
});

test("each filter highlight fills its section, curved only at the ends", async ({
  page,
}) => {
  for (const theme of themeIds) {
    await page.goto("about:blank");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript((id) => localStorage.setItem("west-end-theme", id), theme);
    await openMap(page);
    await openDrawer(page);
    const measure = () =>
      page.locator(".filter").evaluate((filter) => {
        const outer = parseFloat(getComputedStyle(filter).borderTopLeftRadius);
        const line = parseFloat(getComputedStyle(filter).borderTopWidth);
        const box = filter.getBoundingClientRect();
        const choices = [...filter.querySelectorAll(".filter-choice")];
        return {
          inner: Math.max(0, outer - line),
          gaps: [
            choices[0].getBoundingClientRect().left - box.left - line,
            box.right - line - choices.at(-1).getBoundingClientRect().right,
            ...choices.flatMap((choice) => {
              const { top, bottom } = choice.getBoundingClientRect();
              return [top - box.top - line, box.bottom - line - bottom];
            }),
          ],
          corners: choices.map((choice) => {
            const style = getComputedStyle(choice);
            return ["TopLeft", "BottomLeft", "TopRight", "BottomRight"].map(
              (corner) => parseFloat(style[`border${corner}Radius`])
            );
          }),
        };
      });
    const check = ({ inner, gaps, corners }, what) => {
      for (const gap of gaps) expect(Math.abs(gap), what).toBeLessThan(0.1);
      corners.forEach((radii, i) => {
        const [left, right] = [i === 0, i === corners.length - 1];
        const expected = [left, left, right, right].map((on) => (on ? inner : 0));
        // Browsers round the border to whole pixels, so up to 0.5 out
        radii.forEach((radius, c) =>
          expect(Math.abs(radius - expected[c]), what).toBeLessThanOrEqual(0.5)
        );
      });
    };
    check(await measure(), theme);
    // Any number of types
    await page.locator(".filter-choice").nth(1).evaluate((el) => el.remove());
    check(await measure(), `${theme}, three`);
    await page.locator(".filter-choice").nth(1).evaluate((el) => {
      for (let i = 0; i < 3; i++) el.after(el.cloneNode(true));
    });
    check(await measure(), `${theme}, six`);
  }
});
