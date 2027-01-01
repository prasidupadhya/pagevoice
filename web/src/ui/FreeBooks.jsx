import { useState } from "react";
import { LANGUAGES } from "../browser/languages";
import { timeText } from "../offline/format";
import { FREE_BOOKS, SAMPLES, firstShelf } from "./samples";

/** The free books that come with the site, one language at a time. */
export default function FreeBooks({ t, locale, busy, onSample }) {
  const [language, setLanguage] = useState(() => firstShelf(locale));
  return (
    <div className="free-books">
      <div
        className="segmented"
        role="radiogroup"
        aria-label={t("bookLanguage")}
      >
        {Object.entries(LANGUAGES).map(([code, name]) => (
          <label key={code} lang={code}>
            <input
              type="radio"
              name="free-books"
              checked={language === code}
              onChange={() => setLanguage(code)}
            />
            {name}
          </label>
        ))}
      </div>
      <ul lang={language}>
        {SAMPLES.filter((sample) => sample.language === language).map(
          (sample) => (
            <li key={sample.file}>
              <button onClick={() => onSample(sample)} disabled={busy}>
                <img
                  className="cover"
                  src={`/samples/${sample.file}.jpg`}
                  alt=""
                />
                <span>
                  <strong>{sample.title}</strong>
                  <span>{sample.author}</span>
                  <small className="muted" lang={locale}>
                    {timeText(sample.minutes * 60, t)}
                  </small>
                </span>
              </button>
            </li>
          ),
        )}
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
    </div>
  );
}
