import { expect, test } from "@playwright/test";
import { themes } from "../src/theme/themes.js";
import {
  expectNoSidewaysScroll,
  expectTidyLayout,
  openCard,
  openDrawer,
  openMap,
  readData,
  saveScreenshot,
  theatres,
} from "./helpers";

const SIZES = {
  phone: [390, 844],
  "landscape-phone": [844, 390],
  laptop: [1280, 800],
  ultrawide: [3440, 1440],
};

const { shows } = readData("shows");
const { photos } = readData("photos");
const showAt = (id) => shows.find((show) => show.theatreId === id);
const hasPhoto = (id) => photos.some((photo) => photo.theatreId === id);
const pick = (test) => theatres.find(({ id }) => test(id)).name;

const WITH_PHOTO = "Lyceum Theatre";
const NO_SHOW = pick((id) => !showAt(id).showName);
const NO_PHOTO = pick((id) => showAt(id).showName && !hasPhoto(id));
const LONG_TITLE =
  "The Curiously Complicated and Entirely Unnecessary Adventures of Lord Bartholomew Fanshawe";

const useTheme = (page, id) =>
  page.addInitScript((id) => localStorage.setItem("west-end-theme", id), id);

/** Swaps one show's name in the built site, as if Wikipedia listed it. */
async function renameShow(page, from, to) {
  await page.route("**/assets/*.js", async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({ response, body: body.replaceAll(from, to) });
  });
}

/** Nothing cut off, squashed, too small, or hidden behind something else. */
async function expectSoundTicket(page, where) {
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

for (const [themeId, { label }] of Object.entries(themes)) {
  for (const [sizeName, [width, height]] of Object.entries(SIZES)) {
    test(`${label}, ${sizeName}: every kind of ticket`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await useTheme(page, themeId);
      await renameShow(page, showAt("savoy").showName, LONG_TITLE);
      // One theatre's photo fails to load.
      await page.route("**/assets/palace-*.webp", (route) => route.abort());
      await openMap(page);

      const poster = page.locator(".ticket-poster");
      const photo = page.locator(".ticket-image.is-ready img");
      const kinds = {
        photo: [WITH_PHOTO, photo],
        typographic: [NO_PHOTO, poster],
        "no-show": [NO_SHOW, page.locator(".ticket-image")],
        "missing-image": ["Palace Theatre", poster],
        "long-title": ["Savoy Theatre", page.getByText(LONG_TITLE).last()],
      };
      for (const [kind, [name, expected]] of Object.entries(kinds)) {
        const where = `${themeId} ${sizeName} ${kind}`;
        await openCard(page, name);
        await expect(expected, where).toBeVisible();
        await expectTidyLayout(page, where);
        await expectSoundTicket(page, where);
        await expectNoSidewaysScroll(page);
        await saveScreenshot(page, `ticket-${themeId}-${sizeName}-${kind}`);
      }
    });
  }
}

test("a photo loads only when needed, credited, without moving anything", async ({
  page,
}) => {
  const requested = [];
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route("**/assets/*.webp", async (route) => {
    requested.push(route.request().url());
    await held;
    await route.continue();
  });
  await openMap(page);
  expect(requested, "before a ticket opens").toEqual([]);

  await openCard(page, WITH_PHOTO);
  await expect.poll(() => requested.length).toBe(1);
  const layout = () =>
    page.locator(".ticket, .ticket *:not(img)").evaluateAll((all) =>
      all.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x, y, width, height].map(Math.round).join(" ");
      })
    );
  await expectTidyLayout(page, "while loading");
  const before = await layout();
  release();
  await expect(page.locator(".ticket-image.is-ready")).toBeVisible();
  expect(await layout()).toEqual(before);
  expect(requested.length, "one size only").toBe(1);

  const record = photos.find((photo) => photo.theatreId === "lyceum");
  await expect(page.getByRole("img", { name: record.alt })).toBeVisible();
  const credit = page.locator(".ticket figcaption");
  await expect(credit).toContainText(record.credit);
  await expect(credit).toContainText(record.licence);
  await expect(credit.getByRole("link").first()).toHaveAttribute(
    "href",
    record.page
  );
});

test("the ticket has the right details, and no invented ones", async ({
  page,
}) => {
  await openMap(page);
  const ticket = page.locator(".ticket");
  for (const { id, name } of theatres) {
    const { showName, type, status } = showAt(id);
    // Set directly: 42 tickets, and the opening itself is tested elsewhere.
    await page.getByRole("button", { name: new RegExp(`^${name},`) }).focus();
    await page.keyboard.press("Enter");
    await expect(ticket.locator("h2")).toHaveText(showName ?? name);
    await expect(ticket.locator(".ticket-type")).toHaveText(type ? [type] : []);
    await expect(ticket.locator(".ticket-tags")).toContainText(
      showName ? "Now playing" : (status ?? "No show listed")
    );
    await expect(ticket.locator(".ticket-venue")).toContainText("London");
    await expect(ticket).not.toContainText(/stub|\bseat|\brow\b|\bgate|£/i);
  }
});

test("the theme switcher names each theme and works by keyboard", async ({
  page,
}) => {
  await openMap(page);
  await openDrawer(page);
  const labels = Object.values(themes).map((theme) => theme.label);
  await expect(page.locator(".palette-name")).toHaveText(labels);
  await expect(page.getByRole("radio", { name: labels[0] })).toBeChecked();

  await page.getByRole("radio", { name: labels[0] }).focus();
  for (const label of [...labels.slice(1), labels[0]]) {
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("radio", { name: label })).toBeChecked();
    await expect(page.getByRole("radio", { name: label })).toBeFocused();
  }
  await page.keyboard.press("ArrowDown");
  await saveScreenshot(page, "switcher-keyboard-focus");
  await page.reload();
  await openDrawer(page);
  await expect(page.getByRole("radio", { name: labels[1] })).toBeChecked();
});

for (const [themeId, { label }] of Object.entries(themes)) {
  test(`${label}: the credits page lists every photo`, async ({ page }) => {
    await useTheme(page, themeId);
    await openMap(page);
    await page.getByRole("link", { name: "Photo credits" }).click();
    await expect(page.locator(".credits li")).toHaveCount(photos.length);
    for (const photo of photos) {
      const item = page.locator(".credits li", {
        has: page.locator(`a[href="${photo.page}"]`),
      });
      await expect(item).toContainText(photo.credit);
      await expect(item).toContainText(photo.licence);
    }
    await expect(page.getByText(/stay under that same licence/)).toBeVisible();
    for (const [name, [width, height]] of Object.entries(SIZES)) {
      await page.setViewportSize({ width, height });
      const extra = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth
      );
      expect(extra, `${name}: sideways scroll`).toBe(0);
      if (name === "phone" || name === "laptop") {
        await saveScreenshot(page, `credits-${themeId}-${name}`);
      }
    }
    await page.getByRole("link", { name: "Back to the map" }).click();
    await expect(page.locator(".map-base.is-ready")).toBeAttached();
  });
}
