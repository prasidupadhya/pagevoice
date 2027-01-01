import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  History,
  List,
  Search,
  X,
  Keyboard,
  Maximize2,
  Minimize2,
  Undo2,
} from "lucide-react";
import Modal from "./Modal";
import Page from "./Page";
import Contents from "./Contents";
import SearchPanel from "./SearchPanel";
import VoicePanel from "./VoicePanel";
import PlayerBar from "./PlayerBar";
import Summary, { TimeLine, WriterLine } from "./Summary";
import { secondsIn, spokenSections, writtenIn } from "../browser/written";
import { useSummary } from "./useSummary";
import { fold, findMatches, MIN_QUERY } from "./find";
import { STRUCTURE } from "../browser/paragraphs";
import { textId } from "../offline/useReader";
import { useWriter } from "../offline/useWriter";
import { voicesFor } from "../offline/voices";
import {
  errorCode,
  progressOf,
  sectionSeconds,
  timeText,
} from "../offline/format";
import { slideMark } from "./motion";
import { RATES } from "./prefs";
import en from "../locales/en";

const IDLE = { status: "idle" };
// After this long, someone may not know any more what they have read.
const LONG_AWAY = 3 * 24 * 3600 * 1000;
// Where the bars lie over the text, and leave while the reader scrolls on.
const SMALL = "(max-width: 819px), (max-width: 1099px) and (max-height: 520px)";
const TABS = ["read", "summary", "search", "voice"];
const SHORTCUTS = [
  [["Space"], "shortcutPlay"],
  [["←", "→"], "shortcutSentence"],
  [["Shift ←", "Shift →"], "shortcutSection"],
  [["<", ">"], "shortcutSpeed"],
  [["B"], "shortcutBookmark"],
  [["Tab", "↑", "↓"], "shortcutTools"],
  [["/", "Ctrl F"], "shortcutFind"],
  [["Enter", "Shift Enter"], "shortcutFindStep"],
  [["F"], "shortcutFocus"],
  [["Esc"], "shortcutEscape"],
  [["?"], "shortcutHelp"],
];

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query),
      change = () => setMatches(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, [query]);
  return matches;
}

/** Whether the reader is on the way down the page. The way up, or a jump to
 * another place, brings the bars back. */
function useScrollingOn(small, ...places) {
  const [on, setOn] = useState(false),
    last = useRef({ top: 0, from: 0 });
  useEffect(() => {
    setOn(false);
    last.current.from = performance.now() + 600;
  }, places);
  const onScroll = ({ target }) => {
    const { scrollTop: top, scrollHeight, clientHeight } = target,
      moved = top - last.current.top;
    if (Math.abs(moved) < 12) return;
    last.current.top = top;
    if (performance.now() < last.current.from) return;
    setOn(moved > 0 && top > 60 && top + clientHeight < scrollHeight - 60);
  };
  return [on && small, small ? onScroll : undefined];
}

function FindBar({ t, query, setQuery, count, index, onStep, onClose, field }) {
  return (
    <div className="find-bar" role="search">
      <label className="search-field">
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">{t("find")}</span>
        <input
          ref={field}
          type="search"
          value={query}
          placeholder={t("findPlaceholder")}
          maxLength={200}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (!["Enter", "Escape"].includes(e.key)) return;
            e.preventDefault();
            if (e.key === "Escape") onClose();
            else onStep(e.shiftKey ? -1 : 1);
          }}
        />
      </label>
      <span className="find-count" role="status">
        {count === null
          ? ""
          : count
            ? t("findCount", {
                current: index + 1,
                total: count >= 5000 ? "5000+" : count,
              })
            : t("findNone")}
      </span>
      {[
        ["findPrevious", ChevronUp, () => onStep(-1), !count],
        ["findNext", ChevronDown, () => onStep(1), !count],
        ["closeFind", X, onClose, false],
      ].map(([label, Icon, run, disabled]) => (
        <button
          key={label}
          className="icon-button"
          aria-label={t(label)}
          disabled={disabled}
          onClick={run}
        >
          <Icon size={20} />
        </button>
      ))}
    </div>
  );
}

