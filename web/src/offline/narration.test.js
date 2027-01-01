import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { Blob } from "node:buffer";
import {
  VOICES,
  LocalEngine,
  defaultVoice,
  modelFor,
  voiceById,
} from "./engines";
import { encodeWav, speechParts } from "./audio";
import {
  RenderQueue,
  signatureFor,
  modelsFor,
  readyToPlay,
  renderRow,
} from "./render";
import { MODEL_GROUPS } from "./assets";
import { voicesFor } from "./voices";
import { migratedSettings, rowById } from "./library";

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("Blob", Blob);
});
afterEach(() => vi.unstubAllGlobals());

const book = (patch = {}) => ({
  id: "b",
  language: "en",
  settings: { engine: "local", voice: "hadley", cast: {} },
  characters: { speakers: {}, characters: [] },
  chapters: [{ title: "One", sentences: ["Hello there.", "A second line."] }],
  prepared: {},
  ...patch,
});

it("offers on-device voices for every book language, each with pinned files", () => {
  expect(voicesFor(VOICES, "en").length).toBe(9);
  // Every other language has voices of both kinds, and the first is the default.
  for (const [language, first] of Object.entries({
    es: "elena",
    fr: "nicolas",
    de: "mia",
    it: "francesca",
    pt: "larissa",
  })) {
    const voices = voicesFor(VOICES, language);
    expect(defaultVoice(language)).toBe(first);
    expect(new Set(voices.map((v) => v.gender)).size).toBe(2);
    expect(voices.every((v) => v.model === `kitten-${language}`)).toBe(true);
  }
  expect(defaultVoice("en")).toBe("hadley");
  expect(defaultVoice("nl")).toBe("");
  // The English voices are a file each; the others are in their model's pack.
  for (const v of voicesFor(VOICES, "en"))
    expect(MODEL_GROUPS.phonon.files.some((f) => f.path?.includes(v.id))).toBe(
      true,
    );
  expect(Object.keys(MODEL_GROUPS)).toEqual([
    "phonon",
    "kitten-es",
    "kitten-fr",
    "kitten-de",
    "kitten-it",
    "kitten-pt",
    "kitten-ru",
    "kitten-hi",
    "juneli",
    "ocr",
  ]);
});

it("reads books saved with a replaced voice in the closest current one", () => {
  expect(voiceById("af_heart").id).toBe("hadley");
  expect(voiceById("ef_dora").id).toBe("elena");
  expect(modelFor("sharvard:1")).toBe("kitten-es");
  const settings = {
    engine: "local",
    voice: "bm_george",
    cast: { Ana: "af_bella", Tom: "hugh" },
    buffer: 20,
  };
  expect(migratedSettings({ language: "en", settings })).toEqual({
    ...settings,
    voice: "hugh",
    cast: { Ana: "harper", Tom: "hugh" },
  });
  expect(
    migratedSettings({
      language: "en",
      settings: { ...settings, voice: "hugh", cast: {} },
    }),
  ).toBeUndefined();
});

it("encodes 16-bit mono WAV that browsers can play", async () => {
  const blob = encodeWav(Float32Array.of(0, 1, -1, 2), 24000);
  const view = new DataView(await blob.arrayBuffer());
  expect(blob.type).toBe("audio/wav");
  expect(view.byteLength).toBe(44 + 8);
  expect(view.getUint32(24, true)).toBe(24000);
  expect(view.getInt16(46, true)).toBe(32767);
  expect(view.getInt16(48, true)).toBe(-32768);
  // Out-of-range samples are clipped, not wrapped.
  expect(view.getInt16(50, true)).toBe(32767);
  expect(() => encodeWav(new Float32Array(10), 100)).toThrow("invalidAudio");
});

it("reads pause and voice marks, and skips parts with nothing to say", () => {
  expect(
    speechParts("Hi [pause:1] there [voice:Ann]friend[/voice]!", "hadley", {
      Ann: "bryony",
    }),
  ).toEqual([
    { text: "Hi ", voice: "hadley" },
    { pause: 1 },
    { text: " there ", voice: "hadley" },
    { text: "friend", voice: "bryony" },
  ]);
  expect(speechParts("* * *", "hadley")).toEqual([]);
  expect(() => speechParts("[pause:99]", "hadley")).toThrow("invalidPause");
});

