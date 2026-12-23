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

/** Paragraph starts after one sentence is replaced by `count` sentences. */
export const shiftParagraphs = (paragraphs, sentence, count) =>
  paragraphs?.map((s) => (s > sentence ? s + count - 1 : s));
