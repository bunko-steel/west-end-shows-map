/**
 * Works out whether a show is a musical, play, opera, ballet or dance piece
 * from what Wikipedia and Wikidata say about it, never from its title.
 *
 * Any one source can be wrong: Wikidata has listed "Harry Potter and the
 * Cursed Child", a play, as a musical. So two sources must agree and none may
 * disagree. Otherwise the type stays empty and is reported, for a person to
 * settle in data/showOverrides.json.
 */

export const TYPES = ["MUSICAL", "PLAY", "OPERA", "BALLET", "DANCE", "OTHER"];

// Wikidata's "form of creative work" values
const WIKIDATA_FORMS = {
  Q2743: "MUSICAL",
  Q643684: "MUSICAL", // jukebox musical
  Q25379: "PLAY",
  Q1344: "OPERA",
  Q41425: "BALLET",
  Q11639: "DANCE",
};

const WORDS = [
  ["MUSICAL", /\bmusicals?\b/i],
  ["PLAY", /\bplays?\b/i],
  ["OPERA", /\b(?<!(rock|soap) )operas?\b/i], // a rock opera is no opera
  ["BALLET", /\bballets?\b/i],
  ["DANCE", /\bdance (work|piece|show|production)s?\b/i],
];

/** The type a piece of text names, or null if it names none or several. */
function typeInText(text) {
  const types = WORDS.filter(([, pattern]) => pattern.test(text ?? ""));
  return types.length === 1 ? types[0][0] : null;
}

/** "Hamilton (musical)" -> "musical" */
const bracketsIn = (title) => title?.match(/\(([^)]*)\)$/)?.[1];

/**
 * linkTarget: the article title the theatre's page links to
 * article: that article, with its title and short description
 * forms: ids from Wikidata's P7937 for that article
 */
export function findProductionType({ linkTarget, article, forms }) {
  const evidence = {
    title: typeInText(bracketsIn(linkTarget) ?? bracketsIn(article?.title)),
    description: typeInText(article?.description),
    wikidata: null,
  };
  const formTypes = new Set(forms.map((id) => WIKIDATA_FORMS[id]));
  formTypes.delete(undefined);
  if (formTypes.size === 1) [evidence.wikidata] = formTypes;

  const found = Object.values(evidence).filter(Boolean);
  const isAgreed = found.length >= 2 && new Set(found).size === 1;
  return { type: isAgreed ? found[0] : null, evidence };
}