it("changes a sentence's signature only when what is spoken changes", async () => {
  const a = book(),
    row = { id: "0:0", text: "Hello there." };
  const base = await signatureFor(a, row);
  expect(await signatureFor(book(), row)).toBe(base);
  expect(
    await signatureFor(
      book({ settings: { ...a.settings, voice: "easton" } }),
      row,
    ),
  ).not.toBe(base);
  expect(
    await signatureFor(book({ settings: { ...a.settings, buffer: 40 } }), row),
  ).toBe(base);
});

it("knows which voice files a book needs, including cast voices", () => {
  expect(modelsFor(book())).toEqual(["phonon"]);
  expect(
    modelsFor(
      book({
        language: "es",
        settings: {
          voice: "ef_dora",
          cast: { Ana: "em_alex" },
          buffer: 5,
        },
      }),
    ),
  ).toEqual(["kitten-es"]);
});

it("starts with what the device's speed needs", () => {
  const b = book(),
    ready = (duration, rtf) => ({ duration, rtf });
  expect(readyToPlay(b, 0, 0)).toBe(false);
  b.prepared = { "0:0": ready(2, 0.3) };
  expect(readyToPlay(b, 0, 0)).toBe(true);
  // At twice the speed there is half the time to make the next sentence.
  b.chapters[0].sentences[1] = "A much longer sentence. ".repeat(4);
  expect(readyToPlay(b, 0, 0, 0.5)).toBe(true);
  expect(readyToPlay(b, 0, 0, 2)).toBe(false);
  // Everything up to the end of the book is always enough.
  b.prepared["0:1"] = ready(1, 5);
  expect(readyToPlay(b, 0, 0)).toBe(true);
});

it("reads a section's title first, rests between paragraphs, and says names as asked", async () => {
  const b = book({
      chapters: [
        {
          title: "I. Hermione",
          sentences: ["One.", "Two."],
          paragraphs: [0, 1],
        },
        { title: "Section 2", sentences: ["Hermione left."] },
      ],
    }),
    asked = [],
    engine = {
      synthesize: async (options) => {
        asked.push(options);
        return { samples: new Float32Array(10), sampleRate: 24000 };
      },
    };
  b.settings.say = { Hermione: "Her-my-oh-nee", Ron: "Ronn" };
  for (const id of ["0:0", "0:1", "1:0"])
    await renderRow(engine, b, rowById(b, id));
  // A number the app gave a section is not a title.
  expect(asked.map((o) => o.title)).toEqual([
    "I. Hermione.",
    undefined,
    undefined,
  ]);
  expect(asked.map((o) => o.rest)).toEqual([0.4, 1.2, 1.2]);
  expect(asked[2].say).toEqual([["Hermione", "Her-my-oh-nee"]]);
  expect(asked[1].say).toBeUndefined();
  // Only the sentences with the word are made again.
  const before = await signatureFor(b, rowById(b, "0:1"));
  b.settings.say = {};
  expect(await signatureFor(b, rowById(b, "0:1"))).toBe(before);
});

it("the engine client sends text only to its own worker and reports failures plainly", async () => {
  const posted = [];
  const worker = {
    postMessage: (m) => {
      posted.push(m);
      queueMicrotask(() =>
        worker.onmessage({
          data:
            m.options.text === "bad"
              ? { id: m.id, error: "silentAudio" }
              : {
                  id: m.id,
                  result: { samples: new Float32Array(4), sampleRate: 24000 },
                },
        }),
      );
    },
    terminate: vi.fn(),
  };
  const engine = new LocalEngine({ workerFactory: () => worker });
  const result = await engine.synthesize({ text: "Hi.", voice: "hadley" });
  expect(result.sampleRate).toBe(24000);
  expect(posted[0].options).toEqual({
    text: "Hi.",
    voice: "hadley",
  });
  await expect(
    engine.synthesize({ text: "bad", voice: "hadley" }),
  ).rejects.toThrow("silentAudio");
  await expect(engine.synthesize({ text: "x", voice: "nope" })).rejects.toThrow(
    "voiceUnknown",
  );
  expect(voiceById("nope")).toBeUndefined();
});

