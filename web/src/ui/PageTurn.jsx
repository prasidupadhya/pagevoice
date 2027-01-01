import { ChevronLeft, ChevronRight } from "lucide-react";

/** The way to the section before and the one after. */
export default function PageTurn({ book, chapter, t, onShow }) {
  return (
    <nav className="page-turn" aria-label={t("pageTurn")}>
      {[
        [chapter - 1, "previousChapter", ChevronLeft],
        [chapter + 1, "nextChapter", ChevronRight],
      ].map(([to, label, Icon]) =>
        book.chapters[to] ? (
          <button key={label} onClick={() => onShow(to)}>
            <Icon size={18} aria-hidden="true" />
            <span>
              <small>{t(label)}</small>
              <span className="page-turn-title">{book.chapters[to].title}</span>
            </span>
          </button>
        ) : (
          <span key={label} />
        ),
      )}
    </nav>
  );
}
