/**
 * Names are in the middle of their labels. Measured from the pixels of the
 * letters themselves: the browser's own text boxes include uneven empty space.
 */
import { expect, test } from "@playwright/test";
import { themes } from "../src/theme/themes.js";
import {
  getCamera,
  openDrawer,
  openMap,
  project,
  setTheme,
  showPlace,
  theatres,
  waitForMap,
} from "./helpers";

const NAMES = [
  "Lyric Theatre",
  "Savoy Theatre",
  "Phoenix Theatre",
  "@sohoplace",
  "Gielgud Theatre",
  "Theatre Royal Haymarket",
  "Theatre Royal Drury Lane",
];
const SCREENS = [
  { width: 390, height: 844, density: 1 },
  { width: 390, height: 844, density: 3 },
  { width: 1440, height: 900, density: 1 },
  { width: 1440, height: 900, density: 2 },
];

/**
 * How far the visible letters are from the label's edges, in CSS pixels. The
 * label is photographed twice, black with black letters and then white ones, so
 * the difference is the letters and nothing else. The pointer isn't counted.
 */
async function measureSpace(page, selector) {
  await waitForMap(page);
  const label = page.locator(selector);
  const place = await label.evaluate((el) => {
    const text = el.querySelector("text");
    const lines = [...el.querySelectorAll("tspan")];
    if (lines.length === 0) lines.push(text);
    const matrix = text.getScreenCTM();
    // The start of a line's first letter, before the next one can overlap it
    const firstLetter = (line) => {
      const { x, width } = line.getExtentOfChar(0);
      return { left: x + matrix.e, right: x + matrix.e + width * 0.6 };
    };
    return {
      body: el.querySelector("rect").getBoundingClientRect().toJSON(),
      top: firstLetter(lines[0]),
      bottom: firstLetter(lines.at(-1)),
      starts: [lines[0], lines.at(-1)].map((line) => line.textContent[0]),
    };
  });
  const { body } = place;
  // Whole pixels, just inside the label, so nothing behind it is in the picture
  const [left, top] = [Math.ceil(body.x + 1), Math.ceil(body.y + 1)];
  const clip = {
    x: left,
    y: top,
    width: Math.floor(body.right - 1) - left,
    height: Math.floor(body.bottom - 1) - top,
  };
  const photograph = async (letters) => {
    const style = await page.addStyleTag({
      content: `${selector} * { transition: none !important; }
        ${selector} rect, ${selector} path { fill: #000 !important; stroke: none !important; }
        ${selector} text, ${selector} tspan { fill: ${letters} !important; }`,
    });
    const shot = await page.screenshot({ clip });
    await style.evaluate((el) => el.remove());
    return shot.toString("base64");
  };
  const shots = [await photograph("#000"), await photograph("#fff")];
  return page.evaluate(
    async ({ shots, place, clip }) => {
      const [dark, light] = await Promise.all(
        shots.map(async (png) => {
          const image = new Image();
          image.src = `data:image/png;base64,${png}`;
          await image.decode();
          const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height);
        })
      );
      const { width, height } = dark;
      const scale = width / clip.width;
      const ink = (x, y) => {
        const at = (y * width + x) * 4 + 1;
        return (light.data[at] - dark.data[at]) / 255;
      };
      // The outermost row or column with letters in it. One that is only part
      // covered gives the fraction, so this is finer than a whole pixel.
      const findEdge = (count, getMost) => {
        for (let i = 0; i < count; i++) {
          const most = getMost(i);
          if (most > 0.1) return (i + 1 - Math.min(most, 1)) / scale;
        }
        return NaN;
      };
      const mostInColumn = (x) => {
        let most = 0;
        for (let y = 0; y < height; y++) most = Math.max(most, ink(x, y));
        return most;
      };
      const mostInRow = (y, letter) => {
        let most = 0;
        const start = Math.max(0, Math.floor((letter.left - clip.x) * scale));
        const end = Math.min(width, (letter.right - clip.x) * scale);
        for (let x = start; x < end; x++) most = Math.max(most, ink(x, y));
        return most;
      };
      const { body, top, bottom } = place;
      const [offX, offY] = [body.x - clip.x, body.y - clip.y];
      return {
        left: findEdge(width, mostInColumn) - offX,
        right:
          findEdge(width, (x) => mostInColumn(width - 1 - x)) -
          (width / scale - offX - body.width),
        above: findEdge(height, (y) => mostInRow(y, top)) - offY,
        below:
          findEdge(height, (y) => mostInRow(height - 1 - y, bottom)) -
          (height / scale - offY - body.height),
        starts: place.starts,
      };
    },
    { shots, place, clip }
  );
}

const worst = { sideways: 0, upright: 0 };
test.afterAll(() => {
  if (process.env.SHOW_OFFSETS) console.log("largest difference", worst);
});

async function expectCentred(page, selector, what) {
  const { left, right, above, below, starts } = await measureSpace(page, selector);
  const sideways = Math.abs(left - right);
  worst.sideways = Math.max(worst.sideways, sideways);
  expect.soft(sideways, `${what}: left ${left}, right ${right}`).toBeLessThan(1);
  // Only a capital says where the middle is. "@" hangs below the line.
  if (starts.some((letter) => !/[A-Z]/.test(letter))) return;
  const upright = Math.abs(above - below);
  worst.upright = Math.max(worst.upright, upright);
  expect.soft(upright, `${what}: above ${above}, below ${below}`).toBeLessThan(1);
}

