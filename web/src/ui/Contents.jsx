import { useEffect, useMemo, useRef } from "react";
import { Bookmark, X } from "lucide-react";

/** The contents list: a column beside the page, or a drawer over it. */
export default function Contents({
  book,
  chapter,
  drawer,
  open,
  t,
  onClose,
  onShow,
}) {
  const root = useRef(null);
  // Counted once per change rather than on every render.
  const prepared = useMemo(() => {
    const counts = [];
    for (const id in book.prepared) {
      const chapter = Number(id.slice(0, id.indexOf(":")));
      counts[chapter] = (counts[chapter] || 0) + 1;
    }
    return counts;
  }, [book.prepared]);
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
      prepared[index] &&
        t("audioReady", {
          n: prepared[index],
          total: book.chapters[index].sentences.length,
        }),
    ]
      .filter(Boolean)
      .join(" · ");
  if (drawer && !open) return null;
  return (
    <>
      {open && (
        <div className="backdrop" aria-hidden="true" onClick={onClose} />
      )}
      <nav
        ref={root}
        role={open ? "dialog" : undefined}
        aria-modal={open ? "true" : undefined}
        className={`contents ${open ? "is-drawer" : ""}`}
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
              <button
                onClick={() => onShow(index)}
                aria-current={index === chapter ? "page" : undefined}
              >
                <span className="contents-number">{index + 1}</span>{" "}
                <span>
                  {section.title}
                  {note(index) && <small>{note(index)}</small>}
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
