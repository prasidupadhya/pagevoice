import { useEffect, useRef, useState } from "react";
import { passagesOf, WRITTEN } from "../browser/written";
import { groupBytes } from "./assets";
import { errorCode } from "./format";
import { loadVoiceFiles } from "./render";

const GROUP = "writer";
/** The size of the download. */
export const WRITER_BYTES = groupBytes(GROUP);

/** Whether the graphics chip can run the language model. */
async function capable() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    return !!adapter?.features.has("shader-f16");
  } catch {
    return false;
  }
}

/** Writes summaries in new words on this device, passage by passage. What is
 * written is kept with the book. `sections` are to be summed up while `on`. */
export function useWriter({ book, api, sections, on }) {
  const { assets, store } = api.refs.current,
    [can, setCan] = useState(false),
    [ready, setReady] = useState(null),
    [loading, setLoading] = useState(null),
    [at, setAt] = useState(null),
    [error, setError] = useState(null);
  const worker = useRef(null),
    latest = useRef({});
  latest.current = { book, api };
  useEffect(() => {
    if (!(book.language in WRITTEN)) return setCan(false);
    capable().then(setCan);
    assets.status(GROUP).then(({ ready }) => setReady(ready));
  }, [book.language]);
  // It takes a lot of memory, so it is only there while it is needed.
  const working = on && can && !!ready;
  useEffect(() => {
    if (!working) return;
    const instance = new Worker(
      new URL("./writer.worker.js", import.meta.url),
      {
        type: "module",
      },
    );
    worker.current = instance;
    return () => instance.terminate();
  }, [working]);
  useEffect(() => {
    if (!working) return;
    let active = true;
    const instance = worker.current,
      ask = (request) =>
        new Promise((resolve, reject) => {
          const id = crypto.randomUUID(),
            answer = ({ data }) => {
              if (data.id !== id) return;
              instance.removeEventListener("message", answer);
              if (data.error) reject(Error(data.error));
              else resolve(data.text);
            };
          instance.addEventListener("message", answer);
          instance.postMessage({ id, ...request });
        });
    (async () => {
      const { chapters, language, id } = book,
        plan = sections.map((chapter) => ({
          chapter,
          passages: passagesOf(chapters[chapter]),
          done: () => store.get(id)?.written?.[chapter] || [],
        })),
        total = plan.reduce((n, { passages }) => n + passages.length, 0),
        started = Date.now();
      let wrote = 0;
      for (const { chapter, passages, done } of plan) {
        while (active && done().length < passages.length) {
          const { sentence, end } = passages[done().length],
            ready = plan.reduce((n, { done }) => n + done().length, 0);
          setAt({
            done: ready,
            total,
            // In seconds, once it is known how fast this device is.
            left:
              wrote > 1 &&
              ((Date.now() - started) / wrote / 1000) * (total - ready),
          });
          const text = await ask({
            text: chapters[chapter].sentences.slice(sentence, end).join(" "),
            language,
          });
          if (!active) return;
          await latest.current.api.update(id, ({ written }) => ({
            written: {
              ...written,
              [chapter]: [
                ...(written?.[chapter] || []),
                { sentence, end, text },
              ],
            },
          }));
          wrote++;
        }
      }
      if (active) setAt(null);
    })().catch((e) => {
      console.error("Summary not written:", e);
      if (active) {
        setAt(null);
        setError("writerFailed");
      }
    });
    return () => {
      active = false;
    };
  }, [working, sections, book.id, book.chapters]);

  return {
    can,
    ready,
    loading,
    at,
    error,
    async fetch() {
      setError(null);
      setLoading({ loaded: 0, total: WRITER_BYTES });
      try {
        await loadVoiceFiles(assets, [GROUP], setLoading);
        setReady(true);
      } catch (e) {
        if (e.cause?.name !== "AbortError")
          setError(
            e.message === "voiceLoadFailed" ? "writerLoadFailed" : errorCode(e),
          );
      } finally {
        setLoading(null);
      }
    },
    pause: () => assets.pause(GROUP),
    async remove() {
      await assets.remove(GROUP);
      setReady(false);
    },
  };
}
