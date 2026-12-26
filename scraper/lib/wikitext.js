/**
 * Reads the "production" line of a theatre's Wikipedia infobox, for example:
 *   | production = ''[[The Lion King (musical)|The Lion King]]''
 */

/** Removes markup, keeping the words a reader would see. */
function toPlainText(wikitext) {
  return wikitext
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1") // [[link|Text]] -> Text
    .replace(/'{2,}/g, "") // bold and italic marks
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Wikipedia writes titles of works in italics. That separates a real show from
 * a note such as "Summer interim period", and a title from extras after it such
 * as "(since 25 March 1974)".
 *
 * Returns { title, linkTarget, note }. All are null when nothing is listed.
 */
export function readProduction(wikitext) {
  const nothing = { title: null, linkTarget: null, note: null };
  // [^\S\n] is a space that isn't a line break: an empty field must not
  // swallow the next line.
  const line = wikitext.match(/\|[^\S\n]*production[^\S\n]*=([^\n]*)/i)?.[1];
  const value = line
    ?.replace(/<!--.*?(-->|$)/g, "")
    .replace(/<ref[^>]*\/>/gi, "")
    .replace(/<ref[^>]*>.*?(<\/ref>|$)/gi, "")
    .replace(/<br\s*\/?>/gi, " ")
    .trim();
  if (!value) return nothing;

  const works = [...value.matchAll(/'{2,}(.+?)'{2,}/g)].map((m) => m[1]);
  if (works.length === 0) return { ...nothing, note: toPlainText(value) };
  return {
    title: works.map(toPlainText).join(" / "),
    // With two shows there is no single article to look the type up in.
    linkTarget:
      works.length === 1 ? (works[0].match(/\[\[([^|\]]+)/)?.[1] ?? null) : null,
    note: null,
  };
}
