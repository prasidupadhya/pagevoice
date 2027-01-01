import { useEffect, useRef, useState } from "react";
import { LibraryStore, defaultSettings, rowAt, rowById } from "./library";
import { AssetManager, removeOldAssets } from "./assets";
import { LocalEngine, VOICES, defaultVoice, modelFor } from "./engines";
import {
  RenderQueue,
  signatureFor,
  renderRow,
  modelsFor,
  loadVoiceFiles,
  readyToPlay,
} from "./render";
import { encodeWav } from "./audio";
import { AudioPlayer } from "./player";
import { detectCharacters } from "./knowledge";
import { analyzeSections } from "../browser/analysis";
import { articleOf } from "../browser/webpage";
import { placeFinder, replaceSentence } from "../browser/paragraphs";
import { downloadBlob, errorCode, fileName, progressOf } from "./format";
import { loadZip } from "./backup";
import { SAMPLES, voicesFor } from "./voices";

/** The id under which text made from a book is read aloud. */
export const textId = (book) => `${book.id}.text`;

export function useReader() {
  const [books, setBooks] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(null),
    [errorFile, setErrorFile] = useState(null),
    [progress, setProgress] = useState(null),
    [preparation, setPreparation] = useState({ status: "idle" }),
    [playback, setPlayback] = useState({ status: "idle" }),
    [saving, setSaving] = useState(null);
  const refs = useRef({}),
    lastFile = useRef(null);
  const sync = () => setBooks(refs.current.store.list());
  // Errors not tied to an imported file clear the file name shown with them.
  const showError = (value) => {
    setError(value);
    setErrorFile(null);
  };
  useEffect(() => {
    const store = new LibraryStore({
        onChange: (id, book) => {
          if (!active) return;
          if (!book || book.deletedAt) {
            refs.current.queue?.stop(id);
            if (refs.current.player?.bookId === id) stopPlayback();
          }
          sync();
        },
      }),
      assets = new AssetManager(),
      engine = new LocalEngine();
    let active = true;
    const player = new AudioPlayer({
      store,
      onState: (state, timeOnly) => {
        if (!active) return;
        setPlayback(state);
        // Time updates arrive several times a second and change no book.
        if (!timeOnly) sync();
      },
      // Also when the voice runs into a part without audio, or goes back to one.
      onNeed: (id, { chapter, sentence }) =>
        queue
          .prepare(
            id,
            chapter,
            sentence,
            refs.current.saving ? 10 : undefined,
            player.only,
          )
          .catch((e) => {
            showError(errorCode(e));
            // Without new audio the player would wait forever.
            if (player.state?.status === "buffering") player.pause();
          }),
    });
    const queue = new RenderQueue({
      store,
      engine,
      assets,
      onChange: (state) => {
        if (!active) return;
        setPreparation(state);
        sync();
        player.notifyReady().catch((e) => showError(errorCode(e)));
      },
    });
    refs.current = { store, assets, engine, player, queue };
    store
      .init()
      .then(() => {
        if (active) {
          sync();
          setLoading(false);
          removeOldAssets().catch(() => {});
        } else store.dispose();
      })
      .catch((e) => {
        if (active) {
          showError(errorCode(e));
          setLoading(false);
        }
      });
    const unload = ({ persisted }) => {
      player.pause();
      if (!persisted) {
        store.dispose();
        queue.dispose();
      }
    };
    window.addEventListener("pagehide", unload);
    return () => {
      active = false;
      refs.current.parser?.terminate();
      queue.dispose();
      player.dispose();
      store.dispose();
      window.removeEventListener("pagehide", unload);
    };
  }, []);
  // The screen stays on while the page follows the voice, except with a sleep
  // timer. The browser lets go of the lock whenever the page is hidden.
  const awake = playback.status === "playing" && !playback.sleepMinutes;
  useEffect(() => {
    if (!awake || !navigator.wakeLock) return;
    let lock,
      ended = false;
    const hold = async () => {
      if (document.visibilityState !== "visible") return;
      lock = await navigator.wakeLock.request("screen").catch(() => {});
      if (ended) lock?.release();
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      ended = true;
      lock?.release();
      document.removeEventListener("visibilitychange", hold);
    };
  }, [awake]);
  useEffect(() => {
    const warn = (e) => {
      if (books.some((b) => !b.keep)) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [books]);
  // Reads one file in a worker. Rejects with the reader's error code.
  async function parse(source, ocr, language = "auto") {
    const file = /\.html?$/iu.test(source.name)
      ? await articleOf(source)
      : source;
    return new Promise((resolve, reject) => {
      const worker = new Worker(
        new URL("../browser/reader.worker.js", import.meta.url),
        { type: "module" },
      );
      refs.current.parser = worker;
      refs.current.rejectParse = reject;
      worker.onmessage = ({ data }) => {
        if (data.type === "progress")
          setProgress((p) => ({ ...p, ...data.value }));
        else if (["complete", "error"].includes(data.type)) {
          worker.terminate();
          if (data.type === "complete") resolve(data.book);
          else {
            if (data.message)
              console.warn("Book processing failed:", data.message);
            reject(Error(data.code || "processingError"));
          }
        }
      };
      worker.onerror = () => {
        worker.terminate();
        reject(Error("processingError"));
      };
      worker.postMessage({ file, language, options: { ocr } });
    });
  }
  async function upload(files, keep) {
    showError(null);
    let cancelled = false;
    const added = [],
      failed = [];
    refs.current.cancelParse = () => {
      cancelled = true;
      refs.current.parser?.terminate();
      refs.current.rejectParse?.(Error("cancelled"));
    };
    try {
      for (const [index, file] of files.entries()) {
        if (cancelled) break;
        setProgress({
          stage: "reading",
          current: 0,
          total: 1,
          name: file.name,
          large: file.size > 50 * 1024 * 1024,
          queue:
            files.length > 1 ? { index: index + 1, total: files.length } : null,
        });
        // One unreadable file must not stop the rest of a multi-file import.
        try {
          let parsed;
          try {
            parsed = await parse(
              file,
              (await refs.current.assets.status("ocr")).ready,
            );
          } catch (e) {
            if (e.message !== "ocrRequired" || cancelled) throw e;
            // Scanned pages need text recognition. Its files are fetched
            // once, the first time a scanned PDF is imported.
            setProgress((p) => ({ ...p, stage: "ocrLoading", fraction: 0 }));
            try {
              await refs.current.assets.ensure("ocr", ({ loaded, total }) =>
                setProgress((p) => ({
                  ...p,
                  current: 0,
                  total: 1,
                  fraction: loaded / Math.max(1, total),
                })),
              );
            } catch (error) {
              if (error.name === "QuotaExceededError") throw error;
              throw Error("ocrLoadFailed", { cause: error });
            }
            if (cancelled) break;
            setProgress((p) => ({ ...p, stage: "reading", fraction: 0 }));
            parsed = await parse(file, true);
          }
          if (cancelled) break;
          const book = {
            ...parsed,
            coverBlob: parsed.cover,
            sourceFile: file,
            filename: file.name,
            characters: detectCharacters(parsed),
            settings: {
              ...defaultSettings(parsed.language),
              voice: await usualVoice(parsed.language),
            },
          };
          delete book.cover;
          added.push(await refs.current.store.add(book, keep));
          sync();
        } catch (e) {
          if (e.message === "cancelled") break;
          if (e.name === "QuotaExceededError") {
            // A full disk affects every remaining file as well.
            failed.push({ file, code: "quotaExceeded" });
            break;
          }
          failed.push({ file, code: e.message });
        }
      }
    } finally {
      setProgress(null);
      refs.current.parser = null;
      refs.current.cancelParse = null;
    }
    lastFile.current = failed.length
      ? { files: failed.map((f) => f.file), keep }
      : null;
    if (failed.length) {
      setError(failed[0].code);
      setErrorFile(failed.map((f) => f.file.name).join(", "));
    }
    return added;
  }
  /** Reads a book's own file again, the way this version does. The place, the
   * bookmarks and the voices stay; sentences and sections that were edited go
   * back to the book's own. */
  async function reread(id) {
    const { assets, queue, store } = refs.current,
      book = store.get(id);
    queue.stop(id);
    stopPlayback();
    refs.current.cancelParse = () => {
      refs.current.parser?.terminate();
      refs.current.rejectParse?.(Error("cancelled"));
    };
    setProgress({ stage: "reading", current: 0, total: 1, name: book.title });
    try {
      const {
          cover,
          languageDetection: _,
          ...parsed
        } = await parse(
          new File([book.sourceFile], book.filename || `book.${book.format}`),
          (await assets.status("ocr")).ready,
          book.language,
        ),
        find = placeFinder(book.chapters, parsed.chapters),
        moved = (key) => {
          const [chapter, sentence] = key.split(":").map(Number),
            place = find({ chapter, sentence });
          return `${place.chapter}:${place.sentence}`;
        };
      const characters = detectCharacters(parsed),
        manualSpeakers = Object.fromEntries(
          Object.entries(book.manualSpeakers || {}).map(([key, name]) => [
            moved(key),
            name,
          ]),
        );
      Object.assign(characters.speakers, manualSpeakers);
      await store.deleteAudios(Object.values(book.prepared).map((a) => a.key));
      await update(id, {
        ...parsed,
        author: parsed.author || book.author,
        ...(book.named && { title: book.title, author: book.author }),
        coverBlob: cover || book.coverBlob,
        characters,
        manualSpeakers,
        prepared: {},
        written: null,
        bookmarks: [...new Set((book.bookmarks || []).map(moved))],
        awakeAt: null,
        position: progressOf(book)
          ? find(book.position)
          : { chapter: parsed.startChapter, sentence: 0 },
      });
      store.revokeCover(id);
    } catch (e) {
      if (e.message !== "cancelled") throw e;
    } finally {
      setProgress(null);
      refs.current.parser = null;
      refs.current.cancelParse = null;
    }
  }
  async function load(id) {
    await refs.current.store.load(id);
    sync();
  }
  async function update(id, patch) {
    await refs.current.store.update(id, patch);
    sync();
  }
  /** Changes the voices or pronunciations of a book. If it is being read aloud,
   * reading goes on from the same sentence. */
  async function settings(id, patch) {
    const { player, queue, store } = refs.current,
      book = store.get(id),
      { status, target, row } = player.state || {},
      { only } = player,
      place =
        player.bookId === id &&
        ["playing", "starting", "buffering"].includes(status) &&
        (status === "buffering" ? target : row);
    queue.pause();
    stopPlayback();
    await update(id, { settings: { ...book.settings, ...patch } });
    if (patch.voice)
      await store.preference(`voice:${book.language}`, patch.voice);
    // Only the sentences that change lose their audio: find them all first,
    // then remove them in one write.
    const latest = store.get(id),
      stale = [];
    for (const [name, a] of Object.entries(book.prepared)) {
      const current = rowById(latest, name);
      if (!current || (await signatureFor(latest, current)) !== a.signature)
        stale.push([name, a.key]);
    }
    if (stale.length) {
      await store.deleteAudios(stale.map(([, key]) => key));
      await update(id, (b) => {
        const prepared = { ...b.prepared };
        for (const [name, key] of stale)
          if (prepared[name]?.key === key) delete prepared[name];
        return { prepared };
      });
    }
    if (place) await listen(id, place.chapter, place.sentence, only);
  }
  async function changeLanguage(id, language) {
    refs.current.queue.stop(id);
    stopPlayback();
    const book = refs.current.store.get(id);
    await refs.current.store.deleteAudios(
      Object.values(book.prepared).map((a) => a.key),
    );
    // Only the fields that change are written; the text and the source file
    // stay as they are.
    const patch = {
      language,
      prepared: {},
      settings: {
        ...book.settings,
        cast: {},
        voice: await usualVoice(language),
      },
      languageDetection: {
        ...book.languageDetection,
        source: "manual",
        review: false,
      },
    };
    patch.analysis = analyzeSections({ ...book, ...patch });
    await update(id, patch);
  }
  function stopPlayback() {
    refs.current.player.stop();
  }
  /** The voice chosen last for a language, for new books in it. */
  async function usualVoice(language) {
    const saved = await refs.current.store.preference(`voice:${language}`);
    return voicesFor(VOICES, language).some((v) => v.id === saved)
      ? saved
      : defaultVoice(language);
  }
  // The saved voice when it reads the book's language, otherwise the first
  // voice for that language.
  const narrationVoice = (book) =>
    voicesFor(VOICES, book.language).some((v) => v.id === book.settings.voice)
      ? book.settings.voice
      : defaultVoice(book.language);
  async function listen(id, chapter, sentence, only) {
    showError(null);
    const book = refs.current.store.get(id),
      voice = narrationVoice(book);
    if (!voice) {
      showError("noVoicesForLanguage");
      return;
    }
    if (voice !== book.settings.voice)
      await update(id, { settings: { ...book.settings, voice } });
    await refs.current.player.start(id, chapter, sentence, only);
  }
  /** Makes the next sentences of an open book, so that Play answers at once.
   * Only with a voice that is already on this device. */
  async function warm(id) {
    const { assets, queue, store } = refs.current,
      book = store.get(id);
    if (!book.settings.voice || narrationVoice(book) !== book.settings.voice)
      return;
    for (const model of modelsFor(book))
      if (!(await assets.status(model)).ready) return;
    const { chapter, sentence } = store.get(id)?.position || {};
    if (!queue.running && !readyToPlay(store.get(id), chapter, sentence))
      await queue.prepare(id, chapter, sentence, 3);
  }
  /** Plays or pauses the book, or the summary of it that is open. */
  function togglePlayback(book, summary) {
    const { player } = refs.current,
      status = playback.bookId === book.id ? playback.status : "idle",
      paused =
        ["paused", "gesture"].includes(status) &&
        !!summary === playback.summary;
    if (["playing", "starting", "buffering"].includes(status)) player.pause();
    else if (paused && player.url) player.resume();
    else {
      // Without a loaded sentence, listening again also restarts preparation,
      // which may have been paused or have failed.
      const { chapter, sentence } =
        (paused && playback.target) || summary?.rows[0] || book.position;
      listen(book.id, chapter, sentence, summary?.only).catch((e) =>
        showError(errorCode(e)),
      );
    }
  }
  /** Plays or pauses text that was made from a book, such as a written summary.
   * It is a book of its own, which is not on the shelf and is kept nowhere. */
  async function toggleText(book, chapters) {
    const { store } = refs.current,
      id = textId(book);
    if (
      playback.bookId === id &&
      !["idle", "finished"].includes(playback.status)
    )
      return togglePlayback(store.get(id));
    await store.purge(id);
    await store.add(
      {
        id,
        madeFrom: book.id,
        title: book.title,
        language: book.language,
        settings: book.settings,
        chapters,
        analysis: { sections: [] },
      },
      false,
    );
    togglePlayback(store.get(id));
  }
  async function preview(
    book,
    voice = narrationVoice(book),
    onProgress,
    text = SAMPLES[book.language],
  ) {
    showError(null);
    if (!voice) throw Error("noVoicesForLanguage");
    await refs.current.player.preview(async () => {
      await loadVoiceFiles(refs.current.assets, [modelFor(voice)], onProgress);
      const result = await refs.current.engine.synthesize({ text, voice });
      return encodeWav(result.samples, result.sampleRate);
    });
  }
  /** Saves one section, or the whole book, as MP3. Sentences without audio are
   * narrated first. */
  async function saveAudio(id, chapter) {
    const { queue, store } = refs.current,
      book = store.get(id),
      chapters = (
        chapter === undefined ? [...book.chapters.keys()] : [chapter]
      ).filter((c) => book.chapters[c].sentences.length),
      total = chapters.reduce(
        (n, c) => n + book.chapters[c].sentences.length,
        0,
      ),
      job = { id, chapter, done: 0, total };
    showError(null);
    refs.current.saving = job;
    setSaving(job);
    const clipOf = async (c, s) => {
      const audio = store.get(id)?.prepared[`${c}:${s}`];
      return audio && store.getAudio(audio.key);
    };
    try {
      const { encodeMp3 } = await import("./mp3"),
        files = [];
      for (const c of chapters) {
        const { sentences, title } = book.chapters[c],
          clips = [];
        for (let s = 0; s < sentences.length; s++) {
          let clip;
          // The player may ask for other sentences in between.
          while (!(clip = await clipOf(c, s)) && refs.current.saving === job) {
            await queue.prepare(id, c, s, sentences.length - s);
            if (queue.state.status === "paused") throw Error("cancelled");
          }
          if (refs.current.saving !== job) throw Error("cancelled");
          clips.push(clip);
          setSaving({ ...job, done: ++job.done });
        }
        files.push({
          name: fileName(`${String(c + 1).padStart(3, "0")} ${title}`, "mp3"),
          blob: await encodeMp3(clips, {
            title,
            album: book.title,
            artist: book.author,
            track: `${c + 1}/${book.chapters.length}`,
            cover: book.coverBlob,
          }),
        });
      }
      if (chapter !== undefined) downloadBlob(files[0].blob, files[0].name);
      else {
        const zip = new (await loadZip())();
        for (const { name, blob } of files) zip.file(name, blob);
        downloadBlob(
          await zip.generateAsync({ type: "blob" }),
          fileName(book.title, "zip"),
        );
      }
    } catch (e) {
      if (e.message !== "cancelled") throw e;
    } finally {
      if (refs.current.saving === job) cancelSaving();
    }
  }
  function cancelSaving() {
    refs.current.saving = null;
    setSaving(null);
  }
  /** Frees the space of a book's narration. It can be made again. */
  async function deleteAudio(id) {
    refs.current.queue.stop(id);
    stopPlayback();
    await refs.current.store.deleteAudios(
      Object.values(refs.current.store.get(id).prepared).map((a) => a.key),
    );
    await update(id, { prepared: {} });
  }
  async function remove(id) {
    refs.current.queue.stop(id);
    if (playback.bookId === id) stopPlayback();
    await refs.current.store.softDelete(id);
    sync();
    setTimeout(
      () =>
        refs.current.store.get(id)?.deletedAt &&
        Date.now() - refs.current.store.get(id).deletedAt >= 8000 &&
        refs.current.store
          .purge(id)
          .then(sync)
          .catch((e) => showError(errorCode(e))),
      8000,
    );
  }
  async function undo(id) {
    await refs.current.store.restore(id);
    sync();
  }
  async function edit(id, chapter, sentence, text, speaker) {
    refs.current.queue.pause();
    stopPlayback();
    const book = refs.current.store.get(id),
      // Each line becomes a sentence, except in a poem.
      verse = book.chapters[chapter].sentences[sentence].trim().includes("\n"),
      lines = (verse ? [text] : text.split(/\n+/u))
        .map((t) => t.trim())
        .filter(Boolean);
    if (!lines.length) throw Error("noReadableText");
    const chapters = book.chapters.map((c, i) =>
      i === chapter ? replaceSentence(c, sentence, lines) : c,
    );
    const prepared = { ...book.prepared };
    for (const [key, a] of Object.entries(prepared)) {
      const [ch, s] = key.split(":").map(Number);
      if (
        ch === chapter &&
        (s === sentence || (lines.length !== 1 && s >= sentence))
      ) {
        await refs.current.store.deleteAudio(a.key);
        delete prepared[key];
      }
    }
    const characters = detectCharacters({ ...book, chapters });
    const remap = (key) => {
      const [ch, s] = key.split(":").map(Number);
      if (ch !== chapter || s < sentence) return key;
      if (s === sentence) return `${ch}:${s}`;
      return `${ch}:${s + lines.length - 1}`;
    };
    const manualSpeakers = Object.fromEntries(
      Object.entries(book.manualSpeakers || {}).map(([key, name]) => [
        remap(key),
        name,
      ]),
    );
    if (speaker) manualSpeakers[`${chapter}:${sentence}`] = speaker;
    else delete manualSpeakers[`${chapter}:${sentence}`];
    Object.assign(characters.speakers, manualSpeakers);
    await update(id, {
      chapters,
      prepared,
      written: { ...book.written, [chapter]: undefined },
      characters,
      manualSpeakers,
      bookmarks: (book.bookmarks || []).map(remap),
      position: {
        ...book.position,
        sentence:
          book.position.chapter === chapter && book.position.sentence > sentence
            ? book.position.sentence + lines.length - 1
            : book.position.sentence,
      },
      analysis: analyzeSections({ ...book, chapters }),
    });
  }
  async function regenerate(id, chapter, sentence) {
    refs.current.queue.pause();
    if (refs.current.queue.running) await refs.current.queue.running;
    const book = refs.current.store.get(id),
      row = rowAt(book, chapter, sentence);
    const signature = await signatureFor(book, row);
    await loadVoiceFiles(refs.current.assets, modelsFor(book));
    const { blob, duration, lead, rtf } = await renderRow(
      refs.current.engine,
      book,
      row,
    );
    const latest = refs.current.store.get(id),
      latestRow = latest && rowById(latest, row.id);
    if (
      !latest ||
      latest.deletedAt ||
      !latestRow ||
      (await signatureFor(latest, latestRow)) !== signature
    )
      throw Error("sentenceChanged");
    await refs.current.store.putAudio(id, row.id, signature, blob, {
      duration,
      lead,
      rtf,
    });
    sync();
  }
  return {
    books,
    loading,
    error,
    errorFile,
    setError: showError,
    progress,
    preparation,
    playback,
    saving,
    voices: VOICES,
    refs,
    sync,
    upload,
    cancelUpload: () => refs.current.cancelParse?.(),
    retryUpload: () =>
      lastFile.current && upload(lastFile.current.files, lastFile.current.keep),
    load,
    reread,
    update,
    settings,
    changeLanguage,
    listen,
    warm,
    togglePlayback,
    toggleText,
    preview,
    saveAudio,
    cancelSaving,
    deleteAudio,
    remove,
    undo,
    edit,
    regenerate,
    stopPlayback,
  };
}
