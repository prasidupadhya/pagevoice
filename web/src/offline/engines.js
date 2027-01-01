// Narration runs on this device in a Web Worker: Phonon reads English, Kokoro
// and Piper read Spanish. No text leaves the browser; the only network requests
// are the fixed voice files, fetched once and checked against pinned hashes.
export const NARRATION = "local";

const voice = (id, name, locale, gender, engine, model = engine) => ({
  id,
  name,
  locale,
  gender,
  engine,
  model,
});
// The first voice of a language is its default. docs/voices.md has the
// listening tests behind the choice.
export const VOICES = [
  voice("hadley", "Hadley", "en-US", "female", "phonon"),
  voice("harper", "Harper", "en-US", "female", "phonon"),
  voice("everly", "Everly", "en-US", "female", "phonon"),
  voice("easton", "Easton", "en-US", "male", "phonon"),
  voice("trevor", "Trevor", "en-US", "male", "phonon"),
  voice("bryony", "Bryony", "en-GB", "female", "phonon"),
  voice("imogen", "Imogen", "en-GB", "female", "phonon"),
  voice("hugh", "Hugh", "en-GB", "male", "phonon"),
  voice("edwin", "Edwin", "en-GB", "male", "phonon"),
  voice("ef_dora", "Dora", "es-ES", "female", "kokoro"),
  voice("em_alex", "Alex", "es-ES", "male", "kokoro"),
  // Piper's voice catalogue lists the Sharvard speakers as { M: 0, F: 1 }.
  voice("sharvard:1", "Sharvard", "es-ES", "female", "piper", "sharvard"),
];
// Voices that were replaced, and the closest one that reads now. Saved books
// and [voice:…] marks may still name them.
const REPLACED = {
  af_heart: "hadley",
  af_bella: "harper",
  am_michael: "trevor",
  am_adam: "easton",
  bf_emma: "bryony",
  bf_isabella: "imogen",
  bm_george: "hugh",
  bm_daniel: "edwin",
  davefx: "em_alex",
  "sharvard:0": "em_alex",
};
export const currentVoice = (id) => REPLACED[id] || id;
export const voiceById = (id) => VOICES.find((v) => v.id === currentVoice(id));
/** The voice file group (see MODEL_GROUPS) a voice needs. */
export const modelFor = (id) => voiceById(id)?.model;
export const defaultVoice = (language) =>
  VOICES.find((v) => v.locale.split("-")[0] === language)?.id || "";

/** Client for the voice worker. One request at a time, in order:
 * synthesize({ text, voice, … }) -> { samples, sampleRate, duration, lead, rtf }.
 * `lead` is how many seconds the section's title takes. */
export class LocalEngine {
  constructor({
    workerFactory = () =>
      new Worker(new URL("./engine.worker.js", import.meta.url), {
        type: "module",
      }),
  } = {}) {
    this.factory = workerFactory;
    this.pending = new Map();
    this.sequence = 0;
  }
  start() {
    if (this.worker) return;
    this.worker = this.factory();
    this.worker.onmessage = ({ data }) => {
      const p = this.pending.get(data.id);
      if (!p) return;
      this.pending.delete(data.id);
      if (data.error) p.reject(Error(data.error));
      else p.resolve(data.result);
    };
    this.worker.onerror = (event) => {
      event.preventDefault?.();
      this.dispose("engineFailed");
    };
  }
  synthesize(options) {
    if (!voiceById(options.voice)) return Promise.reject(Error("voiceUnknown"));
    this.start();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, options });
    });
  }
  /** Stops the worker. Requests in flight fail with `reason`. */
  dispose(reason = "cancelled") {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(Error(reason));
    this.pending.clear();
  }
}
