import { expect, test } from "@playwright/test";
import {
  expectCovered,
  getCamera,
  nextFrame,
  openCard,
  openMap,
  saveScreenshot,
} from "./helpers";

const drawerButton = (page, expanded) =>
  page.getByRole("button", { name: "Functions", expanded });
const revealHeight = (page) =>
  page.locator(".drawer-reveal").evaluate((el) => el.offsetHeight);

/** A point on the hanging rope, in window coordinates. */
async function ropePoint(page) {
  const box = await page.locator(".tassel").boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height * 0.6 };
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
});

test("dragging the map or rope never selects text", async ({ page }) => {
  await openMap(page);
  await openCard(page);
  const selected = () => page.evaluate(() => String(getSelection()));

  await page.mouse.move(700, 600);
  await page.mouse.down();
  await page.mouse.move(200, 650, { steps: 8 }); // passes over the card
  await page.mouse.up();
  expect(await selected()).toBe("");

  const rope = await ropePoint(page);
  await page.mouse.move(rope.x, rope.y);
  await page.mouse.down();
  await page.mouse.move(100, 60, { steps: 8 }); // passes over the title
  await page.mouse.up();
  expect(await selected()).toBe("");

  const heading = await page.locator(".ticket h2").boundingBox();
  await page.mouse.move(heading.x + 2, heading.y + 12);
  await page.mouse.down();
  await page.mouse.move(heading.x + 160, heading.y + 12, { steps: 5 });
  await page.mouse.up();
  expect(await selected()).toMatch(/lion/i);
});

test("pulling the rope opens and closes the drawer", async ({ page }) => {
  await openMap(page);
  let rope = await ropePoint(page);
  await page.mouse.move(rope.x, rope.y);
  await page.mouse.down();
  await page.mouse.move(rope.x, rope.y + 300, { steps: 10 });
  await page.mouse.up();
  await expect(drawerButton(page, true)).toBeVisible();

  await page.waitForTimeout(700); // the opening bounce
  rope = await ropePoint(page);
  await page.mouse.move(rope.x, rope.y);
  await page.mouse.down();
  await page.mouse.move(rope.x, -50, { steps: 10 }); // released off screen
  await page.mouse.up();
  await expect(drawerButton(page, false)).toBeVisible();
});

const drag = (page) => page.locator(".drawer.is-dragging");

test("a cancelled touch pull settles", async ({ page }) => {
  await openMap(page);
  const { x, y } = await ropePoint(page);
  const cdp = await page.context().newCDPSession(page);
  const send = (type, touchPoints) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await send("touchStart", [{ x, y }]);
  await send("touchMove", [{ x, y: y + 20 }]);
  await send("touchMove", [{ x, y: y + 70 }]);
  await expect(drag(page)).toBeAttached();
  await send("touchCancel", []);
  await expect(drag(page)).toHaveCount(0);
  await expect(drawerButton(page, true)).toBeVisible();
});

test("a pull finished in one quick flick opens the drawer", async ({ page }) => {
  await openMap(page);
  const { x, y } = await ropePoint(page);
  const cdp = await page.context().newCDPSession(page);
  const send = (type, touchPoints) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  // Sent together, so the release arrives before React has rendered the move.
  await Promise.all([
    send("touchStart", [{ x, y }]),
    send("touchMove", [{ x, y: y + 20 }]),
    send("touchMove", [{ x, y: y + 150 }]),
    send("touchEnd", []),
  ]);
  await expect(drawerButton(page, true)).toBeVisible();
});

test("a released pen pull settles", async ({ page }) => {
  await openMap(page);
  const { x, y } = await ropePoint(page);
  const cdp = await page.context().newCDPSession(page);
  const send = (type, top) =>
    cdp.send("Input.dispatchMouseEvent", {
      type,
      x,
      y: top,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
      pointerType: "pen",
    });
  await send("mousePressed", y);
  await send("mouseMoved", y + 70);
  await expect(drag(page)).toBeAttached();
  await send("mouseReleased", y + 70);
  await expect(drag(page)).toHaveCount(0);
  await expect(drawerButton(page, true)).toBeVisible();
});

test("a pull settles even if its release is never reported", async ({ page }) => {
  await openMap(page);
  const { x, y } = await ropePoint(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 70, { steps: 3 });
  await expect(drag(page)).toBeAttached();
  // All the browser sends after, say, a menu swallowed the release: a movement
  // with no button held.
  await page.locator(".tassel").dispatchEvent("pointermove", {
    pointerId: 1,
    buttons: 0,
    clientX: x,
    clientY: y + 75,
  });
  await expect(drag(page)).toHaveCount(0);
  await expect(drawerButton(page, true)).toBeVisible();
});

