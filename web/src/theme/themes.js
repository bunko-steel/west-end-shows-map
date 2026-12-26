/**
 * Named colour schemes for the map.
 *
 * The "-text" colours are for small text, and for surfaces behind small text.
 * They are the same hue as their partner, dark enough to read comfortably.
 */
export const themes = {
  classic: {
    label: "Classic Playbill",
    colors: {
      "--parchment": "#f2ebda",
      "--ink": "#1b1712",
      "--brass": "#a8752c",
      "--water": "#9fc1c6",
      "--park": "#9cb68c",
      "--curtain-red": "#8c1d2b",
      "--curtain-red-text": "#8c1d2b",
      "--brass-text": "#7d5721",
      "--cream": "#ede3cc",
    },
    opacity: {
      water: 0.6,
      park: 0.5,
      roadMain: 0.7,
      roadMinor: 0.4,
      roundabout: 0.3,
      tubeLine: 0.5,
    },
  },
  mosaic: {
    label: "Mosaic Marquee",
    colors: {
      "--parchment": "#f5efdc",
      "--ink": "#182848",
      "--brass": "#dd8b2e",
      "--water": "#3e7cb1",
      "--park": "#3e8859",
      "--curtain-red": "#d64a2e",
      "--curtain-red-text": "#b83d24",
      "--brass-text": "#8f5615",
      "--cream": "#f7eed6",
    },
    opacity: {
      water: 0.85,
      park: 0.75,
      roadMain: 0.85,
      roadMinor: 0.55,
      roundabout: 0.55,
      tubeLine: 0.65,
    },
  },
};

export const defaultThemeId = "classic";
