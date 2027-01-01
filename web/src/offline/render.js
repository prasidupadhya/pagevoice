import { rowId, rowsOf, rowById, sentenceCount, hashText } from "./library";
import { NARRATION, modelFor } from "./engines";
import { encodeWav, speechParts } from "./audio";
import { secondsOf } from "./format";
import { SECTION } from "../browser/languages";
/** All sentences from a place on, and then those before it. `only` holds the ids
 * of a summary's sentences. */
export function preparationOrder(book, chapter = 0, sentence = 0, only) {
  const all = rowsOf(book).filter((r) => !only || only.has(r.id)),
    position = all.findIndex(
      (r) => r.chapter === chapter && r.sentence === sentence,
    );
  const start = Math.max(0, position);
  return [...all.slice(start), ...all.slice(0, start)];
}
export function effectiveVoice(book, row) {
  return (
    book.settings.cast?.[book.characters?.speakers?.[row.id]] ||
    book.settings.voice
  );
}
const NUMBERED = new RegExp(
  `^(?:${Object.values(SECTION).join("|")}) \\d+$`,
  "u",
);
/** What is read before a section's first sentence: the name of its part and its
 * title, one on each line. A number the app gave it is left out. */
function titleOf(book, { chapter, sentence, title }) {
  if (sentence !== 0) return;
  const part = book.chapters[chapter]?.part || "",
    lines = [part, NUMBERED.test(title) ? "" : title]
      .filter((line) => /[\p{L}\p{N}]/u.test(line))
      .map((line) => line.replace(/(?<![.!?…])$/u, "."));
  return lines.join("\n") || undefined;
}
/** Seconds of silence after a sentence: a breath between paragraphs, and longer
 * between sections. */
function restAfter(book, { chapter, sentence }) {
  const { sentences, paragraphs = [] } = book.chapters[chapter];
  if (sentence === sentences.length - 1) return 1.2;
  return paragraphs.includes(sentence + 1) ? 0.4 : 0;
}
// [voice:Name] marks in edited sentences resolve through the cast.
const castFor = (book, row) =>
  row.text.includes("[voice:") ? book.settings.cast || {} : undefined;
/** The pronunciations a sentence uses: [written, spoken] pairs. */
function sayFor(book, row) {
  const text = `${titleOf(book, row) || ""} ${row.text}`.toLowerCase(),
    used = Object.entries(book.settings.say || {}).filter(([written]) =>
      text.includes(written.toLowerCase()),
    );
  return used.length ? used : undefined;
}
export function signatureFor(book, row) {
  return hashText(
    JSON.stringify({
      text: row.text,
      language: book.language,
      engine: NARRATION,
      voice: effectiveVoice(book, row),
      cast: castFor(book, row),
      title: titleOf(book, row),
      say: sayFor(book, row),
      version: 3,
    }),
  );
}
/** Voice file groups needed to narrate every sentence of a book. */
export function modelsFor(book) {
  const voices = new Set([
    book.settings.voice,
    ...Object.values(book.settings.cast || {}),
  ]);
  for (const row of rowsOf(book))
    if (row.text.includes("[voice:"))
      try {
        for (const part of speechParts(
          row.text,
          effectiveVoice(book, row),
          book.settings.cast,
        ))
          if (part.voice) voices.add(part.voice);
      } catch {
        // An invalid mark fails when that sentence is narrated.
      }
  return [...new Set([...voices].map(modelFor).filter(Boolean))];
}
/** Fetches voice file groups that are not cached yet. Failures become
 * messages the reader can act on. */
export async function loadVoiceFiles(assets, models, onProgress) {
  for (const id of models)
    try {
      await assets.ensure(id, onProgress);
    } catch (error) {
      if (error.name === "QuotaExceededError")
        throw Error("quotaExceeded", { cause: error });
      if (["cacheTooLarge", "assetIntegrity"].includes(error.message))
        throw error;
      console.warn("Voice download failed:", error);
      throw Error("voiceLoadFailed", { cause: error });
    }
}
/** Whether listening can start at a sentence without running out: what is ready
 * has to last for as long as the next sentence takes to make. */