function SentenceEditor({ book, row, api, t, run, busy, onClose, toast }) {
  const id = `${row.chapter}:${row.sentence}`,
    [text, setText] = useState(
      book.chapters[row.chapter].sentences[row.sentence],
    ),
    [speaker, setSpeaker] = useState(book.characters?.speakers[id] || "");
  const save = () =>
    api.edit(book.id, row.chapter, row.sentence, text, speaker);
  return (
    <Modal title={t("editSentence")} closeLabel={t("close")} onClose={onClose}>
      <p className="muted">
        {t("editHelp")} {t("splitHelp")}
      </p>
      <label>
        {t("editText")}
        <textarea
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={8000}
        />
      </label>
      <label>
        {t("speaker")}
        <select value={speaker} onChange={(e) => setSpeaker(e.target.value)}>
          <option value="">{t("narrator")}</option>
          {book.characters?.characters.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {/* The page's own message is behind this dialog. */}
      {api.error && (
        <p className="danger" role="alert">
          {t(en[api.error] ? api.error : "unexpectedError")}
        </p>
      )}
      <div className="button-row modal-actions">
        <button
          disabled={busy || !text.trim()}
          onClick={() =>
            run(async () => {
              await save();
              await api.regenerate(book.id, row.chapter, row.sentence);
              onClose();
            })
          }
        >
          {t("regenerate")}
        </button>
        <button
          className="primary"
          disabled={busy || !text.trim()}
          onClick={() =>
            run(async () => {
              await save();
              onClose();
              toast(t("sentenceSaved"));
            })
          }
        >
          {t("save")}
        </button>
      </div>
    </Modal>
  );
}

export default function Reader({
  book,
  api,
  t,
  prefs,
  setPref,
  focus,
  setFocus,
  display,
  away,
  onBack,
  toast,
}) {
  const [chapter, setChapter] = useState(book.position.chapter),
    [target, setTarget] = useState({ ...book.position, align: "start" }),
    [tab, setTab] = useState("read"),
    [drawer, setDrawer] = useState(false),
    [help, setHelp] = useState(false),
    [editing, setEditing] = useState(null),
    [busy, setBusy] = useState(false),
    [findOpen, setFindOpen] = useState(false),
    [findQuery, setFindQuery] = useState(""),
    [findIndex, setFindIndex] = useState(0),
    [origin, setOrigin] = useState(null);
  const findField = useRef(null),
    tabs = useRef({}),
    root = useRef(null);
  const narrow = useMediaQuery("(max-width: 1099px)"),
    compact = narrow || focus;
  // A summary in new words is read aloud as a text of its own.
  const ids = [book.id, textId(book)],
    playsText = api.playback.bookId === ids[1],
    playback = ids.includes(api.playback.bookId)
      ? { ...api.playback, summary: api.playback.summary || playsText }
      : IDLE,
    preparation = ids.includes(api.preparation.bookId) ? api.preparation : IDLE,
    // The summary is read aloud without moving the place in the book.
    position = (!playback.summary && playback.row) || book.position,
    listening = ["playing", "starting", "buffering"].includes(playback.status);
  // Listening time: of each section, and from here to the end of the book.
  const seconds = useMemo(
      () => book.chapters.map(sectionSeconds),
      [book.chapters],
    ),
    sectionLeft = sectionSeconds({
      sentences: book.chapters[position.chapter].sentences.slice(
        position.sentence,
      ),
    }),
    bookLeft = seconds.reduce(
      (n, length, i) =>
        i > position.chapter &&
        book.analysis.sections[i]?.kind !== "back_matter"
          ? n + length
          : n,
      sectionLeft,
    );
  const summary = useSummary({
      book,
      chapter,
      rate: prefs.rate,
      open: tab === "summary",
    }),
    summaryActions = useRef({}),
    [recap, setRecap] = useState(
      () => away > LONG_AWAY && summary.scopes.includes("sofar"),
    ),
    spoken = playback.summary ? playback.row : undefined,
    until = summary.scope === "sofar" ? book.position : undefined,
    sections = useMemo(
      () =>
        summary.scope === "chapter"
          ? [chapter]
          : [...book.chapters.keys()].filter(
              (c) =>
                !["front_matter", "back_matter"].includes(
                  book.analysis.sections[c]?.kind,
                ) && !(c > until?.chapter),
            ),
      [summary.scope, chapter, until?.chapter, book.chapters],
    ),
    writer = useWriter({
      book,
      api,
      sections,
      on: tab === "summary" && prefs.summary === "written",
    }),
    inNewWords = tab === "summary" && writer.can && prefs.summary === "written",
    written = useMemo(
      () => writtenIn(book, sections, until),
      [book.written, sections, until?.sentence],
    ),
    summaryLeft =
      inNewWords || playsText
        ? secondsIn(written) / prefs.rate
        : summary.rows
            .filter(
              (s) =>
                !spoken ||
                s.chapter > spoken.chapter ||
                (s.chapter === spoken.chapter && s.sentence >= spoken.sentence),
            )
            .reduce((n, s) => n + s.seconds, 0) / prefs.rate;
  // Only voices in the book's language are offered for it.
  const voices = voicesFor(api.voices, book.language);

  const foldedBook = useMemo(
    () => (findOpen ? book.chapters.map((ch) => ch.sentences.map(fold)) : []),
    [book.chapters, findOpen],
  );
  const deferredFind = useDeferredValue(findQuery),
    finding = findOpen && deferredFind.trim().length >= MIN_QUERY;
  const matches = useMemo(
    () => findMatches(foldedBook, deferredFind),
    [foldedBook, deferredFind],
  );

  const run = async (fn) => {
    setBusy(true);
    api.setError(null);
    try {
      await fn();
    } catch (e) {
      if (e.message !== "cancelled") api.setError(errorCode(e));
    } finally {
      setBusy(false);
    }
  };
  const show = (ch, sentence = 0, align = sentence ? "center" : "start") => {
    setChapter(ch);
    setTarget({ chapter: ch, sentence, align });
    setTab("read");
    setDrawer(false);
  };
  /** Offers the way back before the reader goes far. `moved` is true when the
   * reading position goes along, and false for a look at another page. */
  const leave = (ch, sentence, moved) => {
    const far =
      ch !== position.chapter || Math.abs(sentence - position.sentence) > 15;
    if (far && !origin) setOrigin({ ...position, moved });
  };
  const jump = (ch, sentence = 0, align) => {
    leave(ch, sentence, false);
    show(ch, sentence, align);
  };
  // After a sleep timer, back to where the listener was surely awake.
  const { awakeAt } = book,
    wayBack = origin || (awakeAt && { ...awakeAt, moved: true }),
    forget = () => {
      setOrigin(null);
      if (awakeAt) api.update(book.id, { awakeAt: null }).catch(() => {});
    };
  const goBack = () => {
    forget();
    // The voice has gone on reading where it was.
    if (listening && !wayBack.moved)
      show(position.chapter, position.sentence, "center");
    else seek(wayBack.chapter, wayBack.sentence);
  };
  const listen = (ch, s) =>
    api.listen(book.id, ch, s).catch((e) => api.setError(errorCode(e)));
  const savePosition = (ch, sentence) => {
    const saved = api.refs.current.store.get(book.id)?.position;
    if (saved?.chapter !== ch || saved.sentence !== sentence)
      api
        .update(book.id, { position: { chapter: ch, sentence } })
        .catch(() => {});
  };
  const onRead = useCallback(
    (ch, sentence) => {
      if (!listening) savePosition(ch, sentence);
    },
    [book.id, listening],
  );
  const seek = (ch, sentence) => {
    show(ch, sentence);
    if (listening) listen(ch, sentence);
    else {
      // Play continues from the new place, not from the paused sentence.
      if (playback.status !== "idle") api.stopPlayback();
      savePosition(ch, sentence);
    }
  };
  const showSummary = (ch) => {
    setChapter(ch);
    summary.setScope("chapter");
    setTab("summary");
    setDrawer(false);
  };
  summaryActions.current = {
    show: jump,
    chapter: showSummary,
    style: (style) => setPref("summary", style),
  };
  /** Plays what is open: the book, or the summary. */
  const toggle = () => {
    if (inNewWords || (playsText && listening))
      api
        .toggleText(book, spokenSections(written))
        .catch((e) => api.setError(errorCode(e)));
    else api.togglePlayback(book, tab === "summary" && summary);
  };
  const openTab = (id) => {
    if (id === "read" && tab !== "read")
      show(position.chapter, position.sentence, "start");
    else setTab(id);
  };
  const openFind = () => {
    setTab("read");
    setFindOpen(true);
    setTimeout(() => findField.current?.select(), 30);
  };
  const closeFind = () => {
    setFindOpen(false);
    setFindQuery("");
  };
  const stepFind = (delta) => {
    if (!matches.length) return;
    const next = (findIndex + delta + matches.length) % matches.length;
    setFindIndex(next);
    jump(matches[next].chapter, matches[next].sentence, "center");
  };
  // Jump to the first match at or after the current section as the query changes.
  useEffect(() => {
    if (!matches.length) return;
    const first = Math.max(
      0,
      matches.findIndex((m) => m.chapter >= chapter),
    );
    setFindIndex(first);
    jump(matches[first].chapter, matches[first].sentence, "center");
  }, [matches]);
  const marked = useRef(null);
  useLayoutEffect(() => {
    slideMark(marked.current, tabs.current[tab], "::after");
    marked.current = tabs.current[tab];
  }, [tab]);
  useEffect(() => {
    if (!recap) return;
    const timer = setTimeout(() => setRecap(false), 60000);
    return () => clearTimeout(timer);
  }, [recap]);
  useEffect(() => {
    // The one after a sleep timer waits until listening goes on.
    if (!origin && !(awakeAt && listening)) return;
    const timer = setTimeout(forget, 60000);
    return () => clearTimeout(timer);
  }, [origin, awakeAt, listening]);
  // Get the first sentences ready while the reader looks at the page.
  useEffect(() => {
    api
      .warm(book.id)
      .catch((e) => console.warn("Not prepared ahead:", e.message));
  }, [book.id, book.settings.voice]);
  useEffect(() => {
    if (!compact) setDrawer(false);
  }, [compact]);
  useEffect(() => {
    if (focus) setTab("read");
  }, [focus]);
  // A summary that is being read aloud follows the slider. Another one
  // ends it.
  const summaryOf = `${summary.scope} ${summary.scope === "chapter" && chapter}`,
    playedSummary = useRef(summaryOf);
  useEffect(() => {
    if (!playback.summary || !summary.ready) return;
    if (playedSummary.current === summaryOf)
      api.refs.current.player.resize(summary.only);
    else if (tab === "summary") api.stopPlayback();
  }, [summary.only]);
  // More is written while the beginning is read aloud.
  useEffect(() => {
    if (!playsText) return;
    if (playedSummary.current === summaryOf && inNewWords)
      api.update(ids[1], { chapters: spokenSections(written) }).catch(() => {});
    else if (tab === "summary") api.stopPlayback();
  }, [written, inNewWords]);
  useEffect(() => {
    if (playback.summary) playedSummary.current = summaryOf;
  }, [playback.summary]);
  const [scrollingOn, onScroll] = useScrollingOn(
    useMediaQuery(SMALL),
    target,
    tab,
    findOpen,
  );
  // On a small screen the page lies under the bars and keeps clear of them.
  useLayoutEffect(() => {
    const bars = [".reader-bar", ".player"].map((name) =>
        root.current.querySelector(name),
      ),
      measure = () =>
        bars.forEach((bar) =>
          root.current?.style.setProperty(
            `--${bar.classList[0]}`,
            `${bar.offsetHeight}px`,
          ),
        ),
      observer = new ResizeObserver(measure);
    measure();
    bars.forEach((bar) => observer.observe(bar, { box: "border-box" }));
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const key = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        if (document.querySelector("dialog[open]")) return;
        e.preventDefault();
        openFind();
        return;
      }
      if (e.key === "F3" && findOpen) {
        e.preventDefault();
        stepFind(e.shiftKey ? -1 : 1);
        return;
      }
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.target.closest(
          "input,select,textarea,[contenteditable],dialog,.popover",
        ) ||
        // A focused button keeps Space and Enter for itself; other shortcuts
        // still work after clicking one.
        (e.target.closest("button,a[href],[role=tab]") &&
          [" ", "Enter"].includes(e.key))
      )
        return;
      const press = {
        " ": toggle,
        "/": openFind,
        "?": () => setHelp(true),
        f: () => setFocus(!focus),
        j: () => stepSentence(-1),
        k: () => stepSentence(1),
        ArrowLeft: () => (e.shiftKey ? stepSection(-1) : stepSentence(-1)),
        ArrowRight: () => (e.shiftKey ? stepSection(1) : stepSentence(1)),
        "<": () => stepRate(-1),
        ">": () => stepRate(1),
        b: () => bookmark(position.chapter, position.sentence),
        Escape: () => (findOpen ? closeFind() : focus && setFocus(false)),
      }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!press) return;
      e.preventDefault();
      press();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const setRate = (rate) => {
    api.refs.current.player.setRate(rate);
    setPref("rate", rate);
  };
  const stepRate = (delta) => {
    const rate = RATES[RATES.indexOf(prefs.rate) + delta];
    if (!rate) return;
    setRate(rate);
    toast(t("speedNow", { rate }));
  };
  const stepSentence = (delta) => {
    if (playback.row) api.refs.current.player.next(delta);
  };
  const stepSection = (delta) => {
    if (book.chapters[chapter + delta]) seek(chapter + delta, 0);
  };
  const bookmark = async (ch, s) => {
    const id = `${ch}:${s}`,
      marks = book.bookmarks || [],
      saved = marks.includes(id);
    await api.update(book.id, {
      bookmarks: saved ? marks.filter((v) => v !== id) : [...marks, id],
    });
    toast(t(saved ? "bookmarkRemoved" : "bookmarkSaved"));
  };
  const tabKey = (e, index) => {
    const next = {
      ArrowRight: (index + 1) % TABS.length,
      ArrowLeft: (index + TABS.length - 1) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    openTab(TABS[next]);
    tabs.current[TABS[next]]?.focus();
  };
  const panel = {
    role: "tabpanel",
    id: `panel-${tab}`,
    "aria-labelledby": `tab-${tab}`,
  };
  const shared = { book, api, t, run, busy, toast, onShow: jump };
  return (
    <main
      ref={root}
      className={`reader ${focus ? "is-focus" : ""} ${scrollingOn ? "is-reading" : ""}`}
      data-listening={listening || undefined}
    >
      <header className="reader-bar">
        <button
          className="icon-button"
          onClick={onBack}
          aria-label={t("back")}
          title={t("back")}
        >
          <ArrowLeft size={20} />
        </button>
        <div className="reader-title">
          <strong>{book.title}</strong>
          <span>
            <span className="reader-section">
              {t("sectionOf", {
                current: chapter + 1,
                total: book.chapters.length,
              })}
              {" · "}
            </span>
            {t("bookProgress", { percent: progressOf({ ...book, position }) })}
            {" · "}
            {t("timeLeft", { time: timeText(bookLeft / prefs.rate, t) })}
          </span>
        </div>
        <div className="reader-tabs" role="tablist" aria-label={book.title}>
          {TABS.map((id, index) => (
            <button
              key={id}
              ref={(el) => (tabs.current[id] = el)}
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={tab === id ? `panel-${id}` : undefined}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => openTab(id)}
              onKeyDown={(e) => tabKey(e, index)}
            >
              {t(id)}
            </button>
          ))}
        </div>
        <div className="reader-actions">
          {compact && (
            <button
              className="icon-button"
              onClick={() => setDrawer(true)}
              aria-label={t("chapters")}
              aria-expanded={drawer}
              title={t("chapters")}
            >
              <List size={20} />
            </button>
          )}
          <button
            className="icon-button"
            onClick={() => (findOpen ? closeFind() : openFind())}
            aria-label={t("find")}
            aria-pressed={findOpen}
            title={`${t("find")} (/)`}
          >
            <Search size={20} />
          </button>
          {display}
          <button
            className="icon-button wide-only"
            onClick={() => setHelp(true)}
            aria-label={t("shortcuts")}
            title={`${t("shortcuts")} (?)`}
          >
            <Keyboard size={20} />
          </button>
          <button
            className="icon-button focus-button"
            onClick={() => setFocus(!focus)}
            aria-label={t(focus ? "exitFocus" : "focusMode")}
            aria-pressed={focus}
            title={`${t(focus ? "exitFocus" : "focusMode")} (F)`}
          >
            {focus ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
          </button>
        </div>
      </header>
      <Contents
        book={book}
        chapter={chapter}
        seconds={seconds}
        rate={prefs.rate}
        drawer={compact}
        open={drawer}
        t={t}
        onClose={() => setDrawer(false)}
        onShow={(ch, s) =>
          tab === "summary" && s === undefined ? showSummary(ch) : jump(ch, s)
        }
      />
      {tab === "read" ? (
        <div className="read-panel" {...panel} onScrollCapture={onScroll}>
          {findOpen && (
            <FindBar
              t={t}
              field={findField}
              query={findQuery}
              setQuery={setFindQuery}
              count={finding ? matches.length : null}
              index={findIndex}
              onStep={stepFind}
              onClose={closeFind}
            />
          )}
          {book.structure !== STRUCTURE && book.sourceFile && (
            <div className="reread" role="status">
              <p>{t("rereadNote")}</p>
              <button
                className="small"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.reread(book.id);
                    const now = api.refs.current.store.get(book.id).position;
                    show(now.chapter, now.sentence, "start");
                  })
                }
              >
                {t("reread")}
              </button>
              <button
                className="icon-button small"
                aria-label={t("dismiss")}
                onClick={() =>
                  run(() => api.update(book.id, { structure: STRUCTURE }))
                }
              >
                <X size={18} />
              </button>
            </div>
          )}
          <Page
            book={book}
            chapter={chapter}
            target={target}
            playback={playback.summary ? IDLE : playback}
            prefs={prefs}
            t={t}
            query={finding ? deferredFind : ""}
            match={finding ? matches[findIndex] : null}
            onListen={listen}
            onBookmark={bookmark}
            onEdit={(ch, sentence) => setEditing({ chapter: ch, sentence })}
            onSection={setChapter}
            onRead={onRead}
          />
          {recap && !wayBack && (
            <div className="way-back">
              <button
                onClick={() => {
                  setRecap(false);
                  summary.setScope("sofar");
                  setTab("summary");
                }}
              >
                <History size={16} aria-hidden="true" />
                <span>{t("recap")}</span>
              </button>
              <button
                className="icon-button"
                aria-label={t("dismiss")}
                onClick={() => setRecap(false)}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {wayBack && (
            <div className="way-back">
              <button onClick={goBack}>
                <Undo2 size={16} aria-hidden="true" />
                <span>
                  {origin
                    ? t("backTo", {
                        title: book.chapters[origin.chapter].title,
                      })
                    : t("backToAwake")}
                </span>
              </button>
              <button
                className="icon-button"
                aria-label={t("dismiss")}
                onClick={forget}
              >
                <X size={16} />
              </button>
            </div>
          )}
        </div>
      ) : tab === "summary" ? (
        <div className="read-panel" {...panel} onScrollCapture={onScroll}>
          <Summary
            book={book}
            chapter={chapter}
            summary={summary}
            prefs={prefs}
            spoken={playsText === !!inNewWords ? spoken?.id : undefined}
            writer={writer}
            written={written}
            t={t}
            actions={summaryActions}
          />
        </div>
      ) : (
        <div className="side-panel" {...panel}>
          {tab === "search" ? (
            <SearchPanel
              {...shared}
              onListen={(ch, s) => {
                leave(ch, s, true);
                show(ch, s);
                listen(ch, s);
              }}
            />
          ) : (
            <VoicePanel {...shared} voices={voices} locale={prefs.locale} />
          )}
        </div>
      )}
      <PlayerBar
        book={book}
        api={api}
        t={t}
        playback={playback}
        preparation={preparation}
        position={position}
        voiceReady={voices.length > 0}
        rate={prefs.rate}
        secondsLeft={
          playback.summary || tab === "summary"
            ? summaryLeft
            : sectionLeft / prefs.rate
        }
        summary={
          (playback.summary || tab === "summary") && {
            ...summary,
            title:
              summary.scope === "chapter"
                ? book.chapters[chapter].title
                : t(summary.scope === "book" ? "wholeBook" : "soFar"),
          }
        }
        line={
          inNewWords ? (
            <WriterLine
              writer={writer}
              seconds={secondsIn(written) / prefs.rate}
              t={t}
            />
          ) : (
            tab === "summary" && <TimeLine summary={summary} t={t} />
          )
        }
        onToggle={toggle}
        // Nobody can read it, or there is no summary of it.
        silent={
          !voices.length ||
          (tab === "summary" &&
            !listening &&
            (inNewWords
              ? !written.length
              : summary.ready && !summary.rows.length))
        }
        onRate={setRate}
        onVoice={() => setTab("voice")}
        onSeek={(ch, s) => {
          leave(ch, s, true);
          seek(ch, s);
        }}
        onLocate={() =>
          playback.summary
            ? setTab("summary")
            : show(position.chapter, position.sentence, "center")
        }
      />
      <span className="sr-only" role="status">
        {
          {
            buffering: t("preparing"),
            gesture: t("tapAudio"),
            playing: t("playing"),
            paused: t("paused"),
            finished: t("finished"),
          }[playback.status]
        }
      </span>
      {editing && (
        <SentenceEditor
          {...shared}
          row={editing}
          onClose={() => setEditing(null)}
        />
      )}
      {help && (
        <Modal
          title={t("shortcuts")}
          closeLabel={t("close")}
          onClose={() => setHelp(false)}
        >
          <dl className="shortcut-list">
            {SHORTCUTS.map(([keys, label]) => (
              <div key={label}>
                <dt>
                  {keys.map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                </dt>
                <dd>{t(label)}</dd>
              </div>
            ))}
          </dl>
          <p className="fine-print">{t("shortcutsNote")}</p>
        </Modal>
      )}
    </main>
  );
}
