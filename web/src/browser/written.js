import { secondsOf } from "../offline/format";
import { paragraphsOf } from "./paragraphs";

// A summary in new words, written passage by passage. A book keeps it as `written`:
// for each section the passages that are done, with the sentences about them.

/** The languages it writes well enough. */
export const WRITTEN = {
  en: "English",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
};
// Letters in a passage, about: a longer one is told less well.
const PASSAGE = 2800;

/** A section in passages of whole paragraphs, as the first sentence of each and
 * the one after its last. */
export function passagesOf(section) {
  const passages = [];
  let length = 0;
  for (const [sentence, end] of paragraphsOf(section)) {
    const letters = section.sentences.slice(sentence, end).join(" ").length,
      last = passages.at(-1);
    if (last && length + letters / 2 < PASSAGE) {
      last.end = end;
      length += letters;
    } else {
      passages.push({ sentence, end });
      length = letters;
    }
  }
  return passages;
}

/** What the model has written about some sections: each with its title and its
 * parts. A part knows where in the book it is about, and its sentences are
 * numbered through the section. Nothing is told beyond the place `until`. */
export function writtenIn({ written, chapters }, sections, until) {
  return sections.flatMap((chapter) => {
    let n = 0;
    const parts = (written?.[chapter] || [])
      .filter(
        ({ end, text }) =>
          text.length && (chapter !== until?.chapter || end <= until.sentence),
      )
      .map(({ sentence, text }) => ({
        sentence,
        sentences: text.map((text) => ({ text, n: n++ })),
      }));
    return parts.length
      ? [{ chapter, title: chapters[chapter].title, parts }]
      : [];
  });
}
/** The same as the sections of a book, to be read aloud. */
export const spokenSections = (written) =>
  written.map(({ title, parts }) => ({
    title,
    sentences: parts.flatMap(({ sentences }) => sentences.map((s) => s.text)),
  }));
export const secondsIn = (written) =>
  spokenSections(written)
    .flatMap(({ sentences }) => sentences)
    .reduce((n, text) => n + secondsOf(text), 0);
