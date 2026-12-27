import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { whenFontReady } from "./fonts";
import { loadTheme, storeThemeId } from "./loadTheme";
import { applyTheme } from "./themes";
import { ThemeContext } from "./useTheme";

const MOST_FONT_MS = 800; // to wait for a new theme's font before showing it

/**
 * A theme is downloaded when it is chosen, which takes a moment. Until then the
 * page keeps the old one whole, so it never shows a mixture.
 *
 * @param {{id: string, theme: object}} initial - from loadStoredTheme()
 */
export function ThemeProvider({ initial, children }) {
  const [active, setActive] = useState(initial);
  const [chosenId, setChosenId] = useState(initial.id);

  // useLayoutEffect so the variables are applied before the browser paints
  useLayoutEffect(() => applyTheme(active.id, active.theme), [active]);

  useEffect(() => {
    if (chosenId === active.id) return;
    let isCurrent = true; // until another theme is chosen
    loadTheme(chosenId)
      .then(async (next) => {
        await whenFontReady(next.theme.displayFont, MOST_FONT_MS);
        if (isCurrent) setActive(next);
      })
      .catch((error) => {
        console.error("Could not load the theme:", error);
        if (isCurrent) setChosenId(active.id);
      });
    return () => {
      isCurrent = false;
    };
  }, [chosenId, active.id]);

  const chooseTheme = useCallback((id) => {
    setChosenId(id);
    storeThemeId(id);
  }, []);

  const value = useMemo(
    () => ({
      themeId: active.id,
      theme: active.theme,
      chosenId,
      chooseTheme,
    }),
    [active, chosenId, chooseTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}
