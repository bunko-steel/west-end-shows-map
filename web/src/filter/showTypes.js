/** The kinds of production that can be filtered by: only those in the data. */

const LABELS = {
  MUSICAL: "Musicals",
  PLAY: "Plays",
  OTHER: "Other",
};

/** [{ type, label, count }], the most common first and "Other" always last. */
export function countTypes(theatres) {
  const counts = new Map();
  for (const { showName, type } of theatres) {
    if (showName && type) counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return [...counts]
    .map(([type, count]) => ({ type, count, label: LABELS[type] ?? type }))
    .sort(
      (a, b) =>
        (a.type === "OTHER") - (b.type === "OTHER") || b.count - a.count
    );
}

/** Finishes "10 …" and "Showing …". */
export function describeShows(type) {
  if (!type) return "current shows";
  if (type === "OTHER") return "other shows";
  return (LABELS[type] ?? type).toLowerCase();
}
