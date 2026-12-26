import data from "../../../data/photos.json";

// Only the web addresses go in the main bundle. A photo is downloaded when its
// ticket opens.
const files = import.meta.glob("../../../data/photos/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
const urlOf = (name) => files[`../../../data/photos/${name}.webp`];

const byTheatre = new Map(
  data.photos.map((photo) => [
    photo.theatreId,
    {
      ...photo,
      small: urlOf(`${photo.theatreId}-${data.widths.small}`),
      large: urlOf(`${photo.theatreId}-${data.widths.large}`),
      smallWidth: data.widths.small,
      largeWidth: data.widths.large,
    },
  ])
);

/** The theatre's photo, or undefined if no suitable one was found. */
export const photoFor = (theatreId) => byTheatre.get(theatreId);
