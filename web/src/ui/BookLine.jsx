import { useMemo, useState } from "react";

/** The whole book as one line, a length for each section. The thumb is the
 * reading position; moving it goes to that sentence. */
export default function BookLine({ book, row, t, onSeek }) {
  const [drag, setDrag] = useState(null);
  const { sections, total } = useMemo(() => {
    let start = 0;
    const sections = book.chapters.map(({ title, sentences }) => {
      const section = { title, start, length: sentences.length };
      start += sentences.length;
      return section;
    });
    return { sections, total: start };
  }, [book.chapters]);
  // Prepared sentences run on from where listening started in a section.
  const ready = useMemo(() => {
    const ranges = [];
    for (const id in book.prepared) {
      const [chapter, sentence] = id.split(":").map(Number),
        range = (ranges[chapter] ||= { first: sentence, count: 0 });
      range.first = Math.min(range.first, sentence);
      range.count++;
    }
    return ranges;
  }, [book.prepared]);
  const at = drag ?? (sections[row.chapter]?.start || 0) + row.sentence,
    chapter = Math.max(
      0,
      sections.findLastIndex((s) => s.length && s.start <= at),
    ),
    section = sections[chapter],
    sentence = at - section.start,
    percent = (part, whole) => `${(100 * part) / Math.max(1, whole)}%`;
  const commit = () => {
    if (drag === null) return;
    setDrag(null);
    onSeek(chapter, sentence);
  };
  return (
    <div
      className="book-line"
      style={{ "--at": percent(at, total - 1) }}
      data-dense={sections.length > 80 || undefined}
    >
      <div className="book-line-track" aria-hidden="true">
        {sections.map((s, i) => (
          <span key={i} style={{ flexGrow: s.length }}>
            {ready[i] && (
              <i
                className="is-ready"
                style={{
                  left: percent(ready[i].first, s.length),
                  width: percent(ready[i].count, s.length),
                }}
              />
            )}
            {at > s.start && (
              <i
                className="is-read"
                style={{
                  width: percent(Math.min(at - s.start, s.length), s.length),
                }}
              />
            )}
          </span>
        ))}
      </div>
      {drag !== null && (
        <span className="book-line-label" aria-hidden="true">
          {section.title}
        </span>
      )}
      <input
        type="range"
        min="0"
        max={Math.max(0, total - 1)}
        value={at}
        aria-label={t("bookPosition")}
        aria-valuetext={`${section.title} · ${t("sentenceOf", {
          current: sentence + 1,
          total: section.length,
        })}`}
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
    </div>
  );
}
