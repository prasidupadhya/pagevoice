import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Copy,
  LoaderCircle,
  PenLine,
  Play,
  Search,
} from "lucide-react";
import Modal from "./Modal";
import { highlightWords } from "./find";
import { applySectionReview } from "../browser/analysis";

const LIMIT = 40;

function BookSearch({ book, api, t, onShow, onListen, toast }) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [hits, setHits] = useState([]),
    [searching, setSearching] = useState(false);
  const worker = useRef(null),
    sequence = useRef(0);
  useEffect(() => {
    worker.current = new Worker(
      new URL("../offline/search.worker.js", import.meta.url),
      { type: "module" },
    );
    worker.current.onmessage = ({ data }) => {
      if (data.id !== sequence.current) return;
      setHits(data.hits);
      setSearching(false);
    };
    return () => worker.current.terminate();
  }, []);
  useEffect(() => {
    // The worker only needs the text; it builds its own keyword index.
    worker.current.postMessage({
      book: { language: book.language, chapters: book.chapters },
    });
  }, [book.chapters, book.language]);
  useEffect(() => {
    const id = ++sequence.current;
    setSearching(!!query.trim());
    const timer = setTimeout(
      () => worker.current.postMessage({ id, query, chapter: filter }),
      180,
    );
    return () => clearTimeout(timer);
  }, [query, filter]);
  const copy = async (hit) => {
    try {
      await navigator.clipboard.writeText(
        `${book.title} · ${hit.citation} · ${book.chapters[hit.chapter].source}\n${hit.text}`,
      );
      toast(t("copied"));
    } catch {
      api.setError("clipboardFailed");
    }
  };
  return (
    <section>
      <h1>{t("search")}</h1>
      <p className="muted">{t("searchNotice")}</p>
      <div className="search-row">
        <label className="search-field">
          <Search size={18} aria-hidden="true" />
          <span className="sr-only">{t("query")}</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            maxLength={500}
          />
        </label>
        <select
          aria-label={t("chapter")}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">{t("allChapters")}</option>
          {book.chapters.map((ch, i) => (
            <option key={i} value={i}>
              {ch.title}
            </option>
          ))}
        </select>
      </div>
      <div
        className="search-hits"
        aria-label={t("searchResults")}
        aria-live="polite"
        aria-busy={searching}
      >
        {query.trim() && (
          <p className="muted search-status">
            {searching && (
              <LoaderCircle className="spin" size={16} aria-hidden="true" />
            )}
            {searching
              ? t("searching")
              : hits.length
                ? t(hits.length === 1 ? "resultOne" : "results", {
                    n: hits.length > LIMIT ? `${LIMIT}+` : hits.length,
                  })
                : t("noEvidence")}
          </p>
        )}
        {hits.slice(0, LIMIT).map((hit) => (
          <article key={hit.citation}>
            <p className="muted">
              {hit.title}
              {hit.match === "partial" && ` · ${t("partial")}`}
            </p>
            <blockquote>
              {highlightWords(hit.text, hit.matchedTerms).map((part, i) =>
                part.match ? <mark key={i}>{part.text}</mark> : part.text,
              )}
            </blockquote>
            <div className="button-row">
              <button
                className="small"
                onClick={() => onShow(hit.chapter, hit.sentence)}
              >
                <BookOpen size={16} aria-hidden="true" />
                {t("showSource")}
              </button>
              <button
                className="small"
                onClick={() => onListen(hit.chapter, hit.sentence)}
              >
                <Play size={16} aria-hidden="true" />
                {t("listenHere")}
              </button>
              <button className="small ghost" onClick={() => copy(hit)}>
                <Copy size={16} aria-hidden="true" />
                {t("copyCitation")}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function SectionEditor({ book, index, api, t, run, onClose, onShow, toast }) {
  const section = book.analysis.sections[index],
    [title, setTitle] = useState(section.title),
    [kind, setKind] = useState(section.kind);
  return (
    <Modal title={t("manual")} closeLabel={t("close")} onClose={onClose}>
      <label>
        {t("title")}
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        {t("sectionKind")}
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          {["chapter", "front_matter", "back_matter", "unclassified"].map(
            (k) => (
              <option key={k} value={k}>
                {t(k === "chapter" ? "chapterKind" : k)}
              </option>
            ),
          )}
        </select>
      </label>
      <p className="muted excerpt">{section.excerpt}</p>
      <div className="button-row modal-actions">
        <button
          onClick={() =>
            run(async () => {
              await api.update(book.id, {
                startChapter: index,
                position: { chapter: index, sentence: 0 },
              });
              onClose();
              onShow(index);
            })
          }
        >
          {t("setStart")}
        </button>
        <button
          className="primary"
          onClick={() =>
            run(async () => {
              const { chapters, analysis } = applySectionReview(book, index, {
                title,
                kind,
              });
              await api.update(book.id, { chapters, analysis });
              onClose();
              toast(t("sectionSaved"));
            })
          }
        >
          {t("save")}
        </button>
      </div>
    </Modal>
  );
}

export default function Explore(props) {
  const { book, t } = props,
    [editing, setEditing] = useState(null);
  return (
    <>
      <BookSearch {...props} />
      <section>
        <h2>{t("structure")}</h2>
        <p className="muted">{t("structureHelp")}</p>
        <details>
          <summary>
            {t("reviewSections", {
              n: book.analysis.sections.length,
              review: book.analysis.reviewCount,
            })}
          </summary>
          <ul className="rows">
            {book.analysis.sections.map((s) => (
              <li key={s.index}>
                <span>
                  {s.title}
                  <small>
                    {t(s.kind === "chapter" ? "chapterType" : s.kind)} ·{" "}
                    {t(s.confidence)} · {t(s.reason)}
                  </small>
                  {s.flags.map((flag) => (
                    <small className="warning" key={flag}>
                      {t(flag)}
                    </small>
                  ))}
                </span>
                <button
                  className="icon-button"
                  onClick={() => setEditing(s.index)}
                  aria-label={`${t("editSection")} · ${s.title}`}
                  title={t("editSection")}
                >
                  <PenLine size={18} />
                </button>
              </li>
            ))}
          </ul>
          {book.warnings?.map((w, i) => (
            <small className="warning" key={i}>
              {t("warnings")} · {w.page ? `${w.page}: ` : ""}
              {t(w.text)}
            </small>
          ))}
        </details>
      </section>
      {editing !== null && (
        <SectionEditor
          {...props}
          index={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