const choose = async (page, name) => {
  await page
    .getByRole("button", { name: new RegExp(`^${name},`) })
    .locator(".theatre-tap")
    .dispatchEvent("click");
  await expect(page.locator(".chosen-label")).toHaveText(
    name.replace(/ Theatre$/, "").replace(/ (?=Haymarket|Drury)/, "")
  );
};

for (const [id, { label }] of Object.entries(themes)) {
  test(`${label}: the chosen name is in the middle of its label @safari`, async ({
    browser,
  }) => {
    test.setTimeout(90000);
    for (const { width, height, density } of SCREENS) {
      const page = await openPage(browser, { width, height, density }, id);
      for (const name of NAMES) {
        await choose(page, name);
        await expectCentred(page, ".chosen-label", `${name}, ${width} at ${density}x`);
      }
      await page.context().close();
    }
  });
}

const openPage = async (browser, { width, height, density }, theme) => {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: density,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  if (theme) await setTheme(page, theme);
  await openMap(page);
  return page;
};

test("names stay in the middle after switching themes and resizing @safari", async ({
  browser,
}) => {
  test.setTimeout(60000);
  const page = await openPage(browser, SCREENS[2]);
  await choose(page, "Gielgud Theatre");
  await openDrawer(page);
  for (const [id, { label }] of [...Object.entries(themes)].reverse()) {
    await page.getByRole("radio", { name: label }).check();
    await expect(page.locator(`html[data-theme="${id}"]`)).toBeAttached();
    await expectCentred(page, ".chosen-label", `switched to ${label}`);
  }
  await page.setViewportSize({ width: 1024, height: 768 });
  await expectCentred(page, ".chosen-label", "resized");
  await page.context().close();
});

test("a font that arrives late is measured again", async ({ page }) => {
  let deliver;
  const isDelivered = new Promise((resolve) => (deliver = resolve));
  await page.route("https://fonts.gstatic.com/**", async (route) => {
    await isDelivered;
    await route.continue();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.locator(".map-base.is-ready")).toBeAttached();
  await choose(page, "Theatre Royal Haymarket");
  const widthOf = () =>
    page.locator(".label-fill rect").evaluate((el) => el.getAttribute("width"));
  const before = await widthOf();
  deliver();
  await expect.poll(widthOf).not.toBe(before);
  await page.evaluate(() => document.fonts.ready);
  await expectCentred(page, ".chosen-label", "late font");
});

test("names pushed inwards by the edge of the screen stay in the middle @safari", async ({
  browser,
}) => {
  test.setTimeout(60000);
  for (const screen of [SCREENS[0], SCREENS[1], SCREENS[2]]) {
    const page = await openPage(browser, screen);
    let slid = 0; // labels above or below their building, but not over its middle
    for (const name of ["Tom Stoppard Theatre", "Theatre Royal Drury Lane"]) {
      await choose(page, name);
      const { x, y } = project(theatres.find((theatre) => theatre.name === name));
      const { view, size } = await getCamera(page);
      const at = y * view.k + view.y;
      for (const left of [30, 45.4, size.width - 45.4, size.width - 30]) {
        const centre = {
          x: x + (size.width / 2 - left) / view.k,
          y: y + (size.height / 2 - at) / view.k,
        };
        await showPlace(page, centre, view.k);
        await waitForMap(page);
        const box = await page.locator(".label-fill rect").boundingBox();
        expect(box.x, `${name} at ${left}`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(size.width);
        await expectCentred(page, ".chosen-label", `${name} at ${left}`);
        const roof = await page.locator(".chosen-building .icon-roof").boundingBox();
        const isAside = box.y + box.height <= roof.y || box.y >= roof.y + roof.height;
        const offBy = box.x + box.width / 2 - roof.x - roof.width / 2;
        if (isAside && Math.abs(offBy) > 5) slid++;
      }
    }
    if (screen.width < 681) expect(slid, "labels pushed inwards").toBeGreaterThan(0);
    await page.context().close();
  }
});

test("a station's label and a name shown on hover are centred too @safari", async ({
  browser,
}) => {
  test.setTimeout(60000);
  for (const screen of SCREENS) {
    const page = await openPage(browser, screen);
    const what = `${screen.width} at ${screen.density}x`;
    const unnamed = page.locator(".theatre.is-unlabelled");
    for (let i = 0; i < Math.min(3, await unnamed.count()); i++) {
      await page.keyboard.press("Tab"); // so focus counts as the keyboard's
      await unnamed.nth(i).focus();
      await expect(page.locator(".theatre-tag[data-shown]")).toBeVisible();
      await expectCentred(page, ".theatre-tag", `hover name ${i}, ${what}`);
    }
    for (const station of ["Covent Garden", "Embankment"]) {
      if ((await page.locator('.drawer-bar[aria-expanded="false"]').count()) > 0) {
        await openDrawer(page);
      }
      await page.getByRole("combobox").fill(station);
      await page.keyboard.press("Enter");
      await expect(page.locator(".chosen-label")).toHaveText(station);
      await expectCentred(page, ".chosen-label", `${station}, ${what}`);
    }
    await page.context().close();
  }
});
