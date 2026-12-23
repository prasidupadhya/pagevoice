import { useEffect, useId, useRef, useState } from "react";
import { Type, Minus, Plus } from "lucide-react";
import { FONTS, TEXT_SIZES, THEMES, WIDTHS } from "./prefs";
const WIDTH_LABELS = {
  narrow: "widthNarrow",
  medium: "widthMedium",
  wide: "widthWide",
};

const FONT_LABELS = { serif: "fontBook", sans: "fontClear" };

function Choice({ legend, options, value, onChange }) {
  const name = useId();
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="segmented">
        {options.map(([option, label]) => (
          <label key={option} data-option={option}>
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Disclosure popover for reading appearance and interface language. */
export default function DisplayMenu({ prefs, setPref, t }) {
  const [open, setOpen] = useState(false),
    root = useRef(null),
    button = useRef(null),
    id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
        if (!root.current?.contains(e.target)) setOpen(false);
      },
      key = (e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          setOpen(false);
          button.current?.focus();
        }
      };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);
  const size = TEXT_SIZES.indexOf(prefs.textSize);
  return (
    <div className="popover-root" ref={root}>
      <button
        ref={button}
        className="icon-button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={t("display")}
        title={t("display")}
        onClick={() => setOpen(!open)}
      >
        <Type size={20} />
      </button>
      {open && (
        <div className="popover" id={id}>
          <Choice
            legend={t("theme")}
            options={THEMES.map((v) => [v, t(v)])}
            value={prefs.theme}
            onChange={(v) => setPref("theme", v)}
          />
          <Choice
            legend={t("typeface")}
            options={FONTS.map((v) => [v, t(FONT_LABELS[v])])}
            value={prefs.font}
            onChange={(v) => setPref("font", v)}
          />
          <fieldset>
            <legend>{t("textSize")}</legend>
            <div className="stepper">
              <button
                className="icon-button"
                aria-label={t("smallerText")}
                disabled={size <= 0}
                onClick={() => setPref("textSize", TEXT_SIZES[size - 1])}
              >
                <Minus size={18} />
              </button>
              <output aria-live="polite">{prefs.textSize}px</output>
              <button
                className="icon-button"
                aria-label={t("largerText")}
                disabled={size >= TEXT_SIZES.length - 1}
                onClick={() => setPref("textSize", TEXT_SIZES[size + 1])}
              >
                <Plus size={18} />
              </button>
            </div>
          </fieldset>
          <Choice
            legend={t("lineWidth")}
            options={WIDTHS.map((v) => [v, t(WIDTH_LABELS[v])])}
            value={prefs.width}
            onChange={(v) => setPref("width", v)}
          />
          <label>
            {t("interface")}
            <select
              aria-label={t("interface")}
              value={prefs.locale}
              onChange={(e) => setPref("locale", e.target.value)}
            >
              <option value="en">English</option>
              <option value="es">Español</option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
