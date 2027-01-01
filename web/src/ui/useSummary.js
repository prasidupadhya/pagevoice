import { useEffect, useMemo, useRef, useState } from "react";
import { rowId } from "../offline/library";

// Minutes on offer. Who has more time than the last can read the book.
const MINUTES = [1, 2, 3, 4, 5, 7, 10, 15, 20, 30, 45, 60, 90, 120];
// Fewer sentences than this before the place in the book need no reminder.
const WORTH_TELLING = 20;

/** The summary of a section, of what has been read, or of the book, for the time
 * there is. The sentences are chosen in a worker once `open` has been true. */
export function useSummary({ book, chapter, rate, open }) {
  const [scope, setScope] = useState("chapter"),
    [time, setTime] = useState(2),
    [opened, setOpened] = useState(open),
    [result, setResult] = useState({});
  const worker = useRef(null),
    { chapters, language, analysis, position } = book;
  if (open && !opened) setOpened(true);
  const read =
      chapters
        .slice(book.startChapter || 0, position.chapter)
        .reduce((n, c) => n + c.sentences.length, 0) + position.sentence,
    scopes = [
      "chapter",
      ...(read >= WORTH_TELLING ? ["sofar"] : []),
      ...(chapters.length > 1 ? ["book"] : []),
    ],
    chosen = scopes.includes(scope) ? scope : "chapter",
    key = JSON.stringify(
      { chapter: { chapter }, sofar: { until: position }, book: {} }[chosen],
    );
  useEffect(() => {
    if (!opened) return;
    worker.current = new Worker(
      new URL("../browser/summary.worker.js", import.meta.url),
      { type: "module" },
    );
    worker.current.onmessage = ({ data }) => setResult(data);
    worker.current.postMessage({ book: { language, chapters, analysis } });
    setResult({});
    return () => worker.current.terminate();
  }, [opened, language, chapters, analysis]);
  useEffect(() => {
    if (opened && open) worker.current.postMessage({ key });
  }, [opened, open, key, language, chapters, analysis]);

  const ready = result.key === key,
    order = ready ? result.order : undefined,
    // Two thirds of a text are no summary of it.
    steps = useMemo(() => {
      const total = (order || []).reduce((n, s) => n + s.seconds, 0) / rate;
      return MINUTES.filter((n) => n * 60 < total * 0.6);
    }, [order, rate]),
    step = Math.max(
      0,
      steps.findLastIndex((n) => n <= time),
    ),
    minutes = steps[step],
    rows = useMemo(() => {
      if (!minutes) return [];
      let spent = 0;
      const end = order.findIndex(
        (s) => (spent += s.seconds / rate) > minutes * 60,
      );
      return order
        .slice(0, Math.max(1, end))
        .sort((a, b) => a.chapter - b.chapter || a.sentence - b.sentence)
        .map((s) => ({ ...s, id: rowId(s.chapter, s.sentence) }));
    }, [order, minutes, rate]),
    only = useMemo(() => new Set(rows.map((s) => s.id)), [rows]);
  return {
    scope: chosen,
    scopes,
    setScope,
    ready,
    topics: ready ? result.topics : [],
    minutes,
    steps,
    step,
    setStep: (n) => setTime(steps[n]),
    rows,
    only,
  };
}
