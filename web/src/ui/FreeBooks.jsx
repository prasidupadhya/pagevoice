import { useEffect, useState } from "react";
import { LANGUAGES } from "../browser/languages";
import { timeText } from "../offline/format";
import { FREE_BOOKS, SAMPLES, firstShelf } from "./samples";
import Segmented from "./Segmented";

const SHELF = Object.keys(LANGUAGES).map((language) => [
  language,
  SAMPLES.filter((sample) => sample.language === language),
]);

/** The free books that come with the site, one language at a time. Each place on
 * the shelf holds its book in every language, so nothing but the book changes. */
export default function FreeBooks({ t, locale, busy, onSample }) {
  const [language, setLanguage] = useState(() => firstShelf(locale)),
    // The covers in the other languages are fetched when there is nothing to do.
    [idle, setIdle] = useState(false);
  useEffect(() => {
    if (navigator.connection?.saveData) return;
    const timer = setTimeout(() => setIdle(true), 1500);
    return () => clearTimeout(timer);
  }, []);
  const books = SHELF.find(([code]) => code === language)[1];
  return (
    <div className="free-books">
      <Segmented
        label={t("bookLanguage")}
        value={language}
        onChange={setLanguage}
        options={Object.entries(LANGUAGES).map(([id, text]) => ({
          id,
          text,
          lang: id,
        }))}
      />
      <ul>
        {books.map((book, place) => (
          <li key={place}>
            <button onClick={() => onSample(book)} disabled={busy}>
              {SHELF.map(([code, { [place]: sample }]) => (
                <span
                  key={code}
                  className="free-book"
                  lang={code}
                  aria-hidden={code !== language}
                >
                  <img
                    className="cover"
                    src={
                      idle || code === language
                        ? `/samples/${sample.file}.jpg`
                        : undefined
                    }
                    alt=""
                  />
                  <span>
                    <strong>{sample.title}</strong>
                    <span>{sample.author}</span>
                    <small className="muted" lang={locale}>
                      {timeText(sample.minutes * 60, t)}
                    </small>
                  </span>
                </span>
              ))}
            </button>
          </li>
        ))}
      </ul>
      <p className="muted">
        {t("freeBooks")}
        <span className="button-row">
          {FREE_BOOKS.map(([name, url]) => (
            <a key={url} href={url} target="_blank" rel="noreferrer">
              {name}
            </a>
          ))}
        </span>
      </p>
    </div>
  );
}
