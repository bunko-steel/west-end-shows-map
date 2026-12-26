import { expect, test } from "@playwright/test";
import { themes } from "../src/theme/themes.js";

const parse = (hex) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Contrast ratio as defined by WCAG, from 1 (none) to 21. */
function contrast(a, b) {
  const luminance = (hex) => {
    const [r, g, bl] = parse(hex).map((v) =>
      v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** The colour you see when `top` covers `below` with the given opacity. */
function mix(top, below, opacity) {
  const [t, b] = [parse(top), parse(below)];
  const channels = t.map((v, i) =>
    Math.round((v * opacity + b[i] * (1 - opacity)) * 255)
  );
  return `#${channels.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const difference = (a, b) =>
  Math.hypot(...parse(a).map((v, i) => v - parse(b)[i]));

const MAP_ROLES = ["land", "water", "park", "roadMain", "roadMinor"];

for (const [id, { label, colors: c }] of Object.entries(themes)) {
  test(`${label}: colours are readable`, () => {
    const lowest = {};
    const expectAtLeast = (minimum, name, ratio) => {
      const kind = minimum === 4.5 ? "text" : "shapes";
      if (!(ratio >= lowest[kind]?.ratio)) lowest[kind] = { name, ratio };
      expect.soft(ratio, `${name} is ${ratio.toFixed(2)}`)
        .toBeGreaterThanOrEqual(minimum);
    };

    const text = [
      ["label", "labelOutline"],
      ["label", "land"],
      ["title", "labelOutline"],
      ["title", "land"],
      ["barText", "bar"],
      ["bar", "panel"],
      ["panelText", "panel"],
      ["paperText", "paper"],
      ["accent", "paper"],
      ["stripText", "strip"],
      ["posterInk", "accent"],
    ];
    for (const [front, back] of text) {
      expectAtLeast(4.5, `${front} on ${back}`, contrast(c[front], c[back]));
    }
    // The poster's rays darken the accent towards the strip colour.
    expectAtLeast(
      4.5,
      "posterInk on the darkest rays",
      contrast(c.posterInk, mix(c.strip, c.accent, 0.5))
    );
    // The photo credit sits on 90% strip colour, whatever the photo is.
    for (const photo of ["#ffffff", "#000000"]) {
      expectAtLeast(
        4.5,
        `photo credit over ${photo}`,
        contrast(c.stripText, mix(c.strip, photo, 0.9))
      );
    }

    // Shapes drawn in two tones pass if either tone stands out.
    const twoTone = [
      ["marker", "markerEdge", MAP_ROLES],
      ["focus", "focusHalo", [...MAP_ROLES, "panel", "paper", "bar"]],
      ["rope", "ropeEdge", ["land", "park", "water", "roadMain"]],
      ["ropeMetal", "ropeEdge", ["land", "park", "water", "bar", "roadMain"]],
      ["stripText", "strip", ["land", "paper", "park", "water"]], // close button
      ["bar", "frame", ["land"]],
      ["label", "labelOutline", MAP_ROLES], // a station found by searching
      ["tubeEdge", "land", ["roadMain"]],
    ];
    for (const [inner, edge, backdrops] of twoTone) {
      for (const backdrop of backdrops) {
        expectAtLeast(
          backdrop === "roadMain" && inner === "tubeEdge" ? 1.5 : 3,
          `${inner} or ${edge} against ${backdrop}`,
          Math.max(
            contrast(c[inner], c[backdrop]),
            contrast(c[edge], c[backdrop])
          )
        );
      }
    }
    expectAtLeast(3, "marker against land", contrast(c.marker, c.land));
    expectAtLeast(3, "focus ring tones", contrast(c.focus, c.focusHalo));

    // Each kind of thing on the map has a colour of its own.
    const kinds = [...MAP_ROLES, "marker"];
    for (const [i, a] of kinds.entries()) {
      for (const b of kinds.slice(i + 1)) {
        expect
          .soft(difference(c[a], c[b]), `${a} and ${b} look alike`)
          .toBeGreaterThan(0.1);
      }
    }
    // Shown in the report: the closest call of each sort
    test.info().annotations.push({
      type: id,
      description: Object.entries(lowest)
        .map(([kind, l]) => `${kind}: ${l.name} ${l.ratio.toFixed(2)}`)
        .join("; "),
    });
  });
}
