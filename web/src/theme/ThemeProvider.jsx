import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { whenFontReady } from "./fonts";
import { getStoredChoice, loadTheme, storeThemeId } from "./loadTheme";
import { applyTheme } from "./themes";
import { ThemeContext } from "./useTheme";

const MOST_FONT_MS = 800; // to wait for a new theme's font before showing it

/**
 * A theme is downloaded when it is chosen, which takes a moment. Until then the
 * page keeps the old one whole, so it never shows a mixture. If it can't be
 * downloaded, the old one stays and failedId says which one it was.
 *
 * @param {{id: string, theme: object}} initial - from loadFirstTheme()
 */
export function ThemeProvider({ initial, children }) {
  const [active, setActive] = useState(initial);
  const [chosenId, setChosenId] = useState(initial.id);
  const [failedId, setFailedId] = useState(null);
  const savedBeforeRef = useRef(null); // the choice to go back to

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
      .catch(async (error) => {
        console.error(`Theme: “${chosenId}” could not load.`, error);
        if (await window.pageGuard.reloadIfNew(() => isCurrent)) return;
        if (!isCurrent) return;
        storeThemeId(savedBeforeRef.current);
        setChosenId(active.id);
        setFailedId(chosenId);
      });
    return () => {
      isCurrent = false;
    };
  }, [chosenId, active.id]);

  const chooseTheme = useCallback(
    (id) => {
      if (chosenId === active.id) savedBeforeRef.current = getStoredChoice();
      setChosenId(id);
      setFailedId(null);
      storeThemeId(id);
    },
    [chosenId, active.id]
  );

  // Browsers can remember that a file failed until the page is opened again, so
  // asking for it again from here might never work.
  const retryTheme = useCallback(() => {
    storeThemeId(failedId);
    location.reload();
  }, [failedId]);

  const dismissFailure = useCallback(() => setFailedId(null), []);

  const value = useMemo(
    () => ({
      themeId: active.id,
      theme: active.theme,
      chosenId,
      chooseTheme,
      failedId,
      retryTheme,
      dismissFailure,
    }),
    [active, chosenId, chooseTheme, failedId, retryTheme, dismissFailure]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}
