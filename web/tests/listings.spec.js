/**
 * Checks the real listings, whatever they are this week. The weekly job runs
 * these before it opens a pull request, so never name a show here.
 */
import { expect, test } from "@playwright/test";
import { TYPES } from "../../scraper/lib/productionType.js";
import {
  expectSoundTicket,
  expectTidyLayout,
  openDrawer,
  openMap,
  readData,
  theatres,
} from "./helpers";

const { lastUpdated, shows } = readData("shows");
const current = shows.filter((show) => show.showName);
const LABELS = { MUSICAL: "Musicals", PLAY: "Plays", OTHER: "Other" };

const rows = (page) => page.getByRole("option");

test("shows.json has one sound entry for each theatre", () => {
  expect(shows.map((show) => show.theatreId)).toEqual(theatres.map((t) => t.id));
  expect(Date.parse(lastUpdated)).toBeGreaterThan(Date.parse("2026-01-01"));
  expect(current.length).toBeGreaterThan(0);
  for (const { theatreId, showName, type, status } of shows) {
    if (showName !== null) expect(showName.trim(), theatreId).toBeTruthy();
    if (type !== null) expect(TYPES, theatreId).toContain(type);
    // A type belongs to a show, and a status to a theatre without one.
    expect(showName ? status : type, theatreId).toBeNull();
  }
});

for (const [width, height] of [[390, 844], [1280, 800]]) {
  test(`${width}x${height}: every theatre's ticket is right, and fits`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openMap(page);
    const ticket = page.locator(".ticket");
    for (const { id, name } of theatres) {
      const { showName, type, status } = shows.find((s) => s.theatreId === id);
      await page.getByRole("button", { name: new RegExp(`^${name},`) }).focus();
      await page.keyboard.press("Enter");
      await expect(ticket.locator("h2")).toHaveText(showName ?? name);
      await expect(ticket.locator(".ticket-type")).toHaveText(type ? [type] : []);
      await expect(ticket.locator(".ticket-tags")).toContainText(
        showName ? "Now playing" : (status ?? "No show listed")
      );
      await expect(ticket.locator(".ticket-venue")).toContainText("London");
      // No invented details. A show's own name may use any of these words.
      const words = (await ticket.textContent()).replaceAll(showName ?? name, "");
      expect(words, name).not.toMatch(/stub|\bseat|\brow\b|\bgate|£/i);
      await expectSoundTicket(page, `${name}: ${showName}`);
    }
  });

  test(`${width}x${height}: the drawer lists and filters every show`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await openDrawer(page);
    const listed = await page.locator(".place-title").allTextContents();
    expect(listed.sort()).toEqual(current.map((s) => s.showName).sort());

    const types = [...new Set(current.map((s) => s.type).filter(Boolean))];
    await expect(page.locator(".filter-choice")).toHaveCount(types.length + 1);
    await expectTidyLayout(page, "drawer open");
    for (const type of types) {
      const count = current.filter((show) => show.type === type).length;
      const name = `${LABELS[type] ?? type} ${count}`;
      await page.getByRole("radio", { name, exact: true }).check();
      await expect(rows(page)).toHaveCount(count);
      await expect(page.locator(".theatre:not([data-faded])")).toHaveCount(count);
    }
  });
}

test("every show can be found by its name", async ({ page }) => {
  await openMap(page);
  await openDrawer(page);
  for (const { showName, theatreId } of current) {
    await page.getByRole("combobox").fill(showName);
    const { name } = theatres.find((theatre) => theatre.id === theatreId);
    await expect(
      rows(page).filter({ hasText: showName }).filter({ hasText: name }).first(),
      showName
    ).toBeVisible();
  }
});
