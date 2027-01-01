/** Goes up when books are read in better. Older ones can then be read again. */
export const STRUCTURE = 2;

// A section stores its sentences in one list, and `paragraphs`: the index of the
// first sentence of each paragraph.

// Books saved before paragraphs were kept, and PDFs that show none, are set in
// even blocks so that a page still reads as prose.
const BLOCK = 5;

/** The section's paragraphs as [first, end) ranges of sentences. */
export function paragraphsOf({ sentences, paragraphs = [] }) {
  const starts = paragraphs.filter((s) => s > 0 && s < sentences.length),
    all = [0, ...starts, sentences.length];
  return all.slice(1).flatMap((end, i) => {
    const size = starts.length ? end - all[i] : BLOCK,
      ranges = [];
    for (let first = all[i]; first < end; first += size)
      ranges.push([first, Math.min(end, first + size)]);
    return ranges;
  });
}

/** The section's pictures by the index of the paragraph they stand above. Those
 * below the last paragraph come after it. */
export function picturesOf({ images = [] }, paragraphs) {
  const places = new Map();
  for (const image of images) {
    const found = paragraphs.findIndex(([, end]) => image.before < end),
      place = found < 0 ? paragraphs.length : found;
    places.set(place, [...(places.get(place) || []), image]);
  }
  return places;
}

/** Finds a place of a book in a new reading of it: the sentence with the same
 * letters, or else the one after it, nearest to where it was. */
export function placeFinder(before, after) {
  const list = (chapters) =>
      chapters.flatMap(({ sentences }, chapter) =>
        sentences.map((text, sentence) => ({
          chapter,
          sentence,
          letters: text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""),
        })),
      ),
    old = list(before),
    now = list(after),
    found = new Map();
  now.forEach(({ letters }, i) =>
    found.set(letters, [...(found.get(letters) || []), i]),
  );
  return ({ chapter, sentence }) => {
    const at = Math.max(
        0,
        old.findIndex((s) => s.chapter === chapter && s.sentence === sentence),
      ),
      expected = Math.floor((at / old.length) * now.length);
    const same = old
      .slice(at, at + 20)
      .find(({ letters }) => letters && found.has(letters));
    const [index] = same
      ? found
          .get(same.letters)
          .toSorted((a, b) => Math.abs(a - expected) - Math.abs(b - expected))
      : [expected];
    return { chapter: now[index].chapter, sentence: now[index].sentence };
  };
}

/** A section's text with one sentence replaced by others. */
export function replaceSentence(section, sentence, lines) {
  const shift = (s) => (s > sentence ? s + lines.length - 1 : s);
  return {
    ...section,
    sentences: section.sentences.toSpliced(sentence, 1, ...lines),
    paragraphs: section.paragraphs?.map(shift),
    images: section.images?.map((image) => ({
      ...image,
      before: shift(image.before),
    })),
  };
}
