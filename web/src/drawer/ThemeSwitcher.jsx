import { themes } from "../theme/themes";
import { useTheme } from "../theme/useTheme";

// Gives a swatch for the colours in that palette. Ending on the first colour
// lets the wheel blend all the way round, without a hard seam at the top.
function swatchGradient({ colors }) {
  const slices = ["--water", "--curtain-red", "--brass", "--park", "--water"];
  return `conic-gradient(in oklab, ${slices.map((s) => colors[s]).join(", ")})`;
}

function ThemeSwitcher() {
  const { themeId, theme: activeTheme, setThemeId } = useTheme();

  return (
    <div className="palette">
      <span className="palette-name">Palette: {activeTheme.label}</span>
      <div className="palette-options">
        {Object.entries(themes).map(([id, theme]) => (
          <button
            key={id}
            type="button"
            className="swatch"
            onClick={() => setThemeId(id)}
            title={theme.label}
            aria-label={`${theme.label} palette`}
            aria-pressed={id === themeId}
          >
            <span style={{ background: swatchGradient(theme) }} />
          </button>
        ))}
      </div>
    </div>
  );
}

export default ThemeSwitcher;
