const LONG = 22;
const VERY_LONG = 42;

/** A class that sets longer titles smaller, so they stay in proportion. */
export function titleSize(title) {
  if (title.length > VERY_LONG) return "is-very-long";
  return title.length > LONG ? "is-long" : "";
}
