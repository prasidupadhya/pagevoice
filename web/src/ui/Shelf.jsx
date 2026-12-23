import { useMemo, useState } from "react";
import { Plus, Trash2, Search } from "lucide-react";
import { progressOf, relativeTime } from "../offline/format";

// Books without a cover image get cloth in one of these colours.
const CLOTH = [
  "#1f3a5f",
  "#7a2e2e",
  "#23513f",
  "#5b3a66",
  "#3b3f46",
  "#8a4b1c",
];
function BookCover({ book, store }) {
  const url = store.coverURL(book);
  if (url) return <img className="cover" src={url} alt="" loading="lazy" />;
  const seed = [...book.title].reduce((n, c) => n + c.codePointAt(0), 0);
  return (
    <span
      className="cover cloth-cover"
      style={{ background: CLOTH[seed % CLOTH.length] }}
      aria-hidden="true"
    >
      <span className="cover-title">{book.title}</span>
      {book.author && <span className="cover-author">{book.author}</span>}
    </span>
  );
}

const startedText = (book, t) => {
  const percent = progressOf(book);
  return book.lastOpened || percent > 0
    ? t("bookProgress", { percent })
    : t("notStarted");
};
const extentOf = (book, t) =>
  book.pageCount
    ? t(book.pageCount === 1 ? "pageOne" : "pages", { n: book.pageCount })
    : t(book.outline.length === 1 ? "sectionOne" : "sectionsCount", {
        n: book.outline.length,
      });

const SORTS = {
  opened: (a, b) => (b.lastOpened || b.created) - (a.lastOpened || a.created),
  added: (a, b) => b.created - a.created,
  title: (a, b) => a.title.localeCompare(b.title),
  author: (a, b) =>
    (a.author || "￿").localeCompare(b.author || "￿") ||
    a.title.localeCompare(b.title),
  progress: (a, b) => progressOf(b) - progressOf(a),
};

function EmptyLibrary({ t, busy, onChoose }) {
  return (
    <section className="empty-room" aria-labelledby="empty-title">
      <h1 id="empty-title">{t("empty")}</h1>
      <p>{t("emptyBody")}</p>
      <button
        className="drop-well"
        onClick={() => onChoose(true)}
        disabled={busy}
      >
        <strong>{t("chooseBook")}</strong>
        <span>{t("dropHint")}</span>
        <small>{t("formats")}</small>
      </button>
      <button
        className="text-button"
        onClick={() => onChoose(false)}
        disabled={busy}
      >
        {t("sessionOpen")}
      </button>
    </section>
  );
}

export default function Shelf({
  books,
  store,
  t,
  locale,
  busy,
  onOpen,
  onDelete,
  onAdd,
  onChoose,
}) {
  const [query, setQuery] = useState(""),
    [sort, setSort] = useState("opened");
  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return books
      .filter((b) =>
        `${b.title} ${b.author || ""}`.toLocaleLowerCase().includes(q),
      )
      .sort(SORTS[sort]);
  }, [books, query, sort]);
  const recent = useMemo(
    () =>
      books
        .filter((b) => b.lastOpened)
        .sort((a, b) => b.lastOpened - a.lastOpened)[0],
    [books],
  );
  if (!books.length)
    return <EmptyLibrary t={t} busy={busy} onChoose={onChoose} />;
  return (
    <>
      {recent && (
        <section className="continue" aria-labelledby="continue-title">
          <BookCover book={recent} store={store} />
          <div>
            <h2 id="continue-title">{t("continueReading")}</h2>
            <p className="continue-title">{recent.title}</p>
            <p className="muted">
              {[
                recent.author,
                recent.outline[recent.position.chapter]?.title,
                startedText(recent, t),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <progress
              value={progressOf(recent)}
              max="100"
              aria-label={startedText(recent, t)}
            />
            <button className="primary" onClick={() => onOpen(recent.id)}>
              {t("continue")}
              <span className="sr-only"> · {recent.title}</span>
            </button>
          </div>
        </section>
      )}
      <section aria-labelledby="library-title">
        <div className="shelf-heading">
          <h1 id="library-title">{t("library")}</h1>
          {books.length > 1 && (
            <>
              <label className="search-field">
                <Search size={18} aria-hidden="true" />
                <span className="sr-only">{t("filterBooks")}</span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("filterBooks")}
                />
              </label>
              <select
                aria-label={t("sort")}
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="opened">{t("recentOpened")}</option>
                <option value="added">{t("recent")}</option>
                <option value="title">{t("titleSort")}</option>
                <option value="author">{t("authorSort")}</option>
                <option value="progress">{t("progressSort")}</option>
              </select>
            </>
          )}
          {/* One primary action per screen: "Continue" when a book is open. */}
          <button
            className={recent ? "" : "primary"}
            onClick={onAdd}
            disabled={busy}
          >
            <Plus size={18} aria-hidden="true" />
            {t("add")}
          </button>
        </div>
        {!visible.length && (
          <p className="no-results" role="status">
            {t("noBooks", { query: query.trim() })}{" "}
            <button className="text-button" onClick={() => setQuery("")}>
              {t("clearSearch")}
            </button>
          </p>
        )}
        <ul className="shelf-grid" aria-label={t("library")}>
          {visible.map((book) => (
            <li className="shelf-book" key={book.id} data-book={book.title}>
              <button
                className="book-open"
                onClick={() => onOpen(book.id)}
                aria-label={`${t("open")} · ${book.title}`}
              >
                <BookCover book={book} store={store} />
              </button>
              <h2>{book.title}</h2>
              {book.author && <p>{book.author}</p>}
              <p className="muted">
                {startedText(book, t)} · {extentOf(book, t)}
                {!book.keep && ` · ${t("session")}`}
              </p>
              <p
                className="muted"
                title={new Date(book.lastOpened || book.created).toLocaleString(
                  locale,
                )}
              >
                {t(book.lastOpened ? "lastOpened" : "addedOn", {
                  time: relativeTime(book.lastOpened || book.created, locale),
                })}
              </p>
              <button
                className="icon-button book-remove"
                aria-label={`${t("remove")} · ${book.title}`}
                title={t("remove")}
                onClick={() => onDelete(book)}
              >
                <Trash2 size={18} />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
