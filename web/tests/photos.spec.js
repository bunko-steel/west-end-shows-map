import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { findPhotoProblems } from "../../scraper/lib/photoRules.js";
import { readData, theatres } from "./helpers";

const { photos, widths } = readData("photos");
const imagesDir = new URL("../../data/photos/", import.meta.url);

test("every photo has full credits and an allowed licence", () => {
  const problems = photos.flatMap((photo) =>
    findPhotoProblems(photo).map((p) => `${photo.theatreId}: ${p}`)
  );
  expect(problems).toEqual([]);

  const ids = photos.map((photo) => photo.theatreId);
  expect(new Set(ids).size, "one photo per theatre").toBe(ids.length);
  const known = theatres.map((theatre) => theatre.id);
  expect(ids.filter((id) => !known.includes(id))).toEqual([]);
});

test("every image file belongs to a credited photo", () => {
  const expected = photos.flatMap(({ theatreId }) =>
    Object.values(widths).map((width) => `${theatreId}-${width}.webp`)
  );
  const saved = fs.readdirSync(imagesDir).filter((name) => !name.startsWith("."));
  expect(saved.sort()).toEqual(expected.sort());
});

// Proves the rules can fail, whatever is in photos.json today.
const GOOD = {
  theatreId: "x",
  file: "File:X.jpg",
  title: "X",
  author: "A Person",
  credit: "A Person",
  page: "https://commons.wikimedia.org/wiki/File:X.jpg",
  licence: "CC BY-SA 4.0",
  licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
  changes: "Resized",
  alt: "A theatre",
  focus: "50% 50%",
};
const BAD = {
  "non-commercial licence": { licence: "CC BY-NC 4.0" },
  "no-derivatives licence": { licence: "CC BY-ND 2.0" },
  "missing licence": { licence: undefined },
  "all rights reserved": { licence: "Copyrighted" },
  "link to another licence": {
    licenceUrl: "https://creativecommons.org/licenses/by-nc/4.0",
  },
  "link that doesn't match": {
    licenceUrl: "https://creativecommons.org/licenses/by/4.0",
  },
  "missing licence link": { licenceUrl: null },
  "missing author": { author: "" },
  "unknown author": { author: "Unknown author" },
  "missing alt text": { alt: "" },
  "missing changes": { changes: undefined },
  "not from Commons": { page: "https://en.wikipedia.org/wiki/File:X.jpg" },
};

test("the photo rules accept a good record", () => {
  expect(findPhotoProblems(GOOD)).toEqual([]);
});
for (const [name, change] of Object.entries(BAD)) {
  test(`the photo rules reject: ${name}`, () => {
    expect(findPhotoProblems({ ...GOOD, ...change })).not.toEqual([]);
  });
}