test("resizing mid-pull doesn't make the drawer jump", async ({ page }) => {
  await openMap(page);
  const { x, y } = await ropePoint(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 30, { steps: 3 });
  const before = await revealHeight(page);
  await page.setViewportSize({ width: 900, height: 700 });
  await page.mouse.move(x, y + 200); // where a rescaled pointer might land
  expect(await revealHeight(page)).toBe(before);
  await page.mouse.move(x, y + 210);
  expect(await revealHeight(page)).toBe(before + 10);
  await page.mouse.up();
  await expect(page.locator(".drawer.is-dragging")).toHaveCount(0);
});

test("the rope stops animating once it is still", async ({ page }) => {
  await openMap(page);
  const { x, y } = await ropePoint(page);
  const changes = (ms) =>
    page.evaluate(
      (duration) =>
        new Promise((done) => {
          let count = 0;
          const observer = new MutationObserver((list) => {
            count += list.length;
          });
          observer.observe(document.querySelector(".tassel"), {
            attributes: true,
            subtree: true,
          });
          setTimeout(() => {
            observer.disconnect();
            done(count);
          }, duration);
        }),
      ms
    );
  await page.mouse.move(x, y);
  await page.mouse.move(x + 4, y + 4);
  expect(await changes(200)).toBeGreaterThan(0); // brushing past sways it
  await page.mouse.move(300, 400);
  await expect.poll(() => changes(300), { timeout: 15000 }).toBe(0);
});

test("theatres work from the keyboard", async ({ page }) => {
  await openMap(page);
  // Zoom in on the west, leaving most theatres off screen.
  await page.mouse.move(100, 400);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -200);
  await page.keyboard.press("Tab");
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    await expectCovered(page, "after focusing a theatre");
    const box = await page.locator(".theatre:focus .theatre-marker").boundingBox();
    expect(box.x).toBeGreaterThan(0);
    expect(box.x).toBeLessThan(1024);
    expect(box.y).toBeGreaterThan(0);
    expect(box.y).toBeLessThan(768);
  }
  await saveScreenshot(page, "keyboard-focus");
  const name = await page.locator(".theatre:focus").getAttribute("aria-label");
  await page.keyboard.press("Space");
  await expect(page.locator(".has-open-card")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".has-open-card")).toHaveCount(0);
  await expect(page.locator(".theatre:focus")).toHaveAttribute("aria-label", name);
});

test("canvas follows theme changes and browser zoom", async ({ page }) => {
  await openMap(page);
  // A screenshot, not canvas data: reading that back twice makes Chrome switch
  // to another way of drawing, which changes the pixels by itself.
  const look = async () => {
    await page.waitForTimeout(700); // the drawer's bounce
    return page.screenshot({ clip: { x: 0, y: 200, width: 900, height: 560 } });
  };
  // How many pixels are filled with the theme's current park colour?
  const parkPixels = () =>
    page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      const hex = style.getPropertyValue("--park").trim();
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const { width, height } = document.querySelector("canvas");
      const { data } = document
        .querySelector("canvas")
        .getContext("2d")
        .getImageData(0, 0, width, height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        const isPark =
          Math.abs(data[i] - r) < 4 &&
          Math.abs(data[i + 1] - g) < 4 &&
          Math.abs(data[i + 2] - b) < 4;
        if (isPark && data[i + 3] > 0) count++;
      }
      return count;
    });
  await drawerButton(page, false).click();
  const classic = await look();
  await page.getByRole("button", { name: "Mosaic Marquee palette" }).click();
  // Clicking while the drawer is still opening must not shift its contents.
  const scrolled = page.locator(".drawer-reveal, .drawer-box");
  expect(await scrolled.evaluateAll((all) => all.map((el) => el.scrollTop)))
    .toEqual([0, 0]);
  expect((await look()).equals(classic), "still Classic").toBe(false);
  await saveScreenshot(page, "mosaic-theme");
  await page.getByRole("button", { name: "Classic Playbill palette" }).click();
  const back = await look();
  expect(back.equals(classic), "back to Classic").toBe(true);
  await page.getByRole("button", { name: "Mosaic Marquee palette" }).click();
  await nextFrame(page);
  expect(await parkPixels()).toBeGreaterThan(1000);

  // What 200% browser zoom does: half the CSS pixels, each twice as dense.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 512,
    height: 384,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { width, height, clientWidth } = document.querySelector("canvas");
        return { width, height, clientWidth };
      })
    )
    .toEqual({ width: 1024, height: 768, clientWidth: 512 });
});

test("a failed load explains itself and can be retried", async ({ page }) => {
  await page.route("**/mapData-*.json", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByText("The streets couldn’t load.")).toBeVisible();
  await saveScreenshot(page, "load-failed");
  await openCard(page); // theatres still work
  expect((await getCamera(page)).view.k).toBeGreaterThan(0);

  await page.unroute("**/mapData-*.json");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".map-base.is-ready")).toBeAttached();
  await nextFrame(page);
  await expectCovered(page, "after retrying");
});
