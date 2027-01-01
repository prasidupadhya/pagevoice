import { splitSentences } from "./sentences";

export const MAX_TEXT_CHARS = 30_000_000;

// Stands between a large initial and the letters after it.
export const INITIAL = "\u2060";

export class ReaderError extends Error {
  constructor(code, message = "") {
    super(message || code);
    this.name = "ReaderError";
    this.code = code;
  }
}

export const clean = (value) =>
  String(value || "")
    .normalize("NFC")
    // Soft hyphens, and characters a PDF has no letter for.
    .replace(/\u00ad|(?!\s)\p{Cc}|\ufffd/gu, "")
    .replace(/\s+/gu, " ")
    .trim();

/** The sentences of a list of paragraphs, with the index of each paragraph's
 * first one. */
export function splitParagraphs(texts, language) {
  const sentences = [],
    paragraphs = [];
  for (const text of texts) {
    paragraphs.push(sentences.length);
    sentences.push(...splitSentences(text, language));
  }
  return { sentences, paragraphs };
}

/** How often each way of writing a word is used, by the word in lower case. */
export function wordForms(texts) {
  const forms = new Map();
  for (const text of texts)
    for (const [word] of text.matchAll(/[\p{L}\p{M}]+/gu)) {
      const key = word.toLowerCase();
      if (!forms.has(key)) forms.set(key, new Map());
      const counts = forms.get(key);
      counts.set(word, (counts.get(word) || 0) + 1);
    }
  return forms;
}

// Words in capitals at the start of a text that goes on in small letters.
const CAPITALS = /^(?:[^\p{L}]*\p{Lu}[\p{Lu}\p{M}]*(?![\p{L}\p{M}]))+/u;

/** Sets the capitals that open a chapter, as in "IT WAS the best", in the way the
 * rest of the book writes those words, and completes words that begin with a
 * large initial. */
export function setOpenings(chapters) {
  const isOpening = (text, i) =>
      text.includes(INITIAL) ||
      (i === 0 &&
        /\p{Ll}/u.test(text) &&
        /\p{Lu}{2}/u.test(text.match(CAPITALS)?.[0])),
    openings = chapters.filter(({ blocks }) => blocks.some(isOpening));
  if (!openings.length) return;
  const forms = wordForms(
      chapters.flatMap(({ blocks }) =>
        blocks.filter((text, i) => !isOpening(text, i)),
      ),
    ),
    known = (word) => forms.has(word.toLowerCase()),
    usual = (word) =>
      [...(forms.get(word.toLowerCase()) || [])].sort(
        (a, b) => b[1] - a[1],
      )[0]?.[0] || word.toLowerCase();
  const set = (text) => {
    const whole = text.replace(
        new RegExp(`(\\p{L})${INITIAL}([\\p{L}\\p{M}]*)`, "gu"),
        // "A" and "LARGE" are two words, "A" and "LICE" are one.
        (_, initial, rest) =>
          initial + (known(rest) && !known(initial + rest) ? " " : "") + rest,
      ),
      capitals = whole.match(CAPITALS)?.[0] || "";
    if (!/\p{Lu}{2}/u.test(capitals) || !/\p{Ll}/u.test(whole)) return whole;
    return (
      capitals
        .replace(/[\p{L}\p{M}]+/gu, usual)
        .replace(/\p{L}/u, (letter) => letter.toUpperCase()) +
      whole.slice(capitals.length)
    );
  };
  for (const chapter of openings)
    chapter.blocks = chapter.blocks.map((text, i) =>
      isOpening(text, i) ? set(text) : text,
    );
}