export function readyToPlay(book, chapter, sentence, rate = 1, only) {
  const recent = Object.values(book.prepared).slice(-3),
    // Seconds of work for each second that is heard.
    pace = Math.max(0.1, ...recent.map((a) => a.rtf || 0)) * rate;
  let ready = 0;
  for (let c = chapter, s = sentence; c < book.chapters.length;) {
    const text = book.chapters[c].sentences[s];
    if (text === undefined) {
      c++;
      s = 0;
      continue;
    }
    const id = rowId(c, s),
      audio = book.prepared[id];
    if (only && !only.has(id)) {
      s++;
      continue;
    }
    if (!audio)
      // A device that cannot keep up gets a longer start.
      return ready >= (pace < 0.8 ? pace * 1.5 * secondsOf(text) : 30);
    ready += audio.duration || secondsOf(text);
    if (ready >= 30) return true;
    s++;
  }
  return true;
}
const UNREADABLE = new Set([
  "silentAudio",
  "sentenceTooLong",
  "phonemizerFailed",
  "invalidVoice",
  "invalidPause",
  "mixedSampleRates",
]);
/** Narrates one sentence and returns it as a WAV blob. */
export async function renderRow(engine, book, row) {
  const result = await engine.synthesize({
    text: row.text,
    voice: effectiveVoice(book, row),
    cast: book.settings.cast,
    title: titleOf(book, row),
    narrator: book.settings.voice,
    say: sayFor(book, row),
    rest: restAfter(book, row),
  });
  return {
    blob: encodeWav(result.samples, result.sampleRate),
    duration: result.duration,
    lead: result.lead,
    rtf: result.rtf,
  };
}
export class RenderQueue {
  constructor({ store, engine, assets, onChange = () => {} }) {
    this.store = store;
    this.engine = engine;
    this.assets = assets;
    this.onChange = onChange;
    this.state = { status: "idle" };
  }
  emit(patch) {
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }
  /** Makes the audio of a book from a sentence on: all of it, or the next
   * `count` sentences, or those of a summary. */
  async prepare(bookId, chapter = 0, sentence = 0, count = Infinity, only) {
    const book = this.store.get(bookId);
    if (!book || book.deletedAt) throw Error("bookRemoved");
    if (!book.settings.voice) throw Error("voiceUnknown");
    const order = preparationOrder(book, chapter, sentence, only).slice(
      0,
      count,
    );
    if (this.running && this.bookId === bookId) {
      this.order = order;
      this.paused = false;
      return this.running;
    }
    if (this.running) {
      this.pause();
      await this.running;
    }
    this.bookId = bookId;
    this.order = order;
    this.paused = false;
    this.running = this.loop(bookId).finally(() => {
      this.running = null;
    });
    return this.running;
  }
  /** Fetches the voice files a book needs, once. Later runs read the cache. */
  async loadVoices(book) {
    const missing = [];
    for (const id of modelsFor(book))
      if (!(await this.assets.status(id)).ready) missing.push(id);
    if (!missing.length) return;
    this.emit({ status: "loading", voice: { loaded: 0, total: 1 } });
    await loadVoiceFiles(this.assets, missing, ({ loaded, total }) =>
      this.emit({ status: "loading", voice: { loaded, total } }),
    );
  }
  async loop(id) {
    this.emit({
      status: "preparing",
      bookId: id,
      error: null,
      current: null,
      voice: null,
    });
    try {
      const first = this.store.get(id);
      if (first && !first.deletedAt) await this.loadVoices(first);
      this.emit({ status: "preparing", voice: null });
      while (this.order.length && !this.paused) {
        const row = this.order.shift(),
          book = this.store.get(id);
        if (!book || book.deletedAt) break;
        const signature = await signatureFor(book, row);
        if (
          book.prepared[row.id]?.signature === signature &&
          (await this.store.getAudio(book.prepared[row.id].key))
        )
          continue;
        this.emit({
          status: "preparing",
          current: row,
          prepared: Object.keys(book.prepared).length,
          total: sentenceCount(book),
        });
        const { blob, duration, lead, rtf } = await renderRow(
          this.engine,
          book,
          row,
        ).catch((error) => {
          // One sentence the voice cannot read must not stop the book; it
          // becomes a short pause and can be edited and regenerated later.
          if (!UNREADABLE.has(error.message)) throw error;
          console.warn(`Sentence ${row.id} skipped:`, error.message);
          return {
            blob: encodeWav(new Float32Array(12000), 24000),
            duration: 0.5,
            rtf: 0,
          };
        });
        const latest = this.store.get(id);
        if (!latest || latest.deletedAt) break;
        // Edits and casting changes invalidate just their affected signature.
        const latestRow = rowById(latest, row.id);
        if (
          !latestRow ||
          (await signatureFor(latest, latestRow)) !== signature
        ) {
          if (latestRow) this.order.unshift(latestRow);
          continue;
        }
        await this.store.putAudio(id, row.id, signature, blob, {
          duration,
          lead,
          rtf,
        });
        const updated = this.store.get(id);
        if (!updated || updated.deletedAt) break;
        const prepared = Object.values(updated.prepared),
          recent = prepared.slice(-10),
          speed =
            recent.reduce((s, a) => s + (a.rtf || 0), 0) /
            Math.max(1, recent.length);
        // Remaining audio is estimated from the recent sentences' length,
        // without walking the whole book after every sentence.
        const total = sentenceCount(updated),
          average =
            recent.reduce((n, a) => n + (a.duration || 0), 0) /
            Math.max(1, recent.length);
        this.emit({
          prepared: prepared.length,
          total,
          rtf: speed,
          eta: (total - prepared.length) * average * speed,
          updatedBook: updated,
        });
      }
      this.emit({
        status: this.paused ? "paused" : "complete",
        current: null,
        updatedBook: this.store.get(id),
      });
    } catch (error) {
      this.emit({
        status: error.message === "cancelled" ? "paused" : "error",
        error: error.message,
        current: null,
        voice: null,
      });
      if (error.message !== "cancelled") throw error;
    }
  }
  pause() {
    this.paused = true;
  }
  stop(id) {
    if (this.bookId !== id) return;
    this.paused = true;
    this.order = [];
    // Interrupt the sentence being narrated; the next run starts a new worker.
    if (this.running) this.engine.dispose();
  }
  dispose() {
    this.paused = true;
    this.order = [];
    this.engine.dispose();
  }
}
