import { themes } from "../theme/themes";
import { useTheme } from "../theme/useTheme";

/** Radio buttons: Tab reaches the group and the arrow keys change the theme. */
function ThemeSwitcher() {
  const { chosenId, chooseTheme } = useTheme();

  return (
    <fieldset className="palette">
      <legend className="visually-hidden">Map style</legend>
      {Object.entries(themes).map(([id, { label }]) => (
        <label key={id} className="palette-option">
          <input
            type="radio"
            name="theme"
            value={id}
            checked={id === chosenId}
            onChange={() => chooseTheme(id)}
          />
          {/* A real piece of each map: npm run theme-previews remakes them */}
          <img
            className="palette-preview"
            src={`/themes/${id}.webp`}
            width="96"
            height="40"
            alt=""
          />
          <span className="palette-name">{label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export default ThemeSwitcher;
