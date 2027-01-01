import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Download,
  Upload,
  WifiOff,
  Plus,
  X,
  Check,
  AlertCircle,
  FileUp,
  LoaderCircle,
  Pause,
  Play,
} from "lucide-react";
import en from "./locales/en";
import es from "./locales/es";
import { useReader } from "./offline/useReader";
import { bytes, downloadBlob, errorCode } from "./offline/format";
import { takeShared } from "./offline/shared";
import Shelf from "./ui/Shelf";
import ShelfSkeleton from "./ui/ShelfSkeleton";
import Modal from "./ui/Modal";
import AddBook from "./ui/AddBook";
import BookDetails from "./ui/BookDetails";
import { SAMPLES } from "./ui/samples";
import DisplayMenu from "./ui/DisplayMenu";
import { FONTS, RATES, SPACINGS, TEXT_SIZES, THEMES, WIDTHS } from "./ui/prefs";
const Reader = lazy(() => import("./ui/Reader"));
// Endings and types: some phones know only one of them.
const ACCEPTED =
  ".pdf,.epub,.docx,.txt,.md,.markdown,.html,.htm,application/pdf,application/epub+zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/html";
const THEME_COLORS = { dark: "#141518", light: "#fdfdfb", sepia: "#f5ecdb" };
const DEFAULT_PREFS = {
  theme: null,
  locale: navigator.language.startsWith("es") ? "es" : "en",
  font: "serif",
  textSize: 20,
  width: "medium",
  spacing: "normal",
  summary: "picked",
  rate: 1,
};
const validPref = {
  theme: (v) => THEMES.includes(v),
  locale: (v) => ["en", "es"].includes(v),
  font: (v) => FONTS.includes(v),
  textSize: (v) => TEXT_SIZES.includes(v),
  width: (v) => WIDTHS.includes(v),
  spacing: (v) => v in SPACINGS,
  summary: (v) => ["picked", "written"].includes(v),
  rate: (v) => RATES.includes(v),
};

