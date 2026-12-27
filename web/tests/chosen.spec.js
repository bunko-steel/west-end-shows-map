/** The chosen theatre: larger, on top, and with a label that is always seen. */
import { expect, test } from "@playwright/test";
import {
  expectCovered,
  getCamera,
  inspectChosen,
  nextFrame,
  openCard,
  openDrawer,
  openMap,
  project,
  showPlace,
  theatres,
  waitForDrawer,
  waitForMap,
} from "./helpers";

const find = (name) => theatres.find((theatre) => theatre.name === name);
const choose = (page, name) =>
  page
    .getByRole("button", { name: new RegExp(`^${name},`) })
    .locator(".theatre-tap")
    .dispatchEvent("click");
const isClear = { covers: [], isInside: true };

for (const [width, height] of [[390, 844], [844, 390], [1440, 900], [3440, 1440]]) {
  for (const isOpen of [false, true]) {
    const isPhone = width <= 680 || height <= 560;
    if (isPhone && isOpen) continue; // an open drawer covers most of a phone

    test(`${width}x${height}: a label is clear wherever its theatre starts, drawer ${
      isOpen ? "open" : "closed"
    }`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openMap(page);
      if (isOpen) {
        await openDrawer(page);
        await waitForDrawer(page);
      }
      const k = 1;
      // Close neighbours, long names, and the two furthest out
      for (const name of [
        "Apollo Theatre",
        "Lyric Theatre",
        "Theatre Royal Drury Lane",
        "Victoria Palace Theatre",
        "London Palladium",
      ]) {
        const { x, y } = project(find(name));
        // Under the title, drawer and rope, in each corner, and at each edge
        for (const [left, top] of [
          [0.03, 0.05], [0.5, 0.02], [0.97, 0.05], [0.9, 0.2],
          [0.01, 0.5], [0.99, 0.5], [0.02, 0.97], [0.5, 0.98], [0.98, 0.97],
        ]) {
          const centre = {
            x: x + ((0.5 - left) * width) / k,
            y: y + ((0.5 - top) * height) / k,
          };
          await showPlace(page, centre, k);
          await choose(page, name);
          await expect
            .poll(() => inspectChosen(page), { message: `${name} from ${left}, ${top}` })
            .toEqual(isClear);
          await expectCovered(page, name);
          await page.locator(".ticket-close").dispatchEvent("click");
          await expect(page.locator(".chosen")).toHaveCount(0);
        }
      }
    });
  }
}

test("the label keeps to the screen in a pan, and is off it only with its theatre", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await openCard(page, "Arts Theatre");
  await page.waitForTimeout(600);
  await waitForMap(page);
  const label = page.locator(".chosen-label");
  const sides = new Set();
  const place = project(find("Arts Theatre"));
  for (const [dx, dy] of [[-60, 0], [0, -60], [60, 0], [0, 60]]) {
    for (let i = 0; i < 16; i++) {
      await page.evaluate(([dx, dy]) => {
        const { view, size } = window.__mapCamera.getState();
        window.__mapCamera.show(
          { x: (size.width / 2 - view.x - dx) / view.k, y: (size.height / 2 - view.y - dy) / view.k },
          view.k
        );
      }, [dx, dy]);
      await nextFrame(page);
      const { view } = await getCamera(page);
      const at = { x: place.x * view.k + view.x, y: place.y * view.k + view.y };
      const isOpen = await page.evaluate(({ x, y }) => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const isFar = [".map-title", ".drawer", ".tassel", ".map-card"].every((s) => {
          const b = box(s);
          return x < b.left - 40 || x > b.right + 40 || y < b.top - 40 || y > b.bottom + 40;
        });
        return isFar && x > 40 && y > 40 && x < innerWidth - 40 && y < innerHeight - 40;
      }, at);
      const box = await label.boundingBox();
      sides.add(`${Math.sign(Math.round((box.x + box.width / 2 - at.x) / 30))}`);
      if (isOpen) expect(await inspectChosen(page), JSON.stringify(at)).toEqual(isClear);
    }
  }
  expect(sides.size, "it changed sides on the way").toBeGreaterThan(1);
});

for (const [width, height] of [[768, 1024], [1024, 768], [1440, 900]]) {
  test(`${width}x${height}: opening the drawer brings the chosen theatre out from under it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await choose(page, "Peacock Theatre");
    await page.waitForTimeout(600); // the map's glide
    await openDrawer(page);
    await waitForDrawer(page);
    await expect.poll(() => inspectChosen(page)).toEqual(isClear);
    await expectCovered(page, "drawer open");
  });
}

test("no circle, and the chosen building is larger and on top", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  const widthOf = (selector) =>
    page.locator(selector).evaluate((el) => el.getBoundingClientRect().width);
  const lyceum = page.getByRole("button", { name: /^Lyceum Theatre/ });
  const before = (await lyceum.locator(".icon-wall").boundingBox()).width;
  await choose(page, "Lyceum Theatre");
  await expect(page.locator(".chosen-label")).toHaveText("Lyceum");
  await page.waitForTimeout(300); // it rises
  expect(await widthOf(".chosen .icon-wall")).toBeGreaterThan(before * 1.3);
  await expect(lyceum.locator("text")).toHaveCSS("opacity", "0"); // not named twice
  await expect(page.locator(".theatre-ring, .station-ring")).toHaveCount(0);
  const isLast = await page
    .locator(".chosen")
    .evaluate((el) => el === el.parentElement.lastElementChild);
  expect(isLast).toBe(true);

  // Pressing the label itself isn't a press on the map, which closes the ticket.
  await page.locator(".chosen-label").click();
  await expect(page.locator(".has-open-card")).toBeVisible();
});

test("the keyboard's outline follows the icon, chosen or not", async ({ page }) => {
  await openMap(page);
  await page.keyboard.press("Tab");
  const theatre = page.getByRole("button", { name: /^Lyceum Theatre/ });
  const chosen = page.locator(".chosen .icon-focus");
  await theatre.focus();
  await expect(theatre.locator(".icon-focus")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(chosen).toBeVisible();
  await page.evaluate(() => document.activeElement.blur());
  await expect(chosen).toBeHidden();
});
