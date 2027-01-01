// Reading a backup. The file may come from anywhere, so it is treated as data
// from a stranger: nothing in it is run or shown as HTML, every entry is measured
// while it is unpacked and compared with its checksum, only the fields below are
// kept, and a file is kept only if its first bytes are those of its kind.
import { analyzeSections } from "../browser/analysis";

export const BACKUP_LIMIT = 512 * 1024 * 1024;
export const BACKUP_ENTRIES = 50000;
// JSZip is only needed for backups, so it stays out of the startup bundle.
export const loadZip = async () => (await import("jszip")).default;

const invalid = () => {
  throw new Error("invalidBackup");
};
const only = (test) => (value) => (test(value) ? value : invalid());
const text = only((v) => typeof v === "string"),
  number = only(Number.isFinite),
  flag = only((v) => typeof v === "boolean"),
  index = only((v) => Number.isInteger(v) && v >= 0),
  rowName = only((v) => /^\d+:\d+$/u.test(v)),
  list = (shape) => (value) =>
    Array.isArray(value) ? value.map((v) => shape(v)) : invalid(),
  object = only((v) => v && typeof v === "object" && !Array.isArray(v)),
  table =
    (shape, name = text) =>
    (value) =>
      Object.fromEntries(
        Object.entries(object(value)).map(([k, v]) => [name(k), shape(v)]),
      );
/** Copies the known fields. A wrong field makes the backup invalid when it is
 * needed, and is left out when it is not. */
const record = (needed, optional) => (value) => {
  object(value);
  const copy = {};
  for (const [name, shape] of Object.entries(needed))
    copy[name] = shape(value[name]);
  for (const [name, shape] of Object.entries(optional))
    if (value[name] !== undefined && value[name] !== null)
      try {
        copy[name] = shape(value[name]);
      } catch {
        /* Left out. */
      }
  return copy;
};
const backupBook = record(
  {
    id: only((v) => /^[\w-]{1,80}$/u.test(v)),
    title: text,
    language: only((v) => /^[a-z]{2,3}$/u.test(v)),
    chapters: only((v) => v?.length > 0 && Array.isArray(v)),
  },
  {
    author: text,
    format: text,
    filename: text,
    pageCount: index,
    sourceSize: index,
    archiveEntries: index,
    created: number,
    lastOpened: number,
    startChapter: index,
    structure: index,
    named: flag,
    position: record({ chapter: index, sentence: index }, {}),
    bookmarks: list(rowName),
    warnings: list(record({ text }, { page: index })),
    languageDetection: record(
      {},
      {
        language: text,
        source: text,
        confidence: text,
        review: flag,
        scores: table(number),
        metadata: text,
        metadata_mismatch: flag,
      },
    ),
    characters: record(
      {
        characters: list(
          record(
            { name: text, count: index },
            {
              source: text,
              first: record({ chapter: index, sentence: index }, {}),
            },
          ),
        ),
        speakers: table(text, rowName),
      },
      {},
    ),
    manualSpeakers: table(text, rowName),
    written: table(
      list(record({ sentence: index, end: index, text: list(text) }, {})),
      only((v) => /^\d{1,6}$/u.test(v)),
    ),
    settings: record(
      { engine: text, voice: text, cast: table(text) },
      { say: table(text) },
    ),
  },
);
const backupChapter = record(
  { title: text, sentences: list(text) },
  {
    source: text,
    evidence: text,
    role: text,
    reviewedKind: only((v) =>
      ["chapter", "front_matter", "back_matter", "unclassified"].includes(v),
    ),
    part: text,
    paragraphs: list(index),
    images: list(
      record({ path: text, before: index }, { alt: text, caption: text }),
    ),
    warnings: list(text),
  },
);
const backupAudio = record(
  { key: text, signature: only((v) => /^[a-f\d]{64}$/u.test(v)) },
  { duration: number, lead: number, rtf: number },
);