export default function App() {
  const api = useReader();
  const [prefs, setPrefs] = useState(DEFAULT_PREFS),
    [selected, setSelected] = useState(null),
    [focus, setFocus] = useState(false),
    [credits, setCredits] = useState(false),
    [details, setDetails] = useState(null),
    [clear, setClear] = useState(false),
    [toast, setToast] = useState(null),
    [undo, setUndo] = useState(null),
    // null while the dialog is closed; `text` is null for a file.
    [adding, setAdding] = useState(null),
    [dragging, setDragging] = useState(false),
    [storage, setStorage] = useState({ usage: 0, quota: 0 }),
    [online, setOnline] = useState(navigator.onLine),
    [installPrompt, setInstallPrompt] = useState(null),
    [updateApp, setUpdateApp] = useState(null),
    [backupTask, setBackupTask] = useState(null);
  const picker = useRef(null),
    keep = useRef(true),
    backupPicker = useRef(null),
    toastTimer = useRef(null);
  // A counted text holds its singular and its plural: "{n} page|{n} pages".
  const t = (key, params = {}) => {
    const forms = ((prefs.locale === "es" ? es : en)[key] || key).split("|");
    return Object.entries(params).reduce(
      (s, [k, v]) => s.replaceAll(`{${k}}`, String(v)),
      forms[params.n === 1 ? 0 : forms.length - 1],
    );
  };
  const notify = (message, action = null) => {
    clearTimeout(toastTimer.current);
    setToast({ message, action });
    toastTimer.current = setTimeout(() => setToast(null), action ? 8000 : 5000);
  };
  const setPref = (key, value) => {
    setPrefs((p) => ({ ...p, [key]: value }));
    if (!api.loading)
      api.refs.current.store.preference(key, value).catch(() => {});
  };
  const book = api.books.find((b) => b.id === selected);
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme) root.dataset.theme = prefs.theme;
    root.lang = prefs.locale;
    // Once a theme is chosen it overrides both system-scheme theme colours.
    if (prefs.theme)
      for (const meta of document.querySelectorAll('meta[name="theme-color"]'))
        meta.setAttribute("content", THEME_COLORS[prefs.theme]);
  }, [prefs.theme, prefs.locale]);
  useEffect(() => {
    if (api.loading) return;
    const store = api.refs.current.store;
    Promise.all(
      Object.keys(DEFAULT_PREFS).map(async (k) => [
        k,
        await store.preference(k).catch(() => undefined),
      ]),
    ).then((saved) => {
      const next = { ...DEFAULT_PREFS };
      for (const [k, v] of saved) if (validPref[k](v)) next[k] = v;
      next.theme ||= matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
      api.refs.current.player.setRate(next.rate);
      setPrefs(next);
    });
  }, [api.loading]);
  useEffect(() => {
    if (!api.loading)
      api.refs.current.store
        .estimate()
        .then(setStorage)
        .catch(() => {});
  }, [api.books, api.loading]);
  useEffect(() => {
    const status = () => setOnline(navigator.onLine),
      install = (e) => {
        e.preventDefault();
        setInstallPrompt(e);
      };
    window.addEventListener("online", status);
    window.addEventListener("offline", status);
    window.addEventListener("beforeinstallprompt", install);
    if ("serviceWorker" in navigator)
      import("virtual:pwa-register")
        .then(({ registerSW }) => {
          const update = registerSW({
            onNeedRefresh: () => setUpdateApp(() => () => update(true)),
          });
        })
        .catch(() => {});
    return () => {
      window.removeEventListener("online", status);
      window.removeEventListener("offline", status);
      window.removeEventListener("beforeinstallprompt", install);
      clearTimeout(toastTimer.current);
    };
  }, []);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(timer);
  }, [undo]);
  useEffect(() => {
    if (!book) setFocus(false);
  }, [book]);
  // A saved book's text is read when it is opened, not when the app starts.
  const needsText = book && !book.chapters;
  useEffect(() => {
    if (needsText)
      api.load(selected).catch((e) => {
        api.setError(errorCode(e));
        closeBook();
      });
  }, [needsText, selected]);
  const perform = async (fn) => {
    try {
      await fn();
    } catch (e) {
      api.setError(errorCode(e));
    }
  };
  // A large library takes a while to pack or check, so the button shows it.
  const runBackup = async (task, fn) => {
    setBackupTask(task);
    api.setError(null);
    await perform(fn);
    setBackupTask(null);
  };
  // The open book is in the address, so Back leads to the library and a reload
  // opens the same book.
  const openBook = (id) => {
    history.pushState({ opened: true }, "", `#book=${id}`);
    showBook(id);
  };
  const showBook = (id) => {
    setSelected(id);
    setToast(null);
    api.setError(null);
    api.update(id, { lastOpened: Date.now() }).catch(() => {});
  };
  const closeBook = () => {
    if (history.state?.opened) history.back();
    else {
      history.replaceState(null, "", location.pathname);
      setSelected(null);
    }
  };
  const followAddress = () => {
    const sample = SAMPLES.find(
      ({ file }) => location.hash === `#sample=${file}`,
    );
    if (sample || location.hash === "#shared") {
      const shared = !sample;
      history.replaceState(null, "", location.pathname);
      if (shared) perform(async () => addFiles(await takeShared()));
      else openSample(sample);
      return;
    }
    const id = location.hash.match(/^#book=(.+)$/u)?.[1];
    if (id && id !== selected && api.books.some((b) => b.id === id))
      showBook(id);
    else if (!location.hash) setSelected(null);
  };
  useEffect(() => {
    if (!api.loading) followAddress();
  }, [api.loading]);
  useEffect(() => {
    window.addEventListener("popstate", followAddress);
    return () => window.removeEventListener("popstate", followAddress);
  });
  useEffect(() => {
    document.title = `${book?.title || t("library")} · PageVoice`;
  }, [book?.title, prefs.locale]);
  const addFiles = async (files, keep = true) => {
    setAdding(null);
    const added = await api.upload(Array.from(files), keep);
    // A new book opens by itself, unless another one is being read. Back leads
    // to the top of the library, where the book is then.
    if (added.length === 1 && !location.hash) {
      scrollTo(0, 0);
      openBook(added[0].id);
    } else if (added.length === 1)
      notify(t("added", { title: added[0].title }), {
        label: t("openNow"),
        run: () => openBook(added[0].id),
      });
    else if (added.length > 1) notify(t("addedMany", { n: added.length }));
    if (added.some((b) => b.storageFallback)) notify(t("savedForSession"));
  };
  const chooseFile = (kept) => {
    keep.current = kept;
    picker.current.click();
  };
  const openSample = ({ file, title }) =>
    perform(async () => {
      setAdding(null);
      const filename = `${title}.epub`,
        own = api.books.find((b) => b.filename === filename);
      if (own) return openBook(own.id);
      const response = await fetch(`/samples/${file}.epub`).catch(() => {});
      if (!response?.ok) throw Error("downloadFailed");
      await addFiles([new File([await response.blob()], filename)]);
    });
  const listenTo = (id) => {
    openBook(id);
    perform(async () => {
      await api.load(id);
      const { chapter, sentence } = api.refs.current.store.get(id).position;
      await api.listen(id, chapter, sentence);
    });
  };
  // Books opened with PageVoice from a folder, or shared with it on a phone.
  useEffect(() => {
    if (api.loading) return;
    window.launchQueue?.setConsumer(async ({ files }) => {
      if (files.length)
        addFiles(await Promise.all(files.map((file) => file.getFile())));
    });
  }, [api.loading]);
  // A file or a text pasted on the library page.
  useEffect(() => {
    const paste = ({ target, clipboardData }) => {
      if (selected || target.closest?.("input, textarea, dialog")) return;
      const text = clipboardData.getData("text/plain");
      if (clipboardData.files.length) addFiles(clipboardData.files);
      else if (text.trim()) setAdding({ text });
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  });
  const progress = api.progress;
  const progressText = !progress
    ? ""
    : progress.stage === "ocr" && progress.total > 1
      ? t("ocrPage", progress)
      : progress.stage === "reading" &&
          progress.total > 1 &&
          /\.pdf$/iu.test(progress.name)
        ? t("readingPage", progress)
        : t(progress.stage);
  const knownError = api.error && en[api.error];
  // The voice goes on while the library is open.
  const heard = !book && api.books.find((b) => b.id === api.playback.bookId),
    speaking = ["playing", "starting", "buffering"].includes(
      api.playback.status,
    );
  const display = <DisplayMenu prefs={prefs} setPref={setPref} t={t} />;
  const opening = (
    <div className="page-loading" aria-busy="true">
      <LoaderCircle className="spin" size={22} aria-hidden="true" />
      <span>{t("openingBook")}</span>
    </div>
  );
  return (
    <div
      className={`app-shell ${book ? "has-reader" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!api.progress && e.dataTransfer.files.length)
          addFiles(e.dataTransfer.files);
      }}
    >
      <a className="skip-link" href="#main-content">
        {t("skipToContent")}
      </a>
      {!book && (
        <header className="masthead">
          <a className="brand" href="/">
            PageVoice
          </a>
          {!online && (
            <span className="offline-note" role="status">
              <WifiOff size={16} aria-hidden="true" />
              {t("offline")}
            </span>
          )}
          {display}
          <button className="ghost" onClick={() => setCredits(true)}>
            {t("privacyShort")}
          </button>
        </header>
      )}
      <input
        className="sr-only"
        ref={picker}
        type="file"
        accept={ACCEPTED}
        multiple
        tabIndex={-1}
        onChange={(e) => {
          addFiles(e.target.files, keep.current);
          keep.current = true;
          e.target.value = "";
        }}
        aria-label={t("choose")}
      />
      <input
        className="sr-only"
        ref={backupPicker}
        type="file"
        accept=".zip"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = "";
          if (file)
            runBackup("import", async () => {
              const added = await api.refs.current.store.importBackup(file);
              api.sync();
              notify(t("imported", { n: added.length }));
            });
        }}
        aria-label={t("importBackup")}
      />
      {api.error && (
        <div className="banner error-banner" role="alert">
          <AlertCircle size={20} aria-hidden="true" />
          <div className="banner-body">
            <strong>{t("errorTitle")}</strong>
            <p>
              {api.errorFile && (
                <span className="error-file">{api.errorFile}: </span>
              )}
              {knownError ? t(api.error) : t("unexpectedError")}
            </p>
            {!knownError && (
              <details>
                <summary>{t("details")}</summary>
                <code>{api.error}</code>
              </details>
            )}
          </div>
          <div className="button-row">
            {["ocrLoadFailed", "processingError"].includes(api.error) && (
              <button className="small" onClick={api.retryUpload}>
                {t("retry")}
              </button>
            )}
            <button
              className="icon-button small"
              aria-label={t("dismiss")}
              onClick={() => api.setError(null)}
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}
      {progress && (
        <section
          className="banner import-progress"
          aria-label={t("importing", { name: progress.name })}
        >
          <LoaderCircle className="spin" size={20} aria-hidden="true" />
          <div className="banner-body">
            <strong>
              {t("importing", { name: progress.name })}
              {progress.queue && (
                <span className="muted">
                  {" "}
                  · {t("importingQueue", progress.queue)}
                </span>
              )}
            </strong>
            <p aria-live="polite">{progressText}</p>
            <progress
              value={progress.current + (progress.fraction || 0)}
              max={progress.total}
              aria-label={progressText}
            />
            <small className="muted">
              {progress.large ? t("largeFile") : t("importLocal")}
            </small>
          </div>
          <button className="small" onClick={api.cancelUpload}>
            {t("cancel")}
          </button>
        </section>
      )}
      <div id="main-content" tabIndex={-1}>
        {api.loading ? (
          <main className="shelf-room">
            <ShelfSkeleton t={t} />
          </main>
        ) : book ? (
          <Suspense fallback={opening}>
            {book.chapters ? (
              <Reader
                key={`${book.id} ${book.structure}`}
                book={book}
                api={api}
                t={t}
                prefs={prefs}
                setPref={setPref}
                focus={focus}
                setFocus={setFocus}
                onBack={closeBook}
                display={display}
                toast={notify}
              />
            ) : (
              opening
            )}
          </Suspense>
        ) : (
          <main className="shelf-room">
            <Shelf
              books={api.books}
              store={api.refs.current.store}
              t={t}
              locale={prefs.locale}
              rate={prefs.rate}
              busy={!!progress}
              onOpen={openBook}
              onListen={listenTo}
              onDetails={setDetails}
              onAdd={() => setAdding({ text: null })}
              onPaste={() => setAdding({ text: "" })}
              onChoose={chooseFile}
              onSample={openSample}
            />
            <footer className="library-footer">
              <p>
                {t("privacy")} {t("storageNote")}{" "}
                {t("storageUsed", {
                  used: bytes(storage.usage),
                  quota: bytes(storage.quota),
                })}{" "}
                <button
                  className="text-button"
                  onClick={() =>
                    perform(async () =>
                      notify(
                        t(
                          (await navigator.storage?.persist?.())
                            ? "protected"
                            : "notProtected",
                        ),
                      ),
                    )
                  }
                >
                  {t("requestPersistent")}
                </button>
              </p>
              <div className="button-row">
                {api.books.length > 0 && (
                  <button
                    className="small"
                    disabled={!!backupTask}
                    onClick={() =>
                      runBackup("export", async () => {
                        const { blob, complete } =
                          await api.refs.current.store.backup();
                        const today = new Date().toLocaleDateString("sv");
                        downloadBlob(blob, `pagevoice-library-${today}.zip`);
                        notify(t(complete ? "backupDone" : "backupPartial"));
                      })
                    }
                  >
                    {backupTask === "export" ? (
                      <LoaderCircle className="spin" size={16} />
                    ) : (
                      <Download size={16} aria-hidden="true" />
                    )}
                    {t("backup")}
                  </button>
                )}
                <button
                  className="small"
                  disabled={!!backupTask}
                  onClick={() => backupPicker.current.click()}
                >
                  {backupTask === "import" ? (
                    <LoaderCircle className="spin" size={16} />
                  ) : (
                    <Upload size={16} aria-hidden="true" />
                  )}
                  {t("importBackup")}
                </button>
                {installPrompt && (
                  <button
                    className="small"
                    onClick={async () => {
                      await installPrompt.prompt();
                      setInstallPrompt(null);
                    }}
                  >
                    <Plus size={16} aria-hidden="true" />
                    {t("install")}
                  </button>
                )}
                {api.books.length > 0 && (
                  <button
                    className="small ghost danger"
                    onClick={() => setClear(true)}
                  >
                    {t("clear")}
                  </button>
                )}
              </div>
            </footer>
          </main>
        )}
      </div>
      {heard &&
        ["playing", "starting", "buffering", "paused"].includes(
          api.playback.status,
        ) && (
          <section className="mini-player" aria-label={t("audioPlayer")}>
            <button
              className="play-button"
              aria-label={t(speaking ? "pause" : "play")}
              onClick={() => api.togglePlayback(heard)}
            >
              {speaking ? (
                <Pause size={20} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={20} fill="currentColor" strokeWidth={0} />
              )}
            </button>
            <button onClick={() => openBook(heard.id)}>
              <span className="player-title">{heard.title}</span>
              <span className="player-sub">{api.playback.row?.title}</span>
            </button>
          </section>
        )}
      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <FileUp size={40} />
          <h2>{t("drop")}</h2>
          <p>{t("formats")}</p>
        </div>
      )}
      {(toast || undo || updateApp) && (
        <div className="toast-stack" aria-live="polite">
          {undo && (
            <div className="toast">
              <span>{t("removed", { title: undo.title })}</span>
              <button
                className="small"
                onClick={() =>
                  perform(async () => {
                    await api.undo(undo.id);
                    setUndo(null);
                  })
                }
              >
                {t("undo")}
              </button>
            </div>
          )}
          {toast && (
            <div className="toast">
              <Check size={16} aria-hidden="true" />
              <span>{toast.message}</span>
              {toast.action && (
                <button
                  className="small primary"
                  onClick={() => {
                    toast.action.run();
                    setToast(null);
                  }}
                >
                  {toast.action.label}
                </button>
              )}
              <button
                className="icon-button small"
                aria-label={t("dismiss")}
                onClick={() => setToast(null)}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {updateApp && (
            <div className="toast">
              <span>{t("update")}</span>
              <button className="small primary" onClick={updateApp}>
                {t("reload")}
              </button>
            </div>
          )}
        </div>
      )}
      {adding && (
        <AddBook
          t={t}
          locale={prefs.locale}
          pasted={adding.text}
          sessionOnly={api.refs.current.store.sessionOnly}
          onFile={chooseFile}
          onText={(file, keep) => addFiles([file], keep)}
          onSample={openSample}
          onClose={() => setAdding(null)}
        />
      )}
      {credits && (
        <Modal
          title={t("privacyCredits")}
          closeLabel={t("close")}
          onClose={() => setCredits(false)}
          className="credits-modal"
        >
          <h3>{t("privacyStoredTitle")}</h3>
          <p>{t("privacyStored")}</p>
          <h3>{t("privacyBackupTitle")}</h3>
          <p>{t("privacyBackup")}</p>
          <h3>{t("privacyNetworkTitle")}</h3>
          <p>{t("privacyNetwork")}</p>
          <h3>{t("modelLicense")}</h3>
          <p className="muted">{t("creditsNames")}</p>
          <a
            className="credits-link"
            href="/licenses/credits.html"
            target="_blank"
            rel="noreferrer"
          >
            {t("licenses")}
          </a>
          <h3>{t("limits")}</h3>
          <p>{t("limitsBody")}</p>
          <p className="muted">
            <a
              href="https://github.com/prasidupadhya/pagevoice"
              target="_blank"
              rel="noreferrer"
            >
              {t("sourceCode")}
            </a>
          </p>
        </Modal>
      )}
      {details && (
        <BookDetails
          book={details}
          t={t}
          locale={prefs.locale}
          onClose={() => setDetails(null)}
          onSave={(named) =>
            perform(async () => {
              await api.update(details.id, { ...named, named: true });
              setDetails(null);
            })
          }
          onRemove={() =>
            perform(async () => {
              await api.remove(details.id);
              setUndo(details);
              setDetails(null);
            })
          }
        />
      )}
      {clear && (
        <Modal
          title={t("clearTitle")}
          closeLabel={t("close")}
          onClose={() => setClear(false)}
        >
          <p>{t("clearBody")}</p>
          <div className="button-row modal-actions">
            <button onClick={() => setClear(false)}>{t("cancel")}</button>
            <button
              className="danger"
              onClick={() =>
                perform(async () => {
                  api.stopPlayback();
                  api.refs.current.queue.dispose();
                  await api.refs.current.store.clear();
                  api.sync();
                  setSelected(null);
                  setClear(false);
                  setUndo(null);
                })
              }
            >
              {t("clear")}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
