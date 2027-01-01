import { useMemo, useState } from "react";
import { MoreVertical, Play, Plus, Search } from "lucide-react";
import { progressOf, secondsLeft, timeText } from "../offline/format";
import { FREE_BOOKS, samplesFor } from "./samples";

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

/** "Not started · 5 h 20 min" or "12% read · 4 h 40 min left". */
function statusOf(book, rate, t) {
  const percent = progressOf(book),
    time = timeText(secondsLeft(book) / rate, t);
  if (percent === 100) return t("finishedBook");
  if (percent)
    return `${t("bookProgress", { percent })} · ${t("timeLeft", { time })}`;
  return book.lastOpened
    ? t("timeLeft", { time })
    : `${t("notStarted")} · ${time}`;
}

const SORTS = {
  opened: (a, b) => (b.lastOpened || b.created) - (a.lastOpened || a.created),
  added: (a, b) => b.created - a.created,
  title: (a, b) => a.title.localeCompare(b.title),
  author: (a, b) =>
    (a.author || "￿").localeCompare(b.author || "￿") ||
    a.title.localeCompare(b.title),
  progress: (a, b) => progressOf(b) - progressOf(a),
};

function EmptyLibrary({ t, locale, busy, onChoose, onPaste, onSample }) {
  return (
    <div className="empty-room">
      <section aria-labelledby="empty-title">
        <h1 id="empty-title">{t("empty")}</h1>
        <p>{t("emptyBody")}</p>
        <button
          className="drop-well"
          onClick={() => onChoose(true)}
          disabled={busy}
        >
          <strong>{t("choose")}</strong>
          <span>{t("dropHint")}</span>
          <small>{t("formats")}</small>
        </button>
        <div className="button-row">
          <button className="text-button" onClick={onPaste} disabled={busy}>
            {t("pasteText")}
          </button>
          <button
            className="text-button"
            onClick={() => onChoose(false)}
            disabled={busy}
          >
            {t("sessionOpen")}
          </button>
        </div>
      </section>
      <section className="samples" aria-labelledby="samples-title">
        <h2 id="samples-title">{t("samples")}</h2>
        <ul>
          {samplesFor(locale).map((sample) => (
            <li key={sample.file}>
              <button onClick={() => onSample(sample)} disabled={busy}>
                <img
                  className="cover"
                  src={`/samples/${sample.file}.jpg`}
                  alt=""
                />
                <span>
                  <strong lang={sample.language}>{sample.title}</strong>
                  <span>{sample.author}</span>
                  <small className="muted">
                    {sample.languageName} · {timeText(sample.minutes * 60, t)}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="muted">
          {t("freeBooks")}{" "}
          {FREE_BOOKS.map(([name, url], i) => (
            <span key={url}>
              {i > 0 && " · "}
              <a href={url} target="_blank" rel="noreferrer">
                {name}
              </a>
            </span>
          ))}
        </p>
      </section>
    </div>
  );
}

export default function Shelf({
  books,
  store,
  t,
  locale,
  rate,
  busy,
  onOpen,
  onListen,
  onDetails,
  onAdd,
  onPaste,
  onChoose,
  onSample,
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
    return (
      <EmptyLibrary {...{ t, locale, busy, onChoose, onPaste, onSample }} />
    );
  return (
    <>
      {recent && (
        <section className="continue" aria-labelledby="continue-title">
          <BookCover book={recent} store={store} />
          <div>
            <h2 id="continue-title">{t("continueReading")}</h2>
            <p className="continue-title">{recent.title}</p>
            <p className="muted">
              {recent.outline[recent.position.chapter]?.title}
            </p>
            <progress
              value={progressOf(recent)}
              max="100"
              aria-label={t("bookProgress", { percent: progressOf(recent) })}
            />
            <p className="muted">{statusOf(recent, rate, t)}</p>
            <div className="button-row">
              <button className="primary" onClick={() => onOpen(recent.id)}>
                {t("continue")}
                <span className="sr-only"> · {recent.title}</span>
              </button>
              <button onClick={() => onListen(recent.id)}>
                <Play size={18} aria-hidden="true" />
                {t("listen")}
                <span className="sr-only"> · {recent.title}</span>
              </button>
            </div>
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
              <div className="book-caption">
                <h2>{book.title}</h2>
                <button
                  className="icon-button"
                  aria-label={`${t("bookDetails")} · ${book.title}`}
                  title={t("bookDetails")}
                  onClick={() => onDetails(book)}
                >
                  <MoreVertical size={18} />
                </button>
              </div>
              {book.author && <p className="book-author">{book.author}</p>}
              <p className="muted">
                {statusOf(book, rate, t)}
                {!book.keep && ` · ${t("session")}`}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
