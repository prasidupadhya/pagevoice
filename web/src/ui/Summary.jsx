import { memo, useEffect, useRef } from "react";
import { LoaderCircle } from "lucide-react";
import { bytes, timeText } from "../offline/format";
import { WRITER_BYTES } from "../offline/useWriter";
import PageTurn from "./PageTurn";
import Segmented from "./Segmented";
import { MEASURES, SPACINGS } from "./prefs";

const SCOPES = { chapter: "thisSection", sofar: "soFar", book: "wholeBook" };
// Letters in a paragraph, about.
const PARAGRAPH = 420;

/** "Summary in 5 minutes": the slider that sets how long it is. */
export function TimeLine({ summary, t }) {
  const { steps, step, minutes, setStep } = summary,
    time = timeText(minutes * 60, t),
    [before, after] = t("summaryIn").split("{time}");
  // Nothing to sum up. Its place stays, so that the player does not jump.
  if (!minutes) return <div className="time-line writer-line" />;
  return (
    <label className="time-line">
      <span>
        {before}
        <strong>{time}</strong>
        {after}
      </span>
      <input
        type="range"
        min="0"
        max={Math.max(1, steps.length - 1)}
        value={step}
        disabled={steps.length < 2}
        aria-valuetext={time}
        style={{ "--at": `${(100 * step) / Math.max(1, steps.length - 1)}%` }}
        onChange={(e) => setStep(Number(e.target.value))}
      />
    </label>
  );
}

/** What the writer is doing, or how long its summary takes to hear. */
export function WriterLine({ writer, seconds, t }) {
  const { at, loading } = writer,
    [before, after] = t("summaryIn").split("{time}");
  return (
    <div className="time-line writer-line" role="status">
      {at ? (
        <>
          <span>
            {t("writerWriting", { n: at.done + 1, total: at.total })}
            {at.left > 60 &&
              ` · ${t("timeLeft", { time: timeText(at.left, t) })}`}
          </span>
          <progress value={at.done + 0.5} max={at.total} />
        </>
      ) : loading || !seconds ? null : (
        <span>
          {before}
          <strong>{timeText(seconds, t)}</strong>
          {after}
        </span>
      )}
    </div>
  );
}

/** Offers the download of the model, once. */
function WriterOffer({ writer, t }) {
  const { loading, error, fetch, pause } = writer,
    size = bytes(WRITER_BYTES),
    percent =
      loading &&
      Math.floor((100 * loading.loaded) / Math.max(1, loading.total));
  return (
    <div className="writer-offer">
      <p>{t("writerOffer")}</p>
      {loading ? (
        <>
          <p className="writer-progress">
            <span role="status">{t("writerLoading", { percent })}</span>
            <button className="small" onClick={pause}>
              {t("cancel")}
            </button>
          </p>
          <progress value={loading.loaded} max={loading.total} />
        </>
      ) : (
        <button className="primary" onClick={fetch}>
          {t("writerFetch", { size })}
        </button>
      )}
      {error && (
        <p className="danger" role="alert">
          {t(error)}
        </p>
      )}
    </div>
  );
}

function Written({ book, scope, written, writer, spoken, t, actions }) {
  const { at, ready, error } = writer;
  if (ready === false) return <WriterOffer writer={writer} t={t} />;
  return (
    <div className="summary-text" lang={book.language} dir="auto">
      {written.map(({ chapter, title, parts }, i) => [
        scope !== "chapter" && <h2 key={chapter}>{title}</h2>,
        ...parts.map(({ sentence, sentences }) => (
          <p key={`${chapter}:${sentence}`} className="is-new">
            <a
              href={`#book=${book.id}`}
              title={t("showSource")}
              onClick={(e) => {
                e.preventDefault();
                actions.current.show(chapter, sentence);
              }}
            >
              {sentences.map(({ text, n }) => [
                <span
                  key={n}
                  className={spoken === `${i}:${n}` ? "lit" : undefined}
                >
                  {text}
                </span>,
                " ",
              ])}
            </a>
          </p>
        )),
      ])}
      {at && (
        <p className="summary-wait">
          <LoaderCircle className="spin" size={22} aria-hidden="true" />
        </p>
      )}
      {error && (
        <p className="danger" role="alert" lang={undefined}>
          {t(error)}
        </p>
      )}
    </div>
  );
}

/** The chosen sentences as text: under the title of their section, and with a new
 * paragraph where one has become long. */
