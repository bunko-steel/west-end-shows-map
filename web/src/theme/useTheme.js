import { createContext, useContext } from "react";

export const ThemeContext = createContext(null);

/**
 * Gives { themeId, theme, chosenId, chooseTheme }. chosenId is ahead of themeId
 * for the moment that a newly chosen theme takes to load. If it couldn't load,
 * failedId names it until retryTheme() or dismissFailure().
 */
export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
