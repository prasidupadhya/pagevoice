import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  List,
  Search,
  X,
  Keyboard,
  Maximize2,
  Minimize2,
} from "lucide-react";
import Modal from "./Modal";
import Page from "./Page";
import Contents from "./Contents";
import Explore from "./Explore";
import VoicePanel from "./VoicePanel";
import PlayerBar from "./PlayerBar";
import { fold, findMatches, MIN_QUERY } from "./find";
import { voicesFor } from "../offline/voices";
import { errorCode, progressOf } from "../offline/format";
import en from "../locales/en";

const TABS = ["read", "explore", "voice"];
const SHORTCUTS = [
  [["Space"], "shortcutPlay"],
  [["J", "K"], "shortcutSentence"],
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
  onBack,
  toast,
}) {
  const [chapter, setChapter] = useState(book.position.chapter),
    [target, setTarget] = useState({
      sentence: book.position.sentence,
      align: "start",
    }),
    [tab, setTab] = useState("read"),
    [drawer, setDrawer] = useState(false),
    [help, setHelp] = useState(false),
    [editing, setEditing] = useState(null),
    [busy, setBusy] = useState(false),
    [findOpen, setFindOpen] = useState(false),
    [findQuery, setFindQuery] = useState(""),
    [findIndex, setFindIndex] = useState(0);
  const findField = useRef(null),
    tabs = useRef({}),
    spokenChapter = useRef(null);
  const narrow = useMediaQuery("(max-width: 1099px)"),
    compact = narrow || focus;
  const playback =
      api.playback.bookId === book.id ? api.playback : { status: "idle" },
    preparation =
      api.preparation.bookId === book.id ? api.preparation : { status: "idle" },
    position = playback.row || book.position,
    listening = ["playing", "starting", "buffering"].includes(playback.status);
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
    setTarget({ sentence, align });
    setTab("read");
    setDrawer(false);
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
    show(matches[next].chapter, matches[next].sentence, "center");
  };
  // Jump to the first match at or after the current section as the query changes.
  useEffect(() => {
    if (!matches.length) return;
    const first = Math.max(
      0,
      matches.findIndex((m) => m.chapter >= chapter),
    );
    setFindIndex(first);
    show(matches[first].chapter, matches[first].sentence, "center");
  }, [matches]);
  useEffect(() => {
    if (!compact) setDrawer(false);
  }, [compact]);
  useEffect(() => {
    if (focus) setTab("read");
  }, [focus]);
  // Turn the page with the voice, unless another section is being read.
  useEffect(() => {
    if (!playback.row) return;
    const previous = spokenChapter.current,
      { chapter: next, sentence } = playback.row;
    spokenChapter.current = next;
    if (next === chapter || (previous !== null && previous !== chapter)) return;
    setChapter(next);
    setTarget({ sentence, align: sentence ? "center" : "start" });
  }, [playback.row?.chapter]);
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
        " ": () => api.togglePlayback(book),
        "/": openFind,
        "?": () => setHelp(true),
        f: () => setFocus(!focus),
        j: () => api.refs.current.player.next(-1),
        k: () => api.refs.current.player.next(1),
        Escape: () => (findOpen ? closeFind() : focus && setFocus(false)),
      }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!press) return;
      e.preventDefault();
      press();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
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
  const shared = { book, api, t, run, busy, toast, onShow: show };
  return (
    <main className={`reader ${focus ? "is-focus" : ""}`}>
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
            {t("sectionOf", {
              current: chapter + 1,
              total: book.chapters.length,
            })}
            {" · "}
            {t("bookProgress", { percent: progressOf({ ...book, position }) })}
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
        drawer={compact}
        open={drawer}
        t={t}
        onClose={() => setDrawer(false)}
        onShow={show}
      />
      {tab === "read" ? (
        <div className="read-panel" {...panel}>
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
          <Page
            key={chapter}
            book={book}
            chapter={chapter}
            target={target}
            playback={playback}
            prefs={prefs}
            t={t}
            query={finding ? deferredFind : ""}
            match={finding ? matches[findIndex] : null}
            onListen={listen}
            onBookmark={bookmark}
            onEdit={(ch, sentence) => setEditing({ chapter: ch, sentence })}
            onShow={show}
            onRead={onRead}
          />
        </div>
      ) : (
        <div className="side-panel" {...panel}>
          {tab === "explore" ? (
            <Explore
              {...shared}
              onListen={(ch, s) => {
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
        onRate={(rate) => {
          api.refs.current.player.setRate(rate);
          setPref("rate", rate);
        }}
        onVoice={() => setTab("voice")}
        onSeek={seek}
        onLocate={() => show(position.chapter, position.sentence, "center")}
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