function paragraphsIn(rows) {
  const paragraphs = [];
  let length = 0;
  for (const s of rows) {
    const last = paragraphs.at(-1);
    if (last?.chapter === s.chapter && length < PARAGRAPH) {
      last.rows.push(s);
      length += s.seconds * 15;
    } else {
      paragraphs.push({
        chapter: s.chapter,
        heads: last?.chapter !== s.chapter,
        rows: [s],
      });
      length = s.seconds * 15;
    }
  }
  return paragraphs;
}

function Summary({
  book,
  chapter,
  summary,
  prefs,
  spoken,
  t,
  actions,
  writer,
  written,
}) {
  const inNewWords = writer.can && prefs.summary === "written",
    { scope, scopes, setScope, ready, rows, topics } = summary,
    text = useRef(null),
    // What a longer summary adds fades in between what was there.
    before = useRef(new Set()),
    known = before.current;
  useEffect(() => {
    before.current = new Set(rows.map((s) => s.id));
  }, [rows]);
  useEffect(() => {
    text.current
      ?.querySelector(".lit")
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [spoken]);
  return (
    <div
      className="summary"
      data-font={prefs.font}
      style={{
        "--measure": MEASURES[prefs.width],
        "--reading-size": `${prefs.textSize}px`,
        "--spacing": SPACINGS[prefs.spacing],
      }}
    >
      <article
        ref={text}
        key={`${scope} ${chapter} ${inNewWords}`}
        aria-busy={!ready}
      >
        <Segmented
          label={t("summaryOf")}
          value={scope}
          onChange={setScope}
          options={scopes.map((id) => ({ id, text: t(SCOPES[id]) }))}
        />
        {writer.can && (
          <Segmented
            label={t("summaryStyle")}
            value={prefs.summary}
            onChange={(style) => actions.current.style(style)}
            options={[
              { id: "picked", text: t("inBookWords") },
              { id: "written", text: t("inNewWords") },
            ]}
          />
        )}
        {inNewWords && (
          <Written {...{ book, scope, written, writer, spoken, t, actions }} />
        )}
        {!inNewWords && !ready && (
          <p className="summary-wait">
            <LoaderCircle className="spin" size={22} aria-hidden="true" />
            <span className="sr-only">{t("summaryMaking")}</span>
          </p>
        )}
        {!inNewWords && ready && !rows.length && (
          <p className="muted">{t("summaryNotNeeded")}</p>
        )}
        {!inNewWords && rows.length > 0 && (
          <div className="summary-text" lang={book.language} dir="auto">
            <p className="summary-topics" lang={prefs.locale}>
              {t("mostlyAbout")}{" "}
              <strong lang={book.language}>{topics.join(", ")}</strong>
            </p>
            {paragraphsIn(rows).map(({ chapter: c, heads, rows }) => [
              heads && scope !== "chapter" && (
                <h2 key={c}>{book.chapters[c].title}</h2>
              ),
              <p key={rows[0].id}>
                {rows.map((s) => [
                  <a
                    key={s.id}
                    href={`#book=${book.id}`}
                    className={known.has(s.id) ? undefined : "is-new"}
                    title={t("showSource")}
                    aria-current={spoken === s.id ? "true" : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      actions.current.show(s.chapter, s.sentence);
                    }}
                  >
                    <span className={spoken === s.id ? "lit" : undefined}>
                      {book.chapters[c].sentences[s.sentence].trim()}
                    </span>
                  </a>,
                  " ",
                ])}
              </p>,
            ])}
          </div>
        )}
        <footer>
          {inNewWords && writer.ready && (
            <p className="fine-print">
              {t("writerNote")}{" "}
              <button className="text-button" onClick={writer.remove}>
                {t("writerRemove", { size: bytes(WRITER_BYTES) })}
              </button>
            </p>
          )}
          {!inNewWords && rows.length > 0 && (
            <p className="fine-print">{t("summaryNote")}</p>
          )}
          {scope === "chapter" && (
            <PageTurn
              book={book}
              chapter={chapter}
              t={t}
              onShow={(c) => actions.current.chapter(c)}
            />
          )}
        </footer>
      </article>
    </div>
  );
}

/** The voice moves on several times a second; the text only changes with these. */
export default memo(
  Summary,
  (a, b) =>
    a.book.chapters === b.book.chapters &&
    ["chapter", "prefs", "spoken", "written"].every(
      (key) => a[key] === b[key],
    ) &&
    ["can", "ready", "loading", "at", "error"].every(
      (key) => a.writer[key] === b.writer[key],
    ) &&
    ["rows", "ready", "scope"].every(
      (key) => a.summary[key] === b.summary[key],
    ),
);
