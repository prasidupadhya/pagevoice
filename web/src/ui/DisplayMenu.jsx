import { useEffect, useId, useRef, useState } from "react";
import { Type, Minus, Plus } from "lucide-react";
import Segmented from "./Segmented";
import { useLeaving } from "./motion";
import { FONTS, SPACINGS, TEXT_SIZES, THEMES, WIDTHS } from "./prefs";
const WIDTH_LABELS = {
  narrow: "widthNarrow",
  medium: "widthMedium",
  wide: "widthWide",
};

const SPACING_LABELS = {
  close: "spacingClose",
  normal: "spacingNormal",
  open: "spacingOpen",
};
const FONT_LABELS = { serif: "fontBook", sans: "fontClear" };

function Choice({ legend, options, value, onChange }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <Segmented
        label={legend}
        options={options.map(([id, text]) => ({ id, text, "data-option": id }))}
        value={value}
        onChange={onChange}
      />
    </fieldset>
  );
}

/** Disclosure popover for reading appearance and interface language. */
export default function DisplayMenu({ prefs, setPref, t }) {
  const [open, setOpen] = useState(false),
    root = useRef(null),
    button = useRef(null),
    menu = useRef(null),
    shown = useLeaving(open, menu),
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
    <div
      className="popover-root"
      ref={root}
      onBlur={({ relatedTarget }) => {
        // The Tab key has led out of it.
        if (relatedTarget && !root.current.contains(relatedTarget))
          setOpen(false);
      }}
    >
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
      {shown && (
        <div
          className={`popover ${open ? "" : "is-leaving"}`}
          id={id}
          ref={menu}
          inert={!open}
        >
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
            legend={t("lineSpacing")}
            options={Object.keys(SPACINGS).map((v) => [
              v,
              t(SPACING_LABELS[v]),
            ])}
            value={prefs.spacing}
            onChange={(v) => setPref("spacing", v)}
          />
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
