import { readyToPlay } from "./render";
import { rowAt, rowAfter } from "./library";
// A sleep timer ends by getting quieter for these seconds.
const FADE = 20;
// After a longer pause than this, a sentence starts again from its first word.
const FORGOTTEN = 60000;
// A media element per sentence keeps the source highlight aligned with the file
// that is actually playing. Preparation and playback have independent lifecycles.
export class AudioPlayer {
  constructor({
    store,
    onState = () => {},
    onNeed = () => {},
    audioFactory = () => new Audio(),
  } = {}) {
    this.store = store;
    this.onState = onState;
    // Called with the sentence to make audio from.
    this.onNeed = onNeed;
    this.audio = audioFactory();
    this.generation = 0;
    this.rate = 1;
    this.audio.onended = () => this.next(1, true);
    // The system paused it: a phone call, or headphones that were unplugged.
    this.audio.onpause = () => {
      if (this.state?.status === "playing" && !this.audio.ended) this.pause();
    };
    this.audio.onerror = () => this.emit("error", "invalidAudio");
    this.audio.ontimeupdate = () =>
      this.onState(
        {
          ...this.state,
          time: this.audio.currentTime,
          duration: this.audio.duration || 0,
        },
        true,
      );
  }
  emit(status, error = null) {
    this.state = {
      ...this.state,
      status,
      error,
      bookId: this.bookId,
      row: this.row,
      target: this.target,
      lead: this.lead,
      summary: !!this.only,
      time: this.url ? this.audio.currentTime : 0,
      sleepMinutes: this.sleepMinutes || 0,
    };
    if (navigator.mediaSession)
      navigator.mediaSession.playbackState =
        { idle: "none", paused: "paused", finished: "paused" }[status] ||
        "playing";
    this.onState(this.state);
  }
  /** Waits for a sentence to be made, and asks for it. */
  wait(chapter, sentence) {
    this.target = { chapter, sentence };
    this.emit("buffering");
    this.audio.pause();
    this.onNeed(this.bookId, this.target);
  }
  /** Plays from a sentence on. With `only`, the ids of a summary's
   * sentences, it goes from one of those to the next and the place in the book
   * stays where it is. */
  async start(id, chapter, sentence, only = null) {
    this.stop();
    this.bookId = id;
    this.only = only;
    this.target = { chapter, sentence };
    this.generation++;
    const book = this.store.get(id);
    if (!book || book.deletedAt) return;
    if (readyToPlay(book, chapter, sentence, this.rate, only)) {
      this.onNeed(id, this.target);
      await this.playRow(chapter, sentence);
    } else this.wait(chapter, sentence);
  }
  /** Makes the summary that is playing longer or shorter. */
  resize(only) {
    if (!this.only) return;
    this.only = only;
    const place = this.state.status === "buffering" ? this.target : this.row,
      next =
        place && !only.has(`${place.chapter}:${place.sentence}`)
          ? rowAfter(
              this.store.get(this.bookId),
              place.chapter,
              place.sentence,
              1,
              only,
            )
          : place;
    if (next) this.onNeed(this.bookId, next);
  }
  /** Plays a voice sample in place of the book: one media element cannot play
   * both. A sample still being made is dropped when anything else happens. */
  async preview(make) {
    this.stop();
    const generation = this.generation,
      blob = await make();
    if (generation !== this.generation) return;
    this.url = URL.createObjectURL(blob);
    this.audio.src = this.url;
    this.audio.playbackRate = this.rate;
    try {
      await this.audio.play();
    } catch (error) {
      if (generation === this.generation) throw error;
    }
  }
  stopPreview() {
    if (!this.bookId) this.stop();
  }
  async notifyReady() {
    if (this.notifying) return;
    if (this.state?.status !== "buffering") return;
    const book = this.store.get(this.bookId);
    if (!book || book.deletedAt) {
      this.stop();
      return;
    }
    const { chapter, sentence } = this.target;
    if (readyToPlay(book, chapter, sentence, this.rate, this.only)) {
      this.notifying = true;
      try {
        await this.playRow(chapter, sentence);
      } finally {
        this.notifying = false;
      }
    }
  }
  async playRow(chapter, sentence) {
    const generation = ++this.generation,
      book = this.store.get(this.bookId);
    if (!book || book.deletedAt) return;
    const row = rowAt(book, chapter, sentence);
    if (!row) {
      this.emit("finished");
      return;
    }
    const prepared = book.prepared[row.id];
    const blob = prepared && (await this.store.getAudio(prepared.key));
    if (generation !== this.generation) return;
    if (!blob) {
      // Resuming must wait for this sentence, not replay the previous one.
      this.releaseURL();
      this.wait(chapter, sentence);
      return;
    }
    this.releaseURL();
    this.url = URL.createObjectURL(blob);
    this.audio.src = this.url;
    this.audio.playbackRate = this.rate;
    this.row = row;
    this.lead = prepared.lead || 0;
    await this.place(chapter, sentence);
    if (generation !== this.generation) return;
    this.emit("starting");
    try {
      await this.audio.play();
      if (generation === this.generation) this.emit("playing");
    } catch {
      if (generation === this.generation) this.emit("gesture");
    }
    this.mediaSession(book);
  }
  /** Keeps the place in the book, which a summary does not move. */
  async place(chapter, sentence) {
    if (!this.only)
      await this.store.update(this.bookId, { position: { chapter, sentence } });
  }
  /** Goes to another sentence. `ended` is true when the voice got there itself. */
  async next(delta = 1, ended = false) {
    const book = this.store.get(this.bookId);
    if (!book || book.deletedAt) return;
    const row = this.row
      ? rowAfter(book, this.row.chapter, this.row.sentence, delta, this.only)
      : delta > 0 && rowAfter(book, 0, -1, 1, this.only);
    if (!row) {
      this.emit("finished");
      return;
    }
    if (
      ended &&
      this.sleepMinutes === "section" &&
      row.chapter !== this.row.chapter
    ) {
      // Play goes on from the section that comes next.
      this.asleep();
      this.releaseURL();
      this.row = row;
      this.target = { chapter: row.chapter, sentence: row.sentence };
      await this.place(row.chapter, row.sentence);
      this.emit("paused");
      return;
    }
    await this.playRow(row.chapter, row.sentence);
  }
  pause() {
    this.generation++;
    this.audio.pause();
    this.pausedAt = Date.now();
    this.emit("paused");
  }
  async resume() {
    if (!this.url || !this.row) {
      const book = this.store.get(this.bookId);
      if (!book || book.deletedAt) return;
      const { chapter, sentence } = this.target || book.position;
      return readyToPlay(book, chapter, sentence, this.rate, this.only)
        ? this.playRow(chapter, sentence)
        : this.wait(chapter, sentence);
    }
    const generation = this.generation;
    if (Date.now() - this.pausedAt > FORGOTTEN) this.audio.currentTime = 0;
    try {
      await this.audio.play();
      if (generation === this.generation) this.emit("playing");
    } catch {
      this.emit("gesture");
    }
  }
  setRate(rate) {
    this.rate = Math.min(3, Math.max(0.5, rate));
    this.audio.playbackRate = this.rate;
  }
  seek(seconds) {
    this.audio.currentTime = Math.max(
      0,
      Math.min(this.audio.duration || 0, this.audio.currentTime + seconds),
    );
  }
  /** Pauses after `minutes`, or at the end of the "section"; 0 turns the timer
   * off. Starting another sentence or book keeps the timer running. */
  sleep(minutes) {
    clearTimeout(this.sleepTimer);
    this.audio.volume = 1;
    this.sleepMinutes = minutes;
    this.awake =
      this.row && !this.only ? { ...this.row, id: this.bookId } : null;
    // Some phones do not let a page change the volume; there it just stops.
    const quieter = (left) => {
      this.audio.volume = Math.min(1, left / FADE);
      if (left > 0) this.sleepTimer = setTimeout(() => quieter(left - 1), 1000);
      else {
        this.audio.pause();
        this.asleep();
        this.pause();
      }
    };
    if (minutes > 0)
      this.sleepTimer = setTimeout(
        () => quieter(FADE),
        (minutes * 60 - FADE) * 1000,
      );
    this.emit(this.state?.status || "idle", this.state?.error);
  }
  /** The timer has ended. The book keeps the place where the listener was surely
   * still awake: where the timer was set. */
  asleep() {
    this.sleepMinutes = 0;
    this.audio.volume = 1;
    const { id, chapter, sentence } = this.awake || {};
    if (id && id === this.bookId)
      this.store.update(id, { awakeAt: { chapter, sentence } }).catch(() => {});
  }
  stop() {
    this.generation++;
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    this.releaseURL();
    this.bookId = null;
    this.only = null;
    this.row = null;
    this.emit("idle");
  }
  releaseURL() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
  }
  mediaSession(book) {
    if (!navigator.mediaSession) return;
    if (globalThis.MediaMetadata)
      navigator.mediaSession.metadata = new MediaMetadata({
        title: book.title,
        artist: book.author,
        album: this.row?.title,
        artwork: book.coverBlob ? [{ src: this.store.coverURL(book) }] : [],
      });
    for (const [name, fn] of Object.entries({
      play: () => this.resume(),
      pause: () => this.pause(),
      previoustrack: () => this.next(-1),
      nexttrack: () => this.next(),
      seekbackward: () => this.seek(-10),
      seekforward: () => this.seek(10),
    }))
      try {
        navigator.mediaSession.setActionHandler(name, fn);
      } catch {
        /* Not every platform implements every action. */
      }
  }
  dispose() {
    clearTimeout(this.sleepTimer);
    this.stop();
    if (navigator.mediaSession) {
      navigator.mediaSession.metadata = null;
      for (const name of [
        "play",
        "pause",
        "previoustrack",
        "nexttrack",
        "seekbackward",
        "seekforward",
      ])
        try {
          navigator.mediaSession.setActionHandler(name, null);
        } catch {
          /* Unsupported media action. */
        }
    }
  }
}
