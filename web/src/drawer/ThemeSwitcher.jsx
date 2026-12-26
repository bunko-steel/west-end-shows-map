import { themes } from "../theme/themes";
import { useTheme } from "../theme/useTheme";

/** Bands of the colours you notice first on that map, land being the widest. */
function sampleBands({ colors: { land, water, roadMain, marker } }) {
  return (
    `linear-gradient(135deg, ${land} 42%, ${water} 42% 56%, ` +
    `${roadMain} 56% 66%, ${marker} 66%)`
  );
}

/** Radio buttons: Tab reaches the group and the arrow keys change the theme. */
function ThemeSwitcher() {
  const { themeId, setThemeId } = useTheme();

  return (
    <fieldset className="palette">
      <legend className="visually-hidden">Colour theme</legend>
      {Object.entries(themes).map(([id, theme]) => (
        <label key={id} className="palette-option">
          <input
            type="radio"
            name="theme"
            value={id}
            checked={id === themeId}
            onChange={() => setThemeId(id)}
          />
          <span className="swatch" style={{ background: sampleBands(theme) }} />
          <span className="palette-name">{theme.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export default ThemeSwitcher;
