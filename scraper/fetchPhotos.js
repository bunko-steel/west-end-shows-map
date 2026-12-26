/**
 * Downloads the theatre photos listed in data/photos.json from Wikimedia
 * Commons, saves small WebP copies in data/photos/, and fills in each credit.
 *
 * To add or change a photo, look at it first, then write its "theatreId",
 * "file", "alt" and "focus" in photos.json and run this. The rest is filled in
 * from Commons. "focus" is the part to keep in view, as a CSS object-position.
 * Optional: "crop" keeps only part of the photo, as fractions of its size,
 * [left, top, width, height], for example to leave out an old show's sign.
 * Crop wide photos to 1.6:1 or squarer, or they look blurred on the ticket.
 * "creditOverride" is for authors who ask for particular wording, and
 * "authorOverride" is for when Commons gives extra text with the name.
 *
 * Nothing is saved for a photo whose licence or credit fails photoRules.js.
 */

import fs from "fs/promises";
import sharp from "sharp";
import { findPhotoProblems } from "./lib/photoRules.js";
import { COMMONS, fetchPages, politeFetch } from "./lib/wikimedia.js";

const PHOTOS_PATH = new URL("../data/photos.json", import.meta.url);
const IMAGES_DIR = new URL("../data/photos/", import.meta.url);

// Commons only makes certain widths. This leaves enough detail after a crop.
const DOWNLOAD_WIDTH = 1920;
const WARNING_CATEGORY =
  /deletion|copyright violation|missing (permission|source|licen)|no (permission|source|licen)|disputed|license review needed/i;

/** Commons gives some fields as HTML. */
function toText(html) {
  return (html ?? "")
    .replace(/<style.*?<\/style>/gs, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([,.;)])/g, "$1")
    .trim();
}

function describe(choice, page) {
  const [info] = page.imageinfo;
  const meta = info.extmetadata;
  const licence = toText(meta.LicenseShortName?.value);
  const author = choice.authorOverride ?? toText(meta.Artist?.value);
  return {
    ...choice,
    title: page.title.replace(/^File:/, "").replace(/\.\w+$/, ""),
    author,
    credit: choice.creditOverride ?? (toText(meta.Attribution?.value) || author),
    page: info.descriptionurl,
    licence,
    licenceUrl:
      meta.LicenseUrl?.value.replace(/^http:/, "https:") ?? null,
    changes:
      `${choice.crop ? "Cropped, resized" : "Resized"} and converted to WebP. ` +
      "The ticket also crops it to fit and tones its colours.",
  };
}

/** Changes when the image files would need making again. */
const savedAs = ({ file, crop }) => [file, ...(crop ?? [])].join(" ");

async function saveCopies(photo, info, widths) {
  const names = Object.values(widths).map((w) => `${photo.theatreId}-${w}.webp`);
  const existing = await fs.readdir(IMAGES_DIR);
  if (photo.savedAs === savedAs(photo) && names.every((n) => existing.includes(n))) {
    return; // already have this one
  }
  const response = await politeFetch(info.thumburl);
  const original = Buffer.from(await response.arrayBuffer());
  const upright = await sharp(original).rotate().toBuffer({ resolveWithObject: true });
  const [left, top, across, down] = photo.crop ?? [0, 0, 1, 1];
  const area = {
    left: Math.round(left * upright.info.width),
    top: Math.round(top * upright.info.height),
    width: Math.floor(across * upright.info.width),
    height: Math.floor(down * upright.info.height),
  };
  if (area.width / area.height > 1.7) {
    console.warn(`${photo.theatreId}: wider than 1.6:1, so it may look blurred`);
  }
  for (const [i, width] of Object.values(widths).entries()) {
    await sharp(upright.data)
      .extract(area)
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 74, effort: 6 })
      .toFile(new URL(names[i], IMAGES_DIR).pathname);
  }
}

async function main() {
  const data = JSON.parse(await fs.readFile(PHOTOS_PATH, "utf-8"));
  await fs.mkdir(IMAGES_DIR, { recursive: true });

  const pages = await fetchPages(
    COMMONS,
    data.photos.map((photo) => photo.file),
    {
      prop: "imageinfo|categories",
      cllimit: "max",
      iiprop: "url|size|extmetadata",
      iiurlwidth: String(DOWNLOAD_WIDTH),
    }
  );

  for (const [i, choice] of data.photos.entries()) {
    const page = pages.get(choice.file);
    if (!page?.imageinfo) throw new Error(`${choice.file} is not on Commons`);
    const photo = describe(choice, page);
    const problems = findPhotoProblems(photo);
    const warning = page.categories?.find((c) => WARNING_CATEGORY.test(c.title));
    if (warning) problems.push(`Commons warning: ${warning.title}`);
    if (problems.length > 0) {
      throw new Error(`${choice.file}: ${problems.join("; ")}`);
    }
    await saveCopies(photo, page.imageinfo[0], data.widths);
    data.photos[i] = { ...photo, savedAs: savedAs(photo) };
    // Saved as we go, so a rerun after a failure carries on from here.
    await fs.writeFile(PHOTOS_PATH, JSON.stringify(data, null, 2) + "\n");
    console.log(`${photo.theatreId}: ${photo.credit}, ${photo.licence}`);
  }

  const wanted = new Set(
    data.photos.flatMap((p) =>
      Object.values(data.widths).map((w) => `${p.theatreId}-${w}.webp`)
    )
  );
  for (const name of await fs.readdir(IMAGES_DIR)) {
    if (!wanted.has(name)) console.warn(`No longer used: data/photos/${name}`);
  }
}

main().catch((error) => {
  console.error(`\nFailed: ${error.message}`);
  process.exitCode = 1;
});
