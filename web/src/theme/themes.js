/**
 * The site's themes. Each has a folder of its own:
 *   theme.js     its colours, its display font and how photos are tinted
 *   look.css     its title, drawer, rope, theatre icons and ticket
 *   mapStyle.js  how it draws the map, listed separately in mapStyles.js
 * Nothing in them is downloaded until that theme is chosen.
 *
 * Every colour has one job, named here, and becomes a CSS variable: roadMain is
 * var(--road-main).
 *
 * MAP
 *   land, water, park    the main colour of each. mapStyle.js adds the texture
 *   roadMain, roadMinor  minor roads are quieter
 *   marker, markerWall   a theatre's roof and walls
 *   markerEdge           its outline and doors
 *   chosen, chosenText   the label on the theatre or station picked out
 *   label, labelOutline  theatre names, and what keeps every name readable
 *   station              tube stations and their names, quieter than theatres
 *   title, frame         the site's title, and fine lines around things
 * DRAWER AND ROPE
 *   bar, barText         the drawer's bar
 *   barTrim              the decoration along the bar's edge
 *   panel, panelText     the drawer's inside, and messages
 *   button, buttonText   buttons in the panel, and whatever is chosen there
 *   rope, ropeEdge       the cord and tassel, and their outline
 *   ropeMetal            the ring, its mount and the tassel's band
 * TICKET
 *   paper, paperText     the information panel
 *   accent               production type and status
 *   strip, stripText     "Admit one", photo credit and close button
 *   posterInk            the lettering when there is no photo
 * EVERYWHERE
 *   focus, focusHalo     keyboard focus ring, in two tones to suit any backdrop
 *   shadow
 *
 * tests/contrast.spec.js measures these. Run it after changing a colour.
 */
export const themes = {
  "opening-night": {
    label: "Opening Night",
    load: () => import("./opening-night"),
  },
  "ink-and-wash": {
    label: "Matinée",
    load: () => import("./ink-and-wash"),
  },
  "paper-theatre": {
    label: "Paper Theatre",
    load: () => import("./paper-theatre"),
  },
  burgundy: {
    label: "Burgundy and Gold",
    load: () => import("./burgundy"),
  },
  royal: {
    label: "Royal Blue",
    load: () => import("./royal"),
  },
  ink: {
    label: "Red and Ink",
    load: () => import("./ink"),
  },
};

export const defaultThemeId = "opening-night";

const toProperty = (role) =>
  `--${role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/** Puts a loaded theme on the page: its colours, and its look.css. */
export function applyTheme(id, { colors, photo, displayFont, scheme }) {
  const root = document.documentElement;
  root.dataset.theme = id;
  root.style.colorScheme = scheme;
  root.style.setProperty("--font-display", `"${displayFont}", serif`);
  for (const [role, value] of Object.entries(colors)) {
    root.style.setProperty(toProperty(role), value);
  }
  root.style.setProperty("--photo-filter", photo.filter);
  root.style.setProperty("--photo-tint", photo.tint);
  // Colours the browser's own bar on phones
  document.querySelector('meta[name="theme-color"]').content = colors.land;
}