function readBook(value) {
  const book = backupBook(value);
  book.chapters = book.chapters.map(backupChapter);
  const exists = ({ chapter, sentence }) =>
    book.chapters[chapter]?.sentences[sentence] !== undefined;
  if (!(book.startChapter < book.chapters.length)) delete book.startChapter;
  if (book.position && !exists(book.position)) delete book.position;
  book.bookmarks = book.bookmarks?.filter((id) => {
    const [chapter, sentence] = id.split(":");
    return exists({ chapter, sentence });
  });
  // Worked out from the text again rather than taken from the file.
  book.analysis = analyzeSections(book);
  book.prepared = table(backupAudio, rowName)(value.prepared ?? {});
  for (const [row, audio] of Object.entries(book.prepared))
    if (audio.key !== `${book.id}/${row}/${audio.signature}`) invalid();
  return book;
}

const KINDS = {
  cover: [
    [/^\x89PNG/u, "image/png"],
    [/^\xff\xd8\xff/u, "image/jpeg"],
    [/^GIF8/u, "image/gif"],
    [/^RIFF.{4}WEBP/su, "image/webp"],
    [/^.{4}ftypavi[fs]/su, "image/avif"],
  ],
  source: [
    [/^%PDF-/u, "application/pdf"],
    [/^PK\p{Cc}{2}/u, "application/zip"],
  ],
  // Text has no mark of its own, but other files have control characters.
  text: [[/^(?:\P{Cc}|[\t\n\f\r\x80-\x9f])+$/u, "text/plain"]],
  audio: [[/^RIFF.{4}WAVE/su, "audio/wav"]],
};
/** The file with the type its first bytes show, or undefined for another kind. */
async function ofKind(kind, blob) {
  const start = String.fromCharCode(
      ...new Uint8Array(await blob.slice(0, 1024).arrayBuffer()),
    ),
    type = KINDS[kind].find(([pattern]) => pattern.test(start))?.[1];
  return type && blob.slice(0, blob.size, type);
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++)
    n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

/** Checks a backup and returns its books, with a function that unpacks a file of
 * one kind when the book is added. */
export async function readBackup(file, limit = BACKUP_LIMIT) {
  if (file.size > limit) throw new Error("backupLimit");
  const JSZip = await loadZip(),
    zip = await JSZip.loadAsync(await file.arrayBuffer()).catch(invalid);
  if (Object.keys(zip.files).length > BACKUP_ENTRIES)
    throw new Error("backupLimit");
  let left = limit;
  const unpack = (entry) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      let crc = -1;
      const stream = entry.internalStream("uint8array");
      stream
        .on("data", (chunk) => {
          // The sizes written in the file may be wrong, so count what comes out.
          left -= chunk.length;
          if (left < 0) {
            stream.pause();
            reject(new Error("backupLimit"));
            return;
          }
          for (const byte of chunk) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8);
          chunks.push(chunk);
        })
        .on("error", () => reject(new Error("damagedBackup")))
        .on("end", () =>
          (crc ^ -1) >>> 0 === entry._data.crc32 >>> 0
            ? resolve(new Blob(chunks))
            : reject(new Error("damagedBackup")),
        )
        .resume();
    });
  // Safari unpacks a downloaded ZIP; packing the folder again puts its name first.
  const manifest = Object.keys(zip.files).find((name) =>
    /^(?:(?!__MACOSX)[^/]+\/)?library\.json$/u.test(name),
  );
  if (!manifest) invalid();
  const folder = manifest.slice(0, -"library.json".length);
  const json = await new Response(await unpack(zip.file(manifest))).text();
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    invalid();
  }
  if (
    data?.version !== 1 ||
    !Array.isArray(data.books) ||
    data.books.length > 1000
  )
    invalid();
  return {
    books: data.books.map(readBook),
    async read(kind, path) {
      const entry = zip.file(folder + path);
      return entry ? ofKind(kind, await unpack(entry)) : undefined;
    },
  };
}
