import { useLayoutEffect, useMemo, useState } from "react";
import { themes, defaultThemeId } from "./themes";
import { ThemeContext } from "./useTheme";

const STORAGE_KEY = "west-end-theme";

// Fall back on default theme if need to
function readStoredThemeId() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored && themes[stored] ? stored : defaultThemeId;
  } catch {
    return defaultThemeId;
  }
}

export function ThemeProvider({ children }) {
  const [themeId, setThemeId] = useState(readStoredThemeId);

  // useLayoutEffect so the variables are applied before the browser paints
  useLayoutEffect(() => {
    const root = document.documentElement;
    for (const [property, value] of Object.entries(themes[themeId].colors)) {
      root.style.setProperty(property, value);
    }
    try {
      localStorage.setItem(STORAGE_KEY, themeId);
    } catch {
      // Private browsing can block storage. The theme still works this visit.
    }
  }, [themeId]);

  const value = useMemo(
    () => ({ themeId, theme: themes[themeId], setThemeId }),
    [themeId]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}
