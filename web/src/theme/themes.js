/**
 * The site's colour themes. Every colour has one job, named here, and becomes
 * a CSS variable: roadMain is var(--road-main).
 *
 * MAP
 *   land, water, park    solid fills
 *   roadMain, roadMinor  minor roads are quieter
 *   tubeEdge             thin edge either side of the official tube colours
 *   marker, markerEdge   theatres, the most noticeable things on the map
 *   label, labelOutline  every name on the map, and what keeps it readable
 *   title, frame         the site's title, and the line around the map
 * DRAWER AND ROPE
 *   bar, barText         the drawer's bar and buttons, and whatever is chosen
 *   barTrim              the fine line along the bar's hem
 *   panel, panelText     the drawer's inside, and messages
 *   rope, ropeEdge       the cord and tassel, and their outline
 *   ropeMetal            the ring, stud and band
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
  burgundy: {
    label: "Burgundy and Gold",
    colors: {
      land: "#f0e6cb",
      water: "#c79f98",
      park: "#c3bb84",
      roadMain: "#c2a362",
      roadMinor: "#ddd0a8",
      tubeEdge: "#fbf7e4",
      marker: "#8c2531",
      markerEdge: "#391113",
      label: "#391113",
      labelOutline: "#f6efd8",
      title: "#7d1f2c",
      frame: "#897862",
      bar: "#8c2f38",
      barText: "#fbf6dc",
      barTrim: "#d6ab55",
      panel: "#fbf7e4",
      panelText: "#391113",
      rope: "#b98a34",
      ropeMetal: "#fbf0c4",
      ropeEdge: "#391113",
      paper: "#f7f5df",
      paperText: "#391113",
      accent: "#8c2531",
      strip: "#4a1519",
      stripText: "#f1dfa6",
      posterInk: "#f1dfa6",
      focus: "#391113",
      focusHalo: "#fffae3",
      shadow: "#39111355",
    },
    photo: {
      filter: "saturate(0.75) sepia(0.18) contrast(1.05)",
      tint: "#c8862b40",
    },
  },
  royal: {
    label: "Royal Blue",
    colors: {
      land: "#e4eaf5",
      water: "#7f9bd1",
      park: "#aecbcd",
      roadMain: "#a3b4da",
      roadMinor: "#ccd6ea",
      tubeEdge: "#ffffff",
      marker: "#0a0c95",
      markerEdge: "#0d1547",
      label: "#1c1a3a",
      labelOutline: "#f3f6fb",
      title: "#0a0c95",
      frame: "#6b7fb3",
      bar: "#3553a0",
      barText: "#ffffff",
      barTrim: "#e9b949",
      panel: "#fcfff2",
      panelText: "#1f1b4d",
      rope: "#3e65b8",
      ropeMetal: "#e9b949",
      ropeEdge: "#141a4a",
      paper: "#fcfff2",
      paperText: "#1c1a3a",
      accent: "#1d2f9e",
      strip: "#2b3157",
      stripText: "#fcfff2",
      posterInk: "#fcfff2",
      focus: "#141a4a",
      focusHalo: "#ffffff",
      shadow: "#1c2a6644",
    },
    photo: {
      filter: "saturate(0.7) contrast(1.06)",
      tint: "#3e65b85c",
    },
  },
  ink: {
    label: "Red and Ink",
    colors: {
      land: "#fefbfb",
      water: "#a9a1a1",
      park: "#e6dede",
      roadMain: "#8a8282",
      roadMinor: "#d0c9c9",
      tubeEdge: "#fefbfb",
      marker: "#d02e26",
      markerEdge: "#262323",
      label: "#262323",
      labelOutline: "#fefbfb",
      title: "#b9271a",
      frame: "#393939",
      bar: "#242121",
      barText: "#fefbfb",
      barTrim: "#d02e26",
      panel: "#fefbfb",
      panelText: "#262323",
      rope: "#d02e26",
      ropeMetal: "#dfdcdc",
      ropeEdge: "#262323",
      paper: "#fefbfb",
      paperText: "#262323",
      accent: "#b9271a",
      strip: "#262323",
      stripText: "#fefbfb",
      posterInk: "#fefbfb",
      focus: "#262323",
      focusHalo: "#fefbfb",
      shadow: "#3a1a1866",
    },
    photo: {
      filter: "grayscale(1) contrast(1.12)",
      tint: "#b9271a1f",
    },
  },
  classic: {
    label: "Classic Playbill",
    colors: {
      land: "#f2ebda",
      water: "#c0d2ce",
      park: "#c7d1b3",
      roadMain: "#be9860",
      roadMinor: "#d4bc94",
      tubeEdge: "#f2ebda",
      marker: "#8c1d2b",
      markerEdge: "#1b1712",
      label: "#1b1712",
      labelOutline: "#f2ebda",
      title: "#1b1712",
      frame: "#1b1712",
      bar: "#8c1d2b",
      barText: "#f2ebda",
      barTrim: "#d3a04c",
      panel: "#f2ebda",
      panelText: "#1b1712",
      rope: "#8c1d2b",
      ropeMetal: "#d3a04c",
      ropeEdge: "#1b1712",
      paper: "#f8f2e3",
      paperText: "#1b1712",
      accent: "#8c1d2b",
      strip: "#2a231b",
      stripText: "#ede3cc",
      posterInk: "#ede3cc",
      focus: "#1b1712",
      focusHalo: "#f2ebda",
      shadow: "#1b171261",
    },
    photo: {
      filter: "saturate(0.7) sepia(0.25)",
      tint: "#a8752c33",
    },
  },
  mosaic: {
    label: "Mosaic Marquee",
    colors: {
      land: "#f5efdc",
      water: "#598db7",
      park: "#6ca27a",
      roadMain: "#e19a48",
      roadMinor: "#e8b87c",
      tubeEdge: "#f5efdc",
      marker: "#c93f24",
      markerEdge: "#182848",
      label: "#182848",
      labelOutline: "#f5efdc",
      title: "#182848",
      frame: "#182848",
      bar: "#b83d24",
      barText: "#f9f4e6",
      barTrim: "#f0b352",
      panel: "#f5efdc",
      panelText: "#182848",
      rope: "#d64a2e",
      ropeMetal: "#f0b352",
      ropeEdge: "#182848",
      paper: "#faf5e6",
      paperText: "#182848",
      accent: "#b83d24",
      strip: "#182848",
      stripText: "#f7eed6",
      posterInk: "#f7eed6",
      focus: "#182848",
      focusHalo: "#f5efdc",
      shadow: "#18284861",
    },
    photo: {
      filter: "saturate(0.95) contrast(1.04)",
      tint: "#dd8b2e26",
    },
  },
};

export const defaultThemeId = "burgundy";

const toProperty = (role) =>
  `--${role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

export function applyTheme({ colors, photo }) {
  const root = document.documentElement;
  for (const [role, value] of Object.entries(colors)) {
    root.style.setProperty(toProperty(role), value);
  }
  root.style.setProperty("--photo-filter", photo.filter);
  root.style.setProperty("--photo-tint", photo.tint);
  // Colours the browser's own bar on phones
  document.querySelector('meta[name="theme-color"]').content = colors.land;
}
