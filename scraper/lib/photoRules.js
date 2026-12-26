/**
 * Which photos the site may use, and what must be recorded about each one.
 * Used when fetching (fetchPhotos.js) and by the check in web/tests.
 */

// Public domain, CC0, CC BY and CC BY-SA, as Commons writes them. Anything
// else fails, including NC (non-commercial) and ND (no changes) licences.
const ALLOWED_LICENCES = [
  /^Public domain$/,
  /^CC0( 1\.0)?$/,
  /^CC BY(-SA)? (1\.0|2\.0|2\.5|3\.0|4\.0)( [a-z]{2,3})?$/,
];

const ALLOWED_LICENCE_URLS =
  /^https:\/\/creativecommons\.org\/(licenses\/by(-sa)?|publicdomain\/(zero|mark))\/\d\.\d(\/[a-z]{2,3})?\/?(deed\.[a-z]+)?$/;

const REQUIRED = [
  "theatreId",
  "file",
  "title",
  "author",
  "credit",
  "page",
  "licence",
  "changes",
  "alt",
  "focus",
];

/** Everything wrong with one photo's record, as a list of messages. */
export function findPhotoProblems(photo) {
  const problems = [];
  for (const key of REQUIRED) {
    if (typeof photo[key] !== "string" || !photo[key].trim()) {
      problems.push(`"${key}" is missing`);
    }
  }

  const licence = photo.licence ?? "";
  if (!ALLOWED_LICENCES.some((pattern) => pattern.test(licence))) {
    problems.push(`licence "${licence}" is not allowed`);
  }
  if (licence.startsWith("CC")) {
    const url = photo.licenceUrl ?? "";
    // The link must be for the same licence, not just any allowed one.
    const kind = licence.startsWith("CC0")
      ? "publicdomain/zero"
      : `licenses/${licence.includes("-SA") ? "by-sa" : "by"}/`;
    if (!ALLOWED_LICENCE_URLS.test(url) || !url.includes(kind)) {
      problems.push(`licence link "${url}" does not match "${licence}"`);
    }
  }

  if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(photo.page ?? "")) {
    problems.push("the page is not a Wikimedia Commons file");
  }
  if (/^(unknown|see below|n\/a|no machine-readable)\b/i.test(photo.author ?? "")) {
    problems.push(`author "${photo.author}" names nobody`);
  }
  return problems;
}
