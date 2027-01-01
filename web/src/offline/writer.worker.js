import { guardInferenceFetch, MODEL_GROUPS } from "./assets";
import {
  checkerFor,
  completeIn,
  requestFor,
  SENTENCES,
} from "../browser/retell";
// Reads cached, hash-checked files and nothing else; whatever it is given to read
// cannot leave the device.
guardInferenceFetch();
let writer,
  pending = Promise.resolve();
self.onmessage = ({ data }) => {
  pending = pending.then(() => tell(data));
};
async function tell({ id, text, language }) {
  try {
    writer ||= import("./writer").then(({ openWriter }) =>
      openWriter(MODEL_GROUPS.writer.files),
    );
    const { write } = await writer,
      borneOut = checkerFor(text, language),
      kept = [];
    let heard = 0;
    const take = (sentences) => {
      for (; heard < Math.min(sentences.length, SENTENCES); heard++)
        if (borneOut(sentences[heard])) kept.push(sentences[heard]);
      return heard >= SENTENCES;
    };
    // A sentence is complete once the next one has begun.
    const answer = await write(requestFor(text, language), 120, (answer) =>
      take(completeIn(answer, language).slice(0, -1)),
    );
    take(completeIn(answer, language));
    self.postMessage({ id, text: kept });
  } catch (error) {
    writer = undefined;
    self.postMessage({ id, error: error?.message || String(error) });
  }
}
