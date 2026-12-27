import { expect, test } from "@playwright/test";
import { themes } from "../src/theme/themes.js";
import {
  expectNoSidewaysScroll,
  expectSoundTicket,
  expectTidyLayout,
  openCard,
  openDrawer,
  openMap,
  readData,
  sampleListings,
  saveScreenshot,
  theatres,
  useSampleListings,
} from "./helpers";

const SIZES = {
  phone: [390, 844],
  "landscape-phone": [844, 390],
  laptop: [1280, 800],
  ultrawide: [3440, 1440],
};

const { photos } = readData("photos");
const showAt = (id) => sampleListings.find((show) => show.theatreId === id);
const hasPhoto = (id) => photos.some((photo) => photo.theatreId === id);
const pick = (test) => theatres.find(({ id }) => test(id)).name;

const WITH_PHOTO = "Lyceum Theatre";
const NO_SHOW = pick((id) => !showAt(id).showName);
const NO_PHOTO = pick((id) => showAt(id).showName && !hasPhoto(id));
const LONG_TITLE =
  "The Curiously Complicated and Entirely Unnecessary Adventures of Lord Bartholomew Fanshawe";

const useTheme = (page, id) =>
  page.addInitScript((id) => localStorage.setItem("west-end-theme", id), id);

for (const [themeId, { label }] of Object.entries(themes)) {
  for (const [sizeName, [width, height]] of Object.entries(SIZES)) {
    test(`${label}, ${sizeName}: every kind of ticket`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await useTheme(page, themeId);
      await useSampleListings(page, { savoy: LONG_TITLE });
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
