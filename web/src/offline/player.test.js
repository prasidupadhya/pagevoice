import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { AudioPlayer } from "./player";
import { Blob } from "node:buffer";
beforeEach(() => {
  vi.stubGlobal("Blob", Blob);
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:audio"),
      revokeObjectURL: vi.fn(),
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());
function setup() {
  const book = {
    id: "b",
    title: "A book",
    author: "A writer",
    settings: {},
    chapters: [
      {
        title: "Chapter 1",
        sentences: Array.from({ length: 30 }, (_, i) => `Sentence ${i}.`),
      },
    ],
    position: { chapter: 0, sentence: 0 },
    prepared: {},
  };
  const audio = {
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    load: vi.fn(),
    removeAttribute: vi.fn(),
    currentTime: 0,
    duration: 2,
  };
  const store = {
    get: (id) => (id === book.id ? book : undefined),
    getAudio: async () => new Blob(["audio"]),
    update: async (_id, patch) => Object.assign(book, patch),
  };
  const onNeed = vi.fn(),
    player = new AudioPlayer({ store, onNeed, audioFactory: () => audio });
  return { book, audio, store, player, onNeed };
}
it("starts once the audio lasts until the next sentence is made, and only once", async () => {
  const { book, audio, player } = setup();
  // Two seconds of work for each second heard: a long start is needed.
  const slow = { key: "audio", duration: 10, rtf: 2 };
  await player.start("b", 0, 0);
  expect(player.state.status).toBe("buffering");
  book.prepared = { "0:0": slow, "0:1": slow };
  await player.notifyReady();
  expect(audio.play).not.toHaveBeenCalled();
  book.prepared["0:2"] = slow;
  await Promise.all([player.notifyReady(), player.notifyReady()]);
  expect(audio.play).toHaveBeenCalledOnce();
  expect(player.state.status).toBe("playing");
  player.stop();
  // A fast device starts after the first sentence.
  book.prepared = { "0:0": { key: "audio", duration: 2, rtf: 0.3 } };
  await player.start("b", 0, 0);
  expect(player.state.status).toBe("playing");
  player.dispose();
});
it("asks for the sentence it waits for, also when going back before the start", async () => {
  const { book, audio, player, onNeed } = setup();
  book.prepared["0:5"] = { key: "audio", duration: 2, rtf: 0.3 };
  await player.start("b", 0, 5);
  expect(onNeed).toHaveBeenLastCalledWith("b", { chapter: 0, sentence: 5 });
  await player.next(-1);
  expect(player.state.status).toBe("buffering");
  expect(audio.pause).toHaveBeenCalled();
  expect(onNeed).toHaveBeenLastCalledWith("b", { chapter: 0, sentence: 4 });
  book.prepared["0:4"] = book.prepared["0:5"];
  await player.notifyReady();
  expect(player.state.row.id).toBe("0:4");
  player.dispose();
});
it("stops at the end of the section when the sleep timer says so", async () => {
  const { book, player, audio } = setup();
  book.chapters = ["One", "Two"].map((title) => ({
    title,
    sentences: ["A sentence."],
  }));
  const ready = { key: "audio", duration: 2, rtf: 0.3 };
  book.prepared = { "0:0": ready, "1:0": ready };
  player.sleep("section");
  await player.start("b", 0, 0);
  await audio.onended();
  expect(player.state.status).toBe("paused");
  expect(player.state.sleepMinutes).toBe(0);
  expect(book.position).toEqual({ chapter: 1, sentence: 0 });
  // Play goes on with the next section.
  await player.resume();
  expect(player.state.status).toBe("playing");
  expect(player.state.row.id).toBe("1:0");
  player.dispose();
});
it("shows a pause made by the system, and not the end of a sentence", async () => {
  const { book, audio, player } = setup();
  book.prepared["0:0"] = { key: "audio", duration: 2, rtf: 0.3 };
  await player.start("b", 0, 0);
  audio.ended = true;
  audio.onpause();
  expect(player.state.status).toBe("playing");
  audio.ended = false;
  audio.onpause();
  expect(player.state.status).toBe("paused");
  player.dispose();
});
it("pause prevents an in-flight audio load from starting and resume waits for the buffer", async () => {
  const { book, audio, store, player } = setup();
  for (let i = 0; i < 20; i++) book.prepared[`0:${i}`] = { key: "a" };
  let resolve;
  store.getAudio = () => new Promise((r) => (resolve = r));
  const playing = player.start("b", 0, 0);
  await Promise.resolve();
  player.pause();
  resolve(new Blob(["audio"]));
  await playing;
  expect(audio.play).not.toHaveBeenCalled();
  expect(player.state.status).toBe("paused");
  store.getAudio = async () => new Blob(["audio"]);
  await player.resume();
  expect(player.state.status).toBe("playing");
  player.dispose();
});
it("resuming after the buffer ran out waits instead of replaying the last sentence", async () => {
  const { book, audio, player } = setup();
  for (let i = 0; i < 20; i++) book.prepared[`0:${i}`] = { key: "a" };
  await player.start("b", 0, 0);
  delete book.prepared["0:1"];
  await player.next();
  expect(player.state.status).toBe("buffering");
  player.pause();
  await player.resume();
  expect(player.state.status).toBe("buffering");
  expect(audio.play).toHaveBeenCalledOnce();
  player.dispose();
});
it("stop revokes the current object URL and clears media state", async () => {
  const { book, player, audio } = setup();
  book.prepared["0:29"] = { key: "audio" };
  await player.start("b", 0, 29);
  expect(player.state.status).toBe("playing");
  player.stop();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:audio");
  expect(audio.removeAttribute).toHaveBeenCalledWith("src");
  expect(player.bookId).toBeNull();
  expect(player.state.status).toBe("idle");
});
it("the sleep timer survives starting another sentence and pauses when it ends", async () => {
  vi.useFakeTimers();
  try {
    const { book, player } = setup();
    book.prepared["0:29"] = { key: "audio" };
    player.sleep(15);
    expect(player.state.sleepMinutes).toBe(15);
    await player.start("b", 0, 29);
    expect(player.state.sleepMinutes).toBe(15);
    vi.advanceTimersByTime(15 * 60000);
    expect(player.state.status).toBe("paused");
    expect(player.state.sleepMinutes).toBe(0);
    player.dispose();
  } finally {
    vi.useRealTimers();
  }
});
it("time updates are reported apart from state changes", async () => {
  const states = [];
  const { audio, store } = setup();
  const player = new AudioPlayer({
    store,
    audioFactory: () => audio,
    onState: (state, timeOnly) => states.push(!!timeOnly),
  });
  audio.currentTime = 1;
  audio.ontimeupdate();
  expect(states.at(-1)).toBe(true);
  player.pause();
  expect(states.at(-1)).toBe(false);
});
it("never plays a voice sample and the book together", async () => {
  const { book, audio, player } = setup();
  book.prepared["0:0"] = { key: "audio" };
  const sample = async () => new Blob(["sample"]);

  // The sample uses the book's own media element, and stops the book.
  await player.start("b", 0, 0);
  await player.preview(sample);
  expect(audio.play).toHaveBeenCalledTimes(2);
  expect(player.state.status).toBe("idle");
  // Its end does not move the book on.
  await audio.onended();
  expect(audio.play).toHaveBeenCalledTimes(2);

  // A sample still being made is dropped once the book is played.
  let made;
  const pending = player.preview(() => new Promise((r) => (made = r)));
  await player.start("b", 0, 0);
  expect(audio.play).toHaveBeenCalledTimes(3);
  made(await sample());
  await pending;
  expect(audio.play).toHaveBeenCalledTimes(3);
  expect(player.state.status).toBe("playing");

  // Leaving the voices ends a sample but not the book.
  player.stopPreview();
  expect(player.state.status).toBe("playing");
  const left = player.preview(() => new Promise((r) => (made = r)));
  player.stopPreview();
  made(await sample());
  await left;
  expect(audio.play).toHaveBeenCalledTimes(3);
  player.dispose();
});

it("a sleep timer gets quiet first and remembers where it was set", async () => {
  vi.useFakeTimers();
  const { book, audio, player } = setup();
  for (let i = 0; i < 30; i++)
    book.prepared[`0:${i}`] = { key: "a", duration: 9, rtf: 0.1 };
  await player.start("b", 0, 2);
  player.sleep(15);
  await player.next();
  await player.next();
  vi.advanceTimersByTime((15 * 60 - 10) * 1000);
  expect(audio.volume).toBeCloseTo(0.5, 1);
  expect(player.state.status).toBe("playing");
  vi.advanceTimersByTime(11000);
  expect(player.state.status).toBe("paused");
  expect(player.state.sleepMinutes).toBe(0);
  expect(audio.volume).toBe(1);
  expect(book.awakeAt).toEqual({ chapter: 0, sentence: 2 });
  expect(book.position).toEqual({ chapter: 0, sentence: 4 });
  player.dispose();
  vi.useRealTimers();
});

it("starts the sentence again after a long pause, and not after a short one", async () => {
  const { book, audio, player } = setup(),
    now = vi.spyOn(Date, "now").mockReturnValue(0);
  book.prepared["0:0"] = { key: "a", duration: 9, rtf: 0.1 };
  await player.start("b", 0, 0);
  audio.currentTime = 5;
  player.pause();
  now.mockReturnValue(20000);
  await player.resume();
  expect(audio.currentTime).toBe(5);
  player.pause();
  now.mockReturnValue(200000);
  await player.resume();
  expect(audio.currentTime).toBe(0);
  player.dispose();
  now.mockRestore();
});

it("plays a summary from one of its sentences to the next, and keeps the place in the book", async () => {
  const { book, player, onNeed } = setup();
  for (let i = 0; i < 30; i++)
    book.prepared[`0:${i}`] = { key: "a", duration: 9, rtf: 0.1 };
  book.position = { chapter: 0, sentence: 7 };
  await player.start("b", 0, 3, new Set(["0:3", "0:12", "0:20"]));
  expect(player.state).toMatchObject({ status: "playing", summary: true });
  await player.next(1, true);
  expect(player.state.row.id).toBe("0:12");
  await player.next(-1);
  expect(player.state.row.id).toBe("0:3");
  // Less time: the sentence being read is finished, then the next one left.
  onNeed.mockClear();
  player.resize(new Set(["0:20"]));
  expect(onNeed).toHaveBeenCalledWith(
    "b",
    expect.objectContaining({ id: "0:20" }),
  );
  await player.next(1, true);
  expect(player.state.row.id).toBe("0:20");
  await player.next(1, true);
  expect(player.state.status).toBe("finished");
  expect(book.position).toEqual({ chapter: 0, sentence: 7 });
  player.stop();
  expect(player.state.summary).toBe(false);
});
