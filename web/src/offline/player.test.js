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
    settings: { buffer: 20 },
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
  const player = new AudioPlayer({ store, audioFactory: () => audio });
  return { book, audio, store, player };
}
it("waits for 20 consecutive ready sentences and plays only once when notifications overlap", async () => {
  const { book, audio, player } = setup();
  await player.start("b", 0, 0);
  expect(player.state.status).toBe("buffering");
  for (let i = 0; i < 19; i++) book.prepared[`0:${i}`] = { key: "audio" };
  await player.notifyReady();
  expect(audio.play).not.toHaveBeenCalled();
  book.prepared["0:19"] = { key: "audio" };
  await Promise.all([player.notifyReady(), player.notifyReady()]);
  expect(audio.play).toHaveBeenCalledOnce();
  expect(player.state.status).toBe("playing");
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
  book.settings.buffer = 1;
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
