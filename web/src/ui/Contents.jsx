import { useEffect, useRef } from "react";
import { Bookmark, X } from "lucide-react";
import { timeText } from "../offline/format";
import { useLeaving } from "./motion";

/** The contents list: a column beside the page, or a drawer over it. */
export default function Contents({
  book,
  chapter,
  seconds,
  rate,
  drawer,
  open,
  t,
  onClose,
  onShow,
}) {
  const root = useRef(null),
    shown = useLeaving(open, root),
    leaving = shown && !open;
  useEffect(() => {
    root.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView?.({ block: "nearest" });
  }, [chapter]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    const focusable = () => [...root.current.querySelectorAll("button")];
    (
      root.current.querySelector('[aria-current="page"]') || focusable()[0]
    ).focus();
    const key = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab") return;
      const buttons = focusable(),
        edge = e.shiftKey ? buttons[0] : buttons.at(-1);
      if (document.activeElement !== edge) return;
      e.preventDefault();
      (e.shiftKey ? buttons.at(-1) : buttons[0]).focus();
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);
  const note = (index) =>
    [
      ["front_matter", "back_matter"].includes(
        book.analysis.sections[index]?.kind,
      ) && t(book.analysis.sections[index].kind),
      timeText(seconds[index] / rate, t),
    ]
      .filter(Boolean)
      .join(" · ");
  if (drawer && !shown) return null;
  return (
    <>
      {shown && (
        <div
          className={`backdrop ${leaving ? "is-leaving" : ""}`}
          aria-hidden="true"
          onClick={onClose}
        />
      )}
      <nav
        ref={root}
        role={open ? "dialog" : undefined}
        aria-modal={open ? "true" : undefined}
        inert={leaving}
        className={`contents ${shown ? "is-drawer" : ""} ${leaving ? "is-leaving" : ""}`}
        aria-label={t("chapters")}
      >
        <div className="contents-heading">
          <h2>{t("chapters")}</h2>
          {open && (
            <button
              className="icon-button"
              onClick={onClose}
              aria-label={t("close")}
            >
              <X size={20} />
            </button>
          )}
        </div>
        <ol>
          {book.chapters.map((section, index) => (
            <li key={index}>
              {section.part && <h3>{section.part}</h3>}
              <button
                onClick={() => onShow(index)}
                aria-current={index === chapter ? "page" : undefined}
              >
                <span className="contents-number">{index + 1}</span>{" "}
                <span>
                  {section.title}
                  <small>{note(index)}</small>
                </span>
              </button>
            </li>
          ))}
        </ol>
        {book.bookmarks?.length > 0 && (
          <>
            <div className="contents-heading">
              <h2>{t("bookmarks")}</h2>
            </div>
            <ul>
              {book.bookmarks.map((id) => {
                const [ch, s] = id.split(":").map(Number);
                return (
                  <li key={id}>
                    <button onClick={() => onShow(ch, s)}>
                      <Bookmark size={16} aria-hidden="true" />
                      <span className="contents-quote">
                        {book.chapters[ch]?.sentences[s]}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </nav>
    </>
  );
}
