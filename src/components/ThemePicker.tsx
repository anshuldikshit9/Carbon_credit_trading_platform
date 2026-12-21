import { useEffect, useState } from "react";
import { Palette } from "lucide-react";

const themes = ["Forest", "Ocean", "Orchid"];
export default function ThemePicker() {
  const [theme, setTheme] = useState(themes[0]);
  function apply(value: string) {
    const name = themes.includes(value) ? value : themes[0];
    document.documentElement.dataset.cx = name;
    setTheme(name);
  }
  useEffect(() => {
    try { apply(localStorage.getItem("cx-theme") || themes[0]); }
    catch { apply(themes[0]); }
  }, []);
  return (
    <label className="cx-picker" title={"Theme · " + theme}>
      <Palette size={18} aria-hidden />
      <span className="hidden sm:inline">{theme}</span>
      <select aria-label="Website theme" value={theme} onChange={event => {
        const name = event.target.value;
        apply(name);
        try { localStorage.setItem("cx-theme", name); } catch { /* Session only */ }
      }}>
        {themes.map(name => <option key={name}>{name}</option>)}
      </select>
    </label>
  );
}