it("fetches the voice once, then prepares every sentence as WAV", async () => {
  const b = book(),
    stored = {};
  const store = {
    get: () => b,
    getAudio: async (key) => stored[key],
    putAudio: async (id, row, signature, blob, details) => {
      const key = `${id}/${row}/${signature}`;
      stored[key] = blob;
      b.prepared = { ...b.prepared, [row]: { key, signature, ...details } };
    },
  };
  let ready = false;
  const assets = {
    status: async () => ({ ready }),
    ensure: vi.fn(async (id, progress) => {
      progress({ loaded: 50, total: 100 });
      ready = true;
    }),
  };
  const engine = {
    synthesize: vi.fn(async () => ({
      samples: new Float32Array(2400),
      sampleRate: 24000,
      duration: 0.1,
      rtf: 0.5,
    })),
    dispose: vi.fn(),
  };
  const states = [];
  const queue = new RenderQueue({
    store,
    engine,
    assets,
    onChange: (s) => states.push({ ...s }),
  });
  await queue.prepare("b");
  expect(assets.ensure).toHaveBeenCalledTimes(1);
  expect(
    states.some((s) => s.status === "loading" && s.voice?.loaded === 50),
  ).toBe(true);
  expect(Object.keys(b.prepared).sort()).toEqual(["0:0", "0:1"]);
  expect(Object.values(stored).every((blob) => blob.type === "audio/wav")).toBe(
    true,
  );
  expect(states.at(-1).status).toBe("complete");
  // A second run reuses the cached voice and the stored audio.
  await queue.prepare("b");
  expect(assets.ensure).toHaveBeenCalledTimes(1);
  expect(engine.synthesize).toHaveBeenCalledTimes(2);
});

it("a voice that cannot be fetched becomes a message the reader can act on", async () => {
  const b = book();
  const queue = new RenderQueue({
    store: { get: () => b },
    engine: { dispose: vi.fn() },
    assets: {
      status: async () => ({ ready: false }),
      ensure: async () => {
        throw new TypeError("Failed to fetch");
      },
    },
  });
  await expect(queue.prepare("b")).rejects.toThrow("voiceLoadFailed");
  expect(queue.state.status).toBe("error");
});

it("a sentence the voice cannot read becomes a short pause instead of stopping the book", async () => {
  const b = book(),
    stored = {};
  const store = {
    get: () => b,
    getAudio: async (key) => stored[key],
    putAudio: async (id, row, signature, blob, details) => {
      stored[row] = blob;
      b.prepared = {
        ...b.prepared,
        [row]: { key: row, signature, ...details },
      };
    },
  };
  const engine = {
    synthesize: vi.fn(async ({ text }) => {
      if (text === "Hello there.") throw Error("silentAudio");
      return { samples: new Float32Array(10), sampleRate: 24000, duration: 1 };
    }),
    dispose: vi.fn(),
  };
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const queue = new RenderQueue({
    store,
    engine,
    assets: { status: async () => ({ ready: true }) },
  });
  await queue.prepare("b");
  expect(Object.keys(b.prepared).sort()).toEqual(["0:0", "0:1"]);
  expect(b.prepared["0:0"].duration).toBe(0.5);
  expect(queue.state.status).toBe("complete");
  warn.mockRestore();
});

it("steps between sentences across sections, skipping empty ones", async () => {
  const { rowAfter, rowAt } = await import("./library");
  const b = book({
    chapters: [
      { title: "A", sentences: ["a1", "a2"] },
      { title: "Empty", sentences: [] },
      { title: "C", sentences: ["c1"] },
    ],
  });
  expect(rowAfter(b, 0, 1, 1).id).toBe("2:0");
  expect(rowAfter(b, 2, 0, -1).id).toBe("0:1");
  expect(rowAfter(b, 2, 0, 1)).toBeUndefined();
  expect(rowAfter(b, 0, 0, -1)).toBeUndefined();
  expect(rowAt(b, 1, 0)).toBeUndefined();
});
