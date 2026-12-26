import { expect, test } from "@playwright/test";
import {
  expectCovered,
  getCamera,
  getCentre,
  nextFrame,
  openCard,
  openMap,
  project,
  ropePoint,
  saveScreenshot,
  theatres,
  waitForDrawer,
} from "./helpers";

const drawerButton = (page, expanded) =>
  page.getByRole("button", { name: "Explore", expanded });
const revealHeight = (page) =>
  page.locator(".drawer-reveal").evaluate((el) => el.offsetHeight);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
});

test("dragging the map or rope never selects text", async ({ page }) => {
  await openMap(page);
  await openCard(page);
  const selected = () => page.evaluate(() => String(getSelection()));

  await page.mouse.move(980, 560); // on the map, beside the card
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

  await waitForDrawer(page);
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
  // Still held after a longer pull, not taken over as a scroll
  for (let i = 8; i < 20; i++) {
    await send("touchMove", [{ x, y: y + i * 10 }]);
    await nextFrame(page);
  }
  expect(await revealHeight(page)).toBeGreaterThan(150);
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
    await page.waitForTimeout(700); // the theme's fades
    return page.screenshot({ clip: { x: 0, y: 200, width: 900, height: 560 } });
  };
  // Chrome doesn't always smooth a marker's edges the same way twice, so this
  // counts only pixels that changed by enough to see.
  const changedPixels = (before, after) =>
    page.evaluate(
      async (images) => {
        const [a, b] = await Promise.all(
          images.map(async (base64) => {
            const image = new Image();
            image.src = `data:image/png;base64,${base64}`;
            await image.decode();
            const { width, height } = image;
            const context = new OffscreenCanvas(width, height).getContext("2d");
            context.drawImage(image, 0, 0);
            return context.getImageData(0, 0, width, height).data;
          })
        );
        let count = 0;
        for (let i = 0; i < a.length; i += 4) {
          const isVisible = [0, 1, 2].some(
            (channel) => Math.abs(a[i + channel] - b[i + channel]) > 80
          );
          if (isVisible) count++;
        }
        return count;
      },
      [before, after].map((image) => image.toString("base64"))
    );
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
  const choose = (name) => page.getByRole("radio", { name }).check();
  await choose("Classic Playbill");
  // Clicking while the drawer is still opening must not shift its contents.
  const reveal = page.locator(".drawer-reveal");
  expect(await reveal.evaluate((el) => el.scrollTop)).toBe(0);
  await page.waitForTimeout(2000); // the rope is in the picture, still swaying
  const classic = await look();
  await choose("Mosaic Marquee");
  expect(await changedPixels(classic, await look()), "still Classic")
    .toBeGreaterThan(10000);
  await saveScreenshot(page, "mosaic-theme");
  await choose("Classic Playbill");
  const back = await look();
  expect(await changedPixels(classic, back), "back to Classic").toBe(0);
  await choose("Mosaic Marquee");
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
  await openCard(page); // theatres still work
  // The message and its button stay clear of everything else.
  for (const [width, height] of [[844, 390], [390, 844], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(350); // the card's slide
    const overlaps = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const note = box(".map-note");
      return [".map-card", ".drawer-hem", ".tassel", ".map-title"].filter((s) => {
        const b = box(s);
        const isHidden = getComputedStyle(document.querySelector(s)).opacity === "0";
        return (
          !isHidden &&
          note.left < b.right &&
          b.left < note.right &&
          note.top < b.bottom &&
          b.top < note.bottom
        );
      });
    });
    expect(overlaps, `${width}x${height}`).toEqual([]);
    await saveScreenshot(page, `load-failed-${width}x${height}`);
  }
  expect((await getCamera(page)).view.k).toBeGreaterThan(0);

  await page.unroute("**/mapData-*.json");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".map-base.is-ready")).toBeAttached();
  await nextFrame(page);
  await expectCovered(page, "after retrying");
});

/** Every open ticket's theatre, once the map has stopped moving. */
async function expectTheatreInView(page, theatre, where) {
  const spot = async () => {
    const { view } = await getCamera(page);
    const { x, y } = project(theatre);
    return { x: x * view.k + view.x, y: y * view.k + view.y };
  };
  await expect(async () => {
    const before = await spot();
    await nextFrame(page);
    expect(await spot()).toEqual(before);
    const covered = await page.locator(".map-card").evaluate((el, { x, y }) => {
      const right = el.offsetLeft + el.offsetWidth;
      const bottom = el.offsetTop + el.offsetHeight;
      const gap = 20; // the ring round the chosen marker
      return (
        x > el.offsetLeft - gap &&
        x < right + gap &&
        y > el.offsetTop - gap &&
        y < bottom + gap
      );
    }, before);
    const { width, height } = page.viewportSize();
    const isOnScreen =
      before.x > 0 && before.x < width && before.y > 0 && before.y < height;
    expect({ covered, isOnScreen }, where).toEqual({
      covered: false,
      isOnScreen: true,
    });
  }).toPass({ timeout: 4000 });
}

for (const [width, height] of [
  [390, 844],
  [360, 640],
  [844, 390],
  [1024, 768],
  [1280, 800],
  [1920, 500],
  [3440, 1440],
]) {
  test(`${width}x${height}: a ticket never hides its own theatre`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openMap(page);
    for (const theatre of theatres) {
      // From the opening view, or for the two near Victoria that are outside
      // it, with them in the middle.
      await page.evaluate(({ x, y }) => {
        window.__home ??= window.__mapCamera.getState();
        const { view, size } = window.__home;
        const [left, top] = [x * view.k + view.x, y * view.k + view.y];
        const isOnScreen =
          left > 0 && left < size.width && top > 0 && top < size.height;
        const centre = {
          x: (size.width / 2 - view.x) / view.k,
          y: (size.height / 2 - view.y) / view.k,
        };
        window.__mapCamera.show(isOnScreen ? centre : { x, y }, view.k);
      }, project(theatre));
      await page
        .getByRole("button", { name: new RegExp(`^${theatre.name},`) })
        .locator(".theatre-tap")
        .dispatchEvent("click");
      await expectTheatreInView(page, theatre, theatre.name);
      await expectCovered(page, theatre.name);
      await page.locator(".ticket-close").dispatchEvent("click");
    }
  });
}

test("the map glides for a ticket, gives way to a drag, and copes with turning", async ({
  page,
}) => {
  await openMap(page);
  const trafalgar = theatres.find((t) => t.name === "Trafalgar Theatre");
  const marker = page
    .getByRole("button", { name: /^Trafalgar Theatre/ })
    .locator(".theatre-tap");
  await marker.dispatchEvent("click");
  await expectTheatreInView(page, trafalgar, "after opening");
  const opened = await getCentre(page);

  await page.setViewportSize({ width: 844, height: 390 });
  await expectTheatreInView(page, trafalgar, "on its side");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectTheatreInView(page, trafalgar, "upright");
  await expectCovered(page, "upright");
  await page.setViewportSize({ width: 1024, height: 768 });
  const back = await getCentre(page);
  for (const key of ["x", "y", "k"]) {
    expect(back[key], "same place once back").toBeCloseTo(opened[key], 1);
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // A drag moves it freely, even back under the ticket.
  await page.mouse.move(200, 200);
  await page.mouse.down();
  await page.mouse.move(200, 420, { steps: 6 });
  const held = await getCentre(page);
  await page.waitForTimeout(600);
  expect(await getCentre(page)).toEqual(held);
  await page.mouse.up();
});
