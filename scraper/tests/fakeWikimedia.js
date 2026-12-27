/**
 * Loaded before weeklyListings.js by the tests, so that it never touches the
 * internet. FAKE_PAGES names a JSON file of { page title: wikitext or null }.
 */
import fs from "node:fs";

const pages = JSON.parse(fs.readFileSync(process.env.FAKE_PAGES, "utf-8"));

globalThis.fetch = async (url) => {
  const query = new URL(url).searchParams;
  if (query.get("prop") === "revisions") {
    const found = query.get("titles").split("|").map((title) =>
      pages[title] == null
        ? { title, missing: true }
        : { title, revisions: [{ slots: { main: { content: pages[title] } } }] }
    );
    return Response.json({ query: { pages: found } });
  }
  // Articles about shows: "X (musical)" is described as a musical, and so on.
  const found = query.get("titles").split("|").map((title) => ({
    title,
    description: title.match(/\((.*)\)/)?.[1] ?? "Something else",
  }));
  return Response.json({ query: { pages: found } });
};
