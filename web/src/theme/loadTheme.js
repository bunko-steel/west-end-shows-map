import { defaultThemeId, themes } from "./themes";

const STORAGE_KEY = "west-end-theme";

/** The saved theme, or the default if there is none or it no longer exists. */
function readStoredThemeId() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored && Object.hasOwn(themes, stored) ? stored : defaultThemeId;
  } catch {
    return defaultThemeId;
  }
}

/** Only a choice is saved, so that a new default reaches everyone else. */
export function storeThemeId(id) {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Private browsing can block storage. The theme still works this visit.
  }
}

/** Downloads a theme's colours and look.css. */
export async function loadTheme(id) {
  const { default: theme } = await themes[id].load();
  return { id, theme };
}

/** For startApp(): the theme has to be here before anything is shown. */
export const loadStoredTheme = () => loadTheme(readStoredThemeId());
